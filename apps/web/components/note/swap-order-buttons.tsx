import { Button } from "@workspace/ui/components/button";
import { Spinner } from "@workspace/ui/components/spinner";
import { ArrowLeftRight, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import useTransactions from "@/hooks/use-transactions";
import { trackEvent } from "@/lib/analytics";
import type { InputNote } from "@/lib/types/note";
import { isOpenOrder } from "@/lib/utils/note";
import {
  mayCancelOrder,
  mayFillOrder,
  spentNoteIds,
  type SwapOrder,
} from "@/lib/utils/swap-order";
import { swapOrderFailure } from "@/lib/utils/swap-order-form";

// An order's actions on its note page (spec/dex-tutorial.md): Fill order when
// a wallet other than the creator exists, Cancel order when the creator is an
// account of the workspace. On the MockChain only, where the Playground signs
// for every account, and while the note isn't consumed. Both open the Create
// Transaction dialog: the fill at its configure step, the cancel at its
// preview.
const SwapOrderButtons = ({
  inputNote,
  order,
}: {
  inputNote: InputNote;
  order: SwapOrder;
}) => {
  const { networkId } = useNetwork();
  const { accounts, wallets } = useAccounts();
  const {
    createTransactionDialogOpen,
    openCreateTransactionDialog,
    newCancelOrderTransactionRequest,
    transactions,
  } = useTransactions();
  const [cancelling, setCancelling] = useState(false);
  useEffect(() => {
    if (!createTransactionDialogOpen) {
      setCancelling(false);
    }
  }, [createTransactionDialogOpen]);
  // Consumed as the notes list says, or by a transaction it doesn't show
  // yet.
  const spent = spentNoteIds(transactions);
  if (networkId !== "mmck" || !isOpenOrder(inputNote, spent)) {
    return null;
  }
  const fillers = wallets.filter(({ id }) => mayFillOrder(order, id));
  // The first that holds some of the requested asset, else the first.
  const filler =
    fillers.find(({ fungibleAssets }) =>
      fungibleAssets.some(
        ({ faucetId, amount }) =>
          faucetId === order.requestedFaucetId && BigInt(amount) > 0n,
      ),
    ) ?? fillers[0];
  const creator = accounts.find(({ id }) => mayCancelOrder(order, id));
  return (
    <div className="flex flex-wrap gap-2">
      {filler && (
        <Button
          variant="outline"
          onClick={() =>
            openCreateTransactionDialog({
              accountId: filler.id,
              transactionType: "fill",
              step: "configure",
              noteIds: [inputNote.id],
            })
          }
        >
          <ArrowLeftRight />
          <span className="sr-only lg:not-sr-only">Fill order</span>
        </Button>
      )}
      {creator && (
        <Button
          variant="outline"
          disabled={cancelling}
          onClick={async () => {
            setCancelling(true);
            try {
              const { transactionRequest, transactionResult } =
                await newCancelOrderTransactionRequest({
                  accountId: creator.id,
                  noteId: inputNote.id,
                });
              openCreateTransactionDialog({
                accountId: creator.id,
                transactionType: "cancel",
                step: "preview",
                transactionRequest,
                transactionResult,
              });
            } catch (error) {
              console.error(error);
              trackEvent("cancel_swap_order", {
                network_id: networkId,
                outcome: "error",
              });
              toast.error("Transaction failed.", {
                description: swapOrderFailure(error),
              });
              setCancelling(false);
            }
          }}
        >
          {cancelling ? <Spinner /> : <Undo2 />}
          <span className="sr-only lg:not-sr-only">
            {cancelling ? "Cancelling order…" : "Cancel order"}
          </span>
        </Button>
      )}
    </div>
  );
};

export default SwapOrderButtons;
