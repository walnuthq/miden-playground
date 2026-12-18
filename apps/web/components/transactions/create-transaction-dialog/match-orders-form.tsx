import type {
  TransactionRequest as WasmTransactionRequestType,
  TransactionResult as WasmTransactionResultType,
} from "@miden-sdk/miden-sdk";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { Label } from "@workspace/ui/components/label";
import { ChevronsUpDown } from "lucide-react";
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
import { formatAddress } from "@/lib/utils/account";
import { noteConsumed } from "@/lib/utils/note";
import {
  matchCounterparts,
  mayExecuteMatch,
  spentNoteIds,
  type SwapOrder,
  swapOrder,
} from "@/lib/utils/swap-order";
import {
  counterpartLabel,
  matchSummary,
  swapOrderFailure,
  swapToken,
} from "@/lib/utils/swap-order-form";
import { accountAddress } from "@/lib/web-client";

// "Match orders": the configure step of the Create Transaction dialog for a
// match of the order held by `noteId` against another open order on the other
// side, at the same price (spec/dex-tutorial.md, "Matching"), starting with
// `counterpartNoteId`'s. The executing account is any wallet but the two
// creators; it pays and receives nothing.
const MatchOrdersForm = ({
  noteId,
  counterpartNoteId: initialCounterpartNoteId,
  executingAccountId,
  setExecutingAccountId,
  setTransactionRequest,
  setTransactionResult,
  setLoading,
  setStep,
}: {
  noteId: string;
  counterpartNoteId: string;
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
  const { accounts, wallets } = useAccounts();
  const { inputNotes } = useNotes();
  const { newMatchOrdersTransactionRequest, transactions } = useTransactions();
  const [counterpartNoteId, setCounterpartNoteId] = useState(
    initialCounterpartNoteId,
  );
  // Open as the notes list says, and not consumed by a transaction it
  // doesn't show yet.
  const spent = spentNoteIds(transactions);
  const openNotes = inputNotes.filter(
    (note) => !noteConsumed(note) && !spent.has(note.id),
  );
  const inputNote = openNotes.find(({ id }) => id === noteId);
  const order = inputNote ? swapOrder(inputNote) : undefined;
  const tokens = useFaucetTokens(
    order ? [order.offeredFaucetId, order.requestedFaucetId] : [],
  );
  // Consumed meanwhile (filled, cancelled or matched from another page):
  // nothing to match.
  if (!order) {
    return (
      <form
        id="create-transaction-configure-form"
        onSubmit={(event) => event.preventDefault()}
      >
        <p role="alert" className="text-destructive text-sm">
          This order is no longer open.
        </p>
      </form>
    );
  }
  // Orders at another price aren't offered: they would leave assets with no
  // owner, and the transaction would fail.
  const counterparts = matchCounterparts(noteId, openNotes).flatMap(
    ({ fills, ...counterpart }) => (fills ? [{ ...counterpart, fills }] : []),
  );
  // The picked order only: consumed meanwhile, it isn't swapped for another.
  const counterpart = counterparts.find(
    ({ noteId }) => noteId === counterpartNoteId,
  );
  const executors = counterpart
    ? wallets.filter(({ id }) => mayExecuteMatch(order, counterpart.order, id))
    : [];
  const executor =
    executors.find(({ id }) => id === executingAccountId) ?? executors[0];
  const offered = swapToken(
    order.offeredFaucetId,
    tokens[order.offeredFaucetId],
  );
  const requested = swapToken(
    order.requestedFaucetId,
    tokens[order.requestedFaucetId],
  );
  const creatorName = (accountId: string) =>
    accounts.find(({ id }) => id === accountId)?.name ??
    formatAddress(accountAddress(accountId), networkId);
  // The other order offers this one's requested asset.
  const label = ({ order: other }: { order: SwapOrder }) =>
    offered && requested
      ? counterpartLabel({
          counterpart: other,
          offered: requested,
          requested: offered,
          creatorName,
        })
      : creatorName(other.creatorId);
  const summary =
    counterpart && offered && requested
      ? matchSummary({
          order,
          counterpart: counterpart.order,
          fills: counterpart.fills,
          offered,
          requested,
          creatorName,
        })
      : undefined;
  const error = !counterpart
    ? counterparts.length === 0
      ? "No open order trades against this one at the same price."
      : "The other order is no longer open: pick another."
    : executors.length === 0
      ? "No wallet can execute this match: it must be neither creator."
      : undefined;
  return (
    <form
      id="create-transaction-configure-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!counterpart || !executor) {
          return;
        }
        // The preview submits for the dialog's executing account.
        setExecutingAccountId(executor.id);
        setLoading(true);
        try {
          const { transactionRequest, transactionResult } =
            await newMatchOrdersTransactionRequest({
              accountId: executor.id,
              legs: [
                { noteId, fill: counterpart.fills.fillA },
                { noteId: counterpart.noteId, fill: counterpart.fills.fillB },
              ],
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
          <Label>Other order</Label>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  className="h-auto min-w-0 justify-between whitespace-normal text-left"
                  variant="secondary"
                  disabled={counterparts.length === 0}
                />
              }
            >
              {counterpart
                ? label(counterpart)
                : counterparts.length > 0
                  ? "Select order"
                  : "No orders found."}
              <ChevronsUpDown className="opacity-50" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-72 max-w-[calc(100vw-2rem)]">
              <DropdownMenuRadioGroup
                value={counterpart?.noteId ?? ""}
                onValueChange={(value: string) => setCounterpartNoteId(value)}
              >
                {counterparts.map((other) => (
                  <DropdownMenuRadioItem
                    closeOnClick
                    key={other.noteId}
                    value={other.noteId}
                  >
                    {label(other)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="col-span-2 grid gap-3 sm:col-span-1">
          <Label>Executing account</Label>
          <SelectAccountDropdownMenu
            value={executor?.id ?? ""}
            onValueChange={setExecutingAccountId}
            selectWallets
            accountIds={new Set(executors.map(({ id }) => id))}
          />
        </div>
        {summary && executor && (
          <div
            className="col-span-2 grid gap-1 text-sm"
            data-testid="match-orders-summary"
          >
            {summary.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p>
              {executor.name} pays nothing and receives nothing: each order
              fills the other.
            </p>
          </div>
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

export default MatchOrdersForm;
