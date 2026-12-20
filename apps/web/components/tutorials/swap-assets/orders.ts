// What tutorial 15 (spec/dex-tutorial.md, PR D) finds in the app state, so a
// resumed run finds it too: the orders by kind, creator and order id, read
// from the transactions the user submitted and the notes list, never a
// stored id. No SDK import: the unit tests run on plain node.
import type { InputNote } from "@/lib/types/note";
import type { Transaction, TransactionNote } from "@/lib/types/transaction";
import { noteTargetId } from "@/lib/utils/note-target";
import {
  matchCounterparts,
  type SwapOrder,
  spentNoteIds,
  swapOrder,
} from "@/lib/utils/swap-order";

// The names the tutorial's setup gives its wallets
// (components/tutorials/use-tutorial-setup.ts).
export const WALLET_A = "Wallet A";
export const WALLET_B = "Wallet B";
export const WALLET_C = "Wallet C";
export const MDN_FAUCET = "MDN Faucet";
export const GLD_FAUCET = "GLD Faucet";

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

// What became of Wallet A's last order when none is left open to fill in
// part: filled in full (no remainder), or cancelled.
export type OrderGone = "filled" | "cancelled";

export const swapAssets = <Wallet extends { id: string; name: string }>({
  wallets,
  transactions: listedTransactions,
  inputNotes,
}: {
  wallets: Wallet[];
  transactions: Transaction[];
  inputNotes: Pick<InputNote, "id" | "state">[];
}) => {
  // In the order they were made, never by their place in the app state's
  // list. Each is in a block of its own on a MockChain, later than the one
  // before (`updatedAt` is that block's number).
  const transactions = listedTransactions.toSorted(
    (a, b) => a.updatedAt - b.updatedAt,
  );
  const walletA = wallets.find(({ name }) => name === WALLET_A);
  const walletB = wallets.find(({ name }) => name === WALLET_B);
  const walletC = wallets.find(({ name }) => name === WALLET_C);
  const aId = walletA?.id;
  // A note's consume is in the app state at once (the transaction that
  // consumed it); the notes list follows a sync later.
  const consumedIds = spentNoteIds(transactions);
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
    const remainder = orderNotes(transaction.outputNotes).find(
      ({ order }) =>
        !!filled &&
        order.orderId === filled.order.orderId &&
        order.depth === filled.order.depth + 1,
    );
    return transaction.accountId !== aId && filled && remainder
      ? [
          {
            index,
            fillerId: transaction.accountId,
            fillerName: wallets.find(({ id }) => id === transaction.accountId)
              ?.name,
            filled,
            remainder,
            // In base units of the requested asset: what the payback carries.
            amount:
              filled.order.requestedAmount - remainder.order.requestedAmount,
            paybackNoteId:
              transaction.outputNotes.find((note) => noteTargetId(note) === aId)
                ?.id ?? "",
          },
        ]
      : [];
  });
  // Steps 4 and 5 are about the first fill; step 6 cancels what the last
  // fill of that order left open (a second fill consumes the first
  // remainder).
  const [fill] = fills;
  const lastFill =
    fill &&
    fills.findLast(
      ({ filled }) => filled.order.orderId === fill.filled.order.orderId,
    );
  const fillIndex = fill?.index ?? -1;
  // What became of Wallet A's orders, last first, while none is open.
  const lastEnd = [...transactions]
    .reverse()
    .find(({ inputNotes }) => orderNotes(inputNotes).some(ofA));
  const orderGone: OrderGone | undefined =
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
  // What that consume takes: "Consume all notes" consumes every note
  // Wallet A is owed, so a payback of another fill, or any other payment,
  // goes with it. Once collected, what the transaction consumed.
  const collecting = transactions.find(
    ({ accountId, inputNotes }) =>
      accountId === aId &&
      inputNotes.some(({ id }) => id === fill?.paybackNoteId),
  );
  const owed =
    collecting?.inputNotes ??
    transactions
      .flatMap(({ outputNotes }) => outputNotes)
      .filter((note) => noteTargetId(note) === aId && !consumed(note.id));
  const sums = new Map<string, bigint>();
  for (const { faucetId, amount } of owed.flatMap(
    ({ fungibleAssets }) => fungibleAssets,
  )) {
    sums.set(faucetId, (sums.get(faucetId) ?? 0n) + BigInt(amount));
  }
  const owedAmounts = [...sums].map(([faucetId, amount]) => ({
    faucetId,
    amount,
  }));
  const collection =
    fill && owed.length > 0
      ? { count: owed.length, assets: owedAmounts }
      : undefined;
  // Every order note a transaction created, still open.
  const openOrders = transactions
    .flatMap(({ outputNotes }) => orderNotes(outputNotes))
    .filter(open);
  const openOrderIds = new Set(openOrders.map(({ noteId }) => noteId));
  const openOrderNotes = transactions
    .flatMap(({ outputNotes }) => outputNotes)
    .filter(({ id }) => openOrderIds.has(id));
  // Step 6: after the fill, Wallet A consumed an order of its own: the
  // remainder the last fill left, or, when someone filled the rest, another
  // order it placed.
  const ownCancels = fill
    ? transactions
        .slice(fillIndex + 1)
        .flatMap(({ accountId, inputNotes }) =>
          accountId === aId ? orderNotes(inputNotes).filter(ofA) : [],
        )
    : [];
  const remainderTaken = ownCancels.find(
    ({ noteId }) => noteId === lastFill?.remainder.noteId,
  );
  // Nothing is left of the filled order to cancel: someone filled the rest.
  const restFilled =
    !!fill &&
    !remainderTaken &&
    !openOrders.some(
      ({ order }) => order.orderId === fill.remainder.order.orderId,
    );
  // The order Wallet A took back.
  const cancelled =
    remainderTaken ?? (restFilled ? ownCancels.at(-1) : undefined);
  const remainderCancelled = !!cancelled;
  const remainderGone = restFilled && !cancelled;
  // Step 7: an open order of Wallet A and an open order of Wallet B on the
  // other side, at the same price (the note page offers Match orders for
  // those only).
  const opposite = openOrders.filter(ofA).flatMap((a) =>
    matchCounterparts(a.noteId, openOrderNotes)
      .filter(({ order }) => !!walletB && order.creatorId === walletB.id)
      .map(({ noteId, order, fills }) => ({
        a,
        b: { noteId, order },
        fills,
      })),
  );
  const pair = opposite.find(({ fills }) => !!fills);
  // Step 8: Wallet C consumed two orders in one transaction; one of them is
  // left open when the orders weren't equal (a remainder).
  const matchTransaction = transactions.find(
    ({ accountId, inputNotes }) =>
      !!walletC &&
      accountId === walletC.id &&
      orderNotes(inputNotes).length >= 2,
  );
  const match = matchTransaction && {
    leftOpen: orderNotes(matchTransaction.outputNotes).length > 0,
    // The notes it created: a payback per order, and a remainder if any.
    created: matchTransaction.outputNotes.length,
  };
  return {
    walletA,
    walletB,
    walletC,
    order,
    fill,
    lastFill,
    orderGone,
    paybackCollected,
    collection,
    remainderCancelled,
    cancelled,
    remainderGone,
    pair: pair?.fills && {
      a: pair.a,
      b: pair.b,
      // The notes the match creates: a payback per order, and the rest of
      // an order its counterpart doesn't fill in full.
      created:
        2 +
        Number(pair.fills.fillA < pair.a.order.requestedAmount) +
        Number(pair.fills.fillB < pair.b.order.requestedAmount),
    },
    // Wallet A's order, when an order of Wallet B on the other side is open
    // but at another price: they can't be matched.
    pairAtOtherPrice: pair ? undefined : opposite[0]?.a,
    match,
  };
};
