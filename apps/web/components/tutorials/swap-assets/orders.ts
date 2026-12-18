// What tutorial 15 (spec/dex-tutorial.md, PR D) finds in the app state, so a
// resumed run finds it too: the orders by kind, creator and order id, read
// from the transactions the user submitted and the notes list, never a
// stored id. No SDK import: the unit tests run on plain node.
import type { InputNote } from "@/lib/types/note";
import type { Transaction, TransactionNote } from "@/lib/types/transaction";
import { noteTargetId } from "@/lib/utils/note-target";
import { matchFills, type SwapOrder, swapOrder } from "@/lib/utils/swap-order";

// The names the tutorial's setup gives its wallets
// (components/tutorials/use-tutorial-setup.ts).
export const WALLET_A = "Wallet A";
export const WALLET_B = "Wallet B";
export const WALLET_C = "Wallet C";

// An order note, with its id.
export type OrderNote = { noteId: string; order: SwapOrder };

const orderNote = (note: TransactionNote): OrderNote | undefined => {
  const order = swapOrder(note);
  return order && { noteId: note.id, order };
};

const orderNotes = (notes: TransactionNote[]) =>
  notes.flatMap((note) => {
    const found = orderNote(note);
    return found ? [found] : [];
  });

// Why step 4 isn't done while no order of Wallet A is open: its last order
// was filled in full (no remainder), or cancelled.
export type StepFourMiss = "filled" | "cancelled";

export const swapAssets = <Wallet extends { id: string; name: string }>({
  wallets,
  transactions: listedTransactions,
  inputNotes,
}: {
  wallets: Wallet[];
  transactions: Transaction[];
  inputNotes: Pick<InputNote, "id" | "state">[];
}) => {
  // In the order they were made: a sync lists the store's transactions
  // first, in its own order. Each is in a block of its own on a MockChain,
  // later than the one before (`updatedAt` is that block's number).
  const transactions = listedTransactions.toSorted(
    (a, b) => a.updatedAt - b.updatedAt,
  );
  const walletA = wallets.find(({ name }) => name === WALLET_A);
  const walletB = wallets.find(({ name }) => name === WALLET_B);
  const walletC = wallets.find(({ name }) => name === WALLET_C);
  const aId = walletA?.id;
  // A note's consume is in the app state at once (the transaction that
  // consumed it); the notes list follows a sync later.
  const consumedIds = new Set(
    transactions.flatMap(({ inputNotes }) => inputNotes.map(({ id }) => id)),
  );
  const listedNotes = new Map(inputNotes.map((note) => [note.id, note]));
  const open = ({ noteId }: OrderNote) => {
    const state = listedNotes.get(noteId)?.state ?? "";
    return !consumedIds.has(noteId) && !state.includes("consumed");
  };
  const ofA = ({ order }: OrderNote) => !!aId && order.creatorId === aId;
  // Every order Wallet A placed (round 0), in the order it placed them.
  const placed = transactions.flatMap(({ accountId, outputNotes }) =>
    accountId === aId
      ? orderNotes(outputNotes).filter(
          (found) => found.order.depth === 0 && ofA(found),
        )
      : [],
  );
  // The order steps 2 to 4 are about: Wallet A's last open one, else its
  // first.
  const order = placed.findLast(open) ?? placed[0];
  // Step 4: someone else's transaction consumed an order of Wallet A and
  // created a remainder of it (a new note of the same order, one round on),
  // with the payback to Wallet A.
  const fills = transactions.flatMap((transaction, index) => {
    const filled = orderNotes(transaction.inputNotes).find(ofA);
    const remainder = orderNotes(transaction.outputNotes).find(ofA);
    return transaction.accountId !== aId && filled && remainder
      ? [
          {
            index,
            fillerId: transaction.accountId,
            filled,
            remainder,
            paybackNoteId:
              transaction.outputNotes.find((note) => noteTargetId(note) === aId)
                ?.id ?? "",
          },
        ]
      : [];
  });
  const [fill] = fills;
  const fillIndex = fill?.index ?? -1;
  // What became of Wallet A's orders, last first, while none is open.
  const lastEnd = [...transactions]
    .reverse()
    .find(({ inputNotes }) => orderNotes(inputNotes).some(ofA));
  const stepFourMiss: StepFourMiss | undefined =
    fill || !lastEnd || placed.some(open)
      ? undefined
      : lastEnd.accountId === aId
        ? "cancelled"
        : "filled";
  const consumed = (noteId: string) =>
    consumedIds.has(noteId) ||
    !!listedNotes.get(noteId)?.state.includes("consumed");
  // Step 5: Wallet A consumed the payback of that fill.
  const paybackCollected =
    !!fill?.paybackNoteId && consumed(fill.paybackNoteId);
  // Step 6: after the fill, Wallet A consumed an order of its own: the
  // remainder, or, when someone filled the rest, another order it placed.
  const remainderCancelled =
    !!fill &&
    transactions
      .slice(fillIndex + 1)
      .some(
        ({ accountId, inputNotes }) =>
          accountId === aId && orderNotes(inputNotes).some(ofA),
      );
  // Every order note a transaction created, still open.
  const openOrders = transactions
    .flatMap(({ outputNotes }) => orderNotes(outputNotes))
    .filter(open);
  // Step 6's hint: nothing is left of the order to cancel.
  const stepSixMiss =
    !!fill &&
    !remainderCancelled &&
    !openOrders.some(
      ({ order }) => order.orderId === fill.remainder.order.orderId,
    );
  // Step 7: an open order of Wallet A and an open order of Wallet B on the
  // other side, at the same price (the note page offers Match orders for
  // those only).
  const opposite = openOrders
    .filter(ofA)
    .flatMap((a) =>
      openOrders
        .filter(
          ({ order }) =>
            !!walletB &&
            order.creatorId === walletB.id &&
            order.offeredFaucetId === a.order.requestedFaucetId &&
            order.requestedFaucetId === a.order.offeredFaucetId,
        )
        .map((b) => ({ a, b, fills: matchFills(a.order, b.order) })),
    );
  const pair = opposite.find(({ fills }) => !!fills);
  // Step 8: Wallet C consumed two orders in one transaction.
  const matched = transactions.some(
    ({ accountId, inputNotes }) =>
      !!walletC &&
      accountId === walletC.id &&
      orderNotes(inputNotes).length >= 2,
  );
  return {
    walletA,
    walletB,
    walletC,
    order,
    orderListed: !!order && listedNotes.has(order.noteId),
    fill,
    stepFourMiss,
    paybackCollected,
    remainderCancelled,
    stepSixMiss,
    pair: pair && { a: pair.a, b: pair.b },
    // Step 7's hint: opposite orders, at different prices.
    pairMiss: !pair && opposite.length > 0,
    matched,
  };
};
