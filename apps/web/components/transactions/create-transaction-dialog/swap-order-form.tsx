import type {
  TransactionRequest as WasmTransactionRequestType,
  TransactionResult as WasmTransactionResultType,
} from "@miden-sdk/miden-sdk";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { type Dispatch, type SetStateAction, useState } from "react";
import { toast } from "sonner";
import SelectAccountDropdownMenu from "@/components/transactions/select-account-dropdown-menu";
import SelectAssetDropdownMenu from "@/components/transactions/select-asset-dropdown-menu";
import useAccounts from "@/hooks/use-accounts";
import useFaucetTokens, { type FaucetToken } from "@/hooks/use-faucet-tokens";
import useNetwork from "@/hooks/use-network";
import useTransactions from "@/hooks/use-transactions";
import { trackEvent } from "@/lib/analytics";
import type { CreateTransactionDialogStep } from "@/lib/types/transaction";
import { executionError } from "@/lib/utils/execution-error";
import { type SwapToken, validateSwapOrder } from "@/lib/utils/swap-order-form";

// A faucet's token as the form's checks take it, once it's known.
export const swapToken = (
  faucetId: string,
  token: FaucetToken | undefined,
): SwapToken | undefined =>
  faucetId && token?.status === "ready"
    ? { faucetId, symbol: token.symbol, decimals: token.decimals }
    : undefined;

// "New swap order": the configure step of the Create Transaction dialog for a
// swap order (spec/dex-tutorial.md, "Placing an order"). The offered asset is
// one the account holds, the requested one any faucet of the workspace. Public
// note and public payback, no choice offered.
const SwapOrderForm = ({
  executingAccountId,
  setTransactionRequest,
  setTransactionResult,
  setLoading,
  setStep,
}: {
  executingAccountId: string;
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
  const { accounts } = useAccounts();
  const { newSwapOrderTransactionRequest } = useTransactions();
  const executingAccount = accounts.find(({ id }) => id === executingAccountId);
  const [offeredFaucetId, setOfferedFaucetId] = useState("");
  const [offeredAmount, setOfferedAmount] = useState("");
  const [requestedFaucetId, setRequestedFaucetId] = useState("");
  const [requestedAmount, setRequestedAmount] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const tokens = useFaucetTokens(
    [offeredFaucetId, requestedFaucetId].filter(Boolean),
  );
  const balance =
    executingAccount?.fungibleAssets.find(
      ({ faucetId }) => faucetId === offeredFaucetId,
    )?.amount ?? "0";
  const validation = validateSwapOrder({
    offered: swapToken(offeredFaucetId, tokens[offeredFaucetId]),
    offeredAmount,
    balance,
    requested: swapToken(requestedFaucetId, tokens[requestedFaucetId]),
    requestedAmount,
  });
  const error = validation.ok
    ? undefined
    : (validation.error ??
      (submitted ? "Pick both assets and enter both amounts." : undefined));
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
            await newSwapOrderTransactionRequest({
              accountId: executingAccount.id,
              offeredFaucetId,
              offeredAmount: validation.offeredAmount,
              requestedFaucetId,
              requestedAmount: validation.requestedAmount,
            });
          setTransactionRequest(transactionRequest);
          setTransactionResult(transactionResult);
          setStep("preview");
        } catch (error) {
          console.error(error);
          trackEvent("place_swap_order", {
            network_id: networkId,
            outcome: "error",
          });
          toast.error("Transaction failed.", {
            description: executionError(error).message,
          });
        } finally {
          setLoading(false);
        }
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 grid gap-3 sm:col-span-1">
          <Label>Offered asset</Label>
          <SelectAssetDropdownMenu
            value={offeredFaucetId}
            onValueChange={setOfferedFaucetId}
            assets={executingAccount?.fungibleAssets ?? []}
          />
        </div>
        <div className="col-span-2 grid gap-3 sm:col-span-1">
          <Label htmlFor="offered-amount">Offered amount</Label>
          <Input
            id="offered-amount"
            name="offered-amount"
            inputMode="decimal"
            autoComplete="off"
            value={offeredAmount}
            onChange={(event) => setOfferedAmount(event.target.value)}
          />
        </div>
        <div className="col-span-2 grid gap-3 sm:col-span-1">
          <Label>Requested asset</Label>
          <SelectAccountDropdownMenu
            value={requestedFaucetId}
            onValueChange={setRequestedFaucetId}
            selectFaucets
            showFaucetsAsAssets
            without={offeredFaucetId}
          />
        </div>
        <div className="col-span-2 grid gap-3 sm:col-span-1">
          <Label htmlFor="requested-amount">Requested amount</Label>
          <Input
            id="requested-amount"
            name="requested-amount"
            inputMode="decimal"
            autoComplete="off"
            value={requestedAmount}
            onChange={(event) => setRequestedAmount(event.target.value)}
          />
        </div>
        <p className="col-span-2 text-muted-foreground text-sm">
          The order is a public note holding the offered asset, and its paybacks
          are public notes too.
        </p>
        {error && (
          <p role="alert" className="col-span-2 text-destructive text-sm">
            {error}
          </p>
        )}
      </div>
    </form>
  );
};

export default SwapOrderForm;
