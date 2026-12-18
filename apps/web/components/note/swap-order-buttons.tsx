import { Button } from "@workspace/ui/components/button";
import { Spinner } from "@workspace/ui/components/spinner";
import { ArrowLeftRight, Handshake, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import useNotes from "@/hooks/use-notes";
import useTransactions from "@/hooks/use-transactions";
import { trackEvent } from "@/lib/analytics";
import type { InputNote } from "@/lib/types/note";
import { noteConsumed } from "@/lib/utils/note";
import {
  matchCounterparts,
  mayCancelOrder,
  mayExecuteMatch,
  mayFillOrder,
  type SwapOrder,
} from "@/lib/utils/swap-order";
import { swapOrderFailure } from "@/lib/utils/swap-order-form";

// An order's actions on its note page (spec/dex-tutorial.md): Fill order when
// a wallet other than the creator exists, Cancel order when the creator is an
// account of the workspace, Match orders when another open order offers what
// this one asks for and asks for what it offers (at any price: the dialog
// says when none trades at this one's) and a wallet other than this order's
// creator exists. On the MockChain only, where the Playground signs
// for every account, and while the note isn't consumed. Both open the Create
// Transaction dialog: the fill at its configure step, the cancel at its
// preview, the match at its configure step.
const SwapOrderButtons = ({
  inputNote,
  order,
}: {
  inputNote: InputNote;
  order: SwapOrder;
}) => {
  const { networkId } = useNetwork();
  const { accounts, wallets } = useAccounts();
  const { inputNotes } = useNotes();
  const {
    createTransactionDialogOpen,
    openCreateTransactionDialog,
    newCancelOrderTransactionRequest,
  } = useTransactions();
  const [cancelling, setCancelling] = useState(false);
  useEffect(() => {
    if (!createTransactionDialogOpen) {
      setCancelling(false);
    }
  }, [createTransactionDialogOpen]);
  if (networkId !== "mmck" || noteConsumed(inputNote)) {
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
  const counterparts = matchCounterparts(
    inputNote.id,
    inputNotes.filter((note) => !noteConsumed(note)),
  );
  // The executing account the dialog starts with: one that may execute the
  // first match it offers, else any wallet but this order's creator.
  const settling = counterparts.find(({ fills }) => fills);
  const matcher =
    counterparts.length > 0
      ? ((settling &&
          wallets.find(({ id }) =>
            mayExecuteMatch(order, settling.order, id),
          )) ??
        fillers[0])
      : undefined;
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
      {matcher && (
        <Button
          variant="outline"
          onClick={() =>
            openCreateTransactionDialog({
              accountId: matcher.id,
              transactionType: "match",
              step: "configure",
              noteIds: [inputNote.id],
            })
          }
        >
          <Handshake />
          <span className="sr-only lg:not-sr-only">Match orders</span>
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
