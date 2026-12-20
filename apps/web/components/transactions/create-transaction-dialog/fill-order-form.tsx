import type {
  TransactionRequest as WasmTransactionRequestType,
  TransactionResult as WasmTransactionResultType,
} from "@miden-sdk/miden-sdk";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { type Dispatch, type SetStateAction, useState } from "react";
import { toast } from "sonner";
import SelectAccountDropdownMenu from "@/components/transactions/select-account-dropdown-menu";
import useAccounts from "@/hooks/use-accounts";
import useFaucetTokens from "@/hooks/use-faucet-tokens";
import useNetwork from "@/hooks/use-network";
import useNotes from "@/hooks/use-notes";
import useTransactions from "@/hooks/use-transactions";
import { trackEvent } from "@/lib/analytics";
import type { CreateTransactionDialogStep } from "@/lib/types/transaction";
import { isOpenOrder } from "@/lib/utils/note";
import {
  mayFillOrder,
  SWAP_ORDER_GONE_ERROR,
  spentNoteIds,
  swapOrder,
} from "@/lib/utils/swap-order";
import {
  swapOrderFailure,
  swapToken,
  validateFill,
} from "@/lib/utils/swap-order-form";

// "Fill order": the configure step of the Create Transaction dialog for a fill
// of the order held by `noteId` (spec/dex-tutorial.md, "The note page of an
// order"). The filling account is any wallet but the creator, the amount is of
// the requested asset, at most what the order asks for and what the account
// holds.
const FillOrderForm = ({
  noteId,
  executingAccountId,
  setExecutingAccountId,
  setTransactionRequest,
  setTransactionResult,
  setLoading,
  setStep,
}: {
  noteId: string;
  executingAccountId: string;
  setExecutingAccountId: Dispatch<SetStateAction<string>>;
  setTransactionRequest: Dispatch<
    SetStateAction<WasmTransactionRequestType | null>
  >;
  setTransactionResult: Dispatch<
    SetStateAction<WasmTransactionResultType | null>
  >;
  setLoading: Dispatch<SetStateAction<boolean>>;
  setStep: Dispatch<SetStateAction<CreateTransactionDialogStep>>;
}) => {
  const { networkId } = useNetwork();
  const { wallets } = useAccounts();
  const { inputNotes } = useNotes();
  const { newFillOrderTransactionRequest, transactions } = useTransactions();
  const [amount, setAmount] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const inputNote = inputNotes.find(({ id }) => id === noteId);
  // Open as the notes list says, and not consumed by a transaction it
  // doesn't show yet.
  const order =
    inputNote && isOpenOrder(inputNote, spentNoteIds(transactions))
      ? swapOrder(inputNote)
      : undefined;
  const tokens = useFaucetTokens(
    order ? [order.offeredFaucetId, order.requestedFaucetId] : [],
  );
  // Consumed meanwhile (filled or cancelled from another page), or never in
  // the app state: nothing to fill.
  if (!order) {
    return (
      <form
        id="create-transaction-configure-form"
        onSubmit={(event) => event.preventDefault()}
      >
        <p role="alert" className="text-destructive text-sm">
          {SWAP_ORDER_GONE_ERROR}
        </p>
      </form>
    );
  }
  const fillers = new Set(
    wallets.filter(({ id }) => mayFillOrder(order, id)).map(({ id }) => id),
  );
  const executingAccount = wallets.find(
    ({ id }) => id === executingAccountId && fillers.has(id),
  );
  const offered = swapToken(
    order.offeredFaucetId,
    tokens[order.offeredFaucetId],
  );
  const requested = swapToken(
    order.requestedFaucetId,
    tokens[order.requestedFaucetId],
  );
  const balance =
    executingAccount?.fungibleAssets.find(
      ({ faucetId }) => faucetId === order.requestedFaucetId,
    )?.amount ?? "0";
  const validation =
    offered && requested && executingAccount
      ? validateFill({ order, offered, requested, amount, balance })
      : { ok: false as const, error: undefined };
  const error = validation.ok
    ? undefined
    : (validation.error ??
      (submitted && amount.trim() === "" ? "Enter an amount." : undefined));
  return (
    <form
      id="create-transaction-configure-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setSubmitted(true);
        if (!validation.ok || !executingAccount) {
          return;
        }
        setLoading(true);
        try {
          const { transactionRequest, transactionResult } =
            await newFillOrderTransactionRequest({
              accountId: executingAccount.id,
              noteId,
              amount: validation.fill,
            });
          setTransactionRequest(transactionRequest);
          setTransactionResult(transactionResult);
          setStep("preview");
        } catch (error) {
          console.error(error);
          trackEvent("fill_swap_order", {
            network_id: networkId,
            outcome: "error",
          });
          toast.error("Transaction failed.", {
            description: swapOrderFailure(error),
          });
        } finally {
          setLoading(false);
        }
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 grid gap-3 sm:col-span-1">
          <Label>Filling account</Label>
          <SelectAccountDropdownMenu
            value={executingAccount?.id ?? ""}
            onValueChange={setExecutingAccountId}
            selectWallets
            accountIds={fillers}
          />
        </div>
        <div className="col-span-2 grid gap-3 sm:col-span-1">
          <Label htmlFor="fill-amount">
            Amount{requested ? ` of ${requested.symbol}` : ""}
          </Label>
          <Input
            id="fill-amount"
            name="fill-amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        {validation.ok && (
          <p className="col-span-2 text-sm" data-testid="fill-order-summary">
            {validation.summary}
          </p>
        )}
        {error && (
          <p role="alert" className="col-span-2 text-destructive text-sm">
            {error}
          </p>
        )}
      </div>
    </form>
  );
};

export default FillOrderForm;
