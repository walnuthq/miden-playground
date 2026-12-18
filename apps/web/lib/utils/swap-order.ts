// Swap orders: the standard PSWAP note (spec/dex-tutorial.md). SDK-free, so
// the app shell's modules may import it.

import type { FungibleAsset } from "../types/asset.ts";
import type { NoteType, StandardNote } from "../types/note.ts";

// What a plain consume of an order says: its only ways out are a fill, a
// cancel or a match, from its note page.
export const SWAP_ORDER_CONSUME_ERROR =
  "This note is a swap order: fill or cancel it from its page.";

// What a fill, a cancel or a match of a note that was consumed meanwhile
// says, in the forms and from the client's store.
export const SWAP_ORDER_GONE_ERROR = "This order is no longer open.";

// An order as the app reads it: the two sides in base units, ids written as
// `senderId` is.
export type SwapOrder = {
  creatorId: string;
  offeredFaucetId: string;
  offeredAmount: bigint;
  requestedFaucetId: string;
  requestedAmount: bigint;
  orderId: string;
  depth: number;
  paybackType: NoteType;
};

// The order a note of the app state holds (an `InputNote`, or a
// `TransactionNote` of a transaction's inputs or outputs), or undefined for
// any other note. Decoded by the SDK when the note entered the app state
// (`standard`, lib/web-client.ts); the offered side is the note's asset.
export const swapOrder = ({
  standard,
  fungibleAssets,
}: {
  standard?: StandardNote;
  fungibleAssets: FungibleAsset[];
}): SwapOrder | undefined => {
  const [offered] = fungibleAssets;
  if (standard?.kind !== "pswap" || !offered) {
    return undefined;
  }
  return {
    creatorId: standard.creatorId,
    offeredFaucetId: offered.faucetId,
    offeredAmount: BigInt(offered.amount),
    requestedFaucetId: standard.requestedFaucetId,
    requestedAmount: BigInt(standard.requestedAmount),
    orderId: standard.orderId,
    depth: standard.depth,
    paybackType: standard.paybackType,
  };
};

// What a fill of `fill` (base units of the requested asset) against an order
// offering `offered` for `requested` pays the filler, in base units of the
// offered asset: `floor(offered × fill / requested)`, rounded for the creator.
// An over-fill divides by the fill, as the script does (`execute_pswap`): it
// pays the whole offered asset and the creator keeps the surplus.
export const fillPayout = ({
  offered,
  requested,
  fill,
}: {
  offered: bigint;
  requested: bigint;
  fill: bigint;
}) => (offered * fill) / (fill > requested ? fill : requested);

// What a fill leaves open: the remainder note's two sides, or undefined when
// the fill takes the whole order (no remainder note is created).
export const remainderOf = ({
  offered,
  requested,
  fill,
}: {
  offered: bigint;
  requested: bigint;
  fill: bigint;
}) =>
  fill < requested
    ? {
        offered: offered - fillPayout({ offered, requested, fill }),
        requested: requested - fill,
      }
    : undefined;

// The fills that settle order `a` against order `b` exactly, in one
// transaction consuming both notes: `fillA` of `a`'s requested asset comes
// from `b`'s note and `fillB` of `b`'s from `a`'s (each order's `note_fill`
// note arg). Undefined unless each offers what the other asks for, at the
// same price: whatever one note pays out must be exactly what the other's
// fill takes, or the transaction leaves assets with no owner and the kernel
// refuses it (spec/dex-tutorial.md, "Matching").
export type MatchFills = { fillA: bigint; fillB: bigint };

export const matchFills = (
  a: SwapOrder,
  b: SwapOrder,
): MatchFills | undefined => {
  if (
    a.offeredFaucetId !== b.requestedFaucetId ||
    a.requestedFaucetId !== b.offeredFaucetId ||
    a.offeredFaucetId === a.requestedFaucetId
  ) {
    return undefined;
  }
  const fillA =
    a.requestedAmount < b.offeredAmount ? a.requestedAmount : b.offeredAmount;
  const fillB = fillPayout({
    offered: a.offeredAmount,
    requested: a.requestedAmount,
    fill: fillA,
  });
  if (
    fillA === 0n ||
    fillB === 0n ||
    fillB > b.requestedAmount ||
    fillPayout({
      offered: b.offeredAmount,
      requested: b.requestedAmount,
      fill: fillB,
    }) !== fillA
  ) {
    return undefined;
  }
  return { fillA, fillB };
};

// The open orders on the other side of the order held by note `noteId`: each
// offers what it asks for and asks for what it offers. `fills` are
// `matchFills(order, counterpart)`, undefined for one at another price, which
// the Match orders dialog doesn't offer. `openNotes` are the app state's
// unconsumed notes (spec/dex-tutorial.md, "Matching").
export const matchCounterparts = (
  noteId: string,
  openNotes: {
    id: string;
    standard?: StandardNote;
    fungibleAssets: FungibleAsset[];
  }[],
) => {
  const own = openNotes.find(({ id }) => id === noteId);
  const order = own ? swapOrder(own) : undefined;
  if (!order) {
    return [];
  }
  return openNotes.flatMap((note) => {
    const counterpart = note.id === noteId ? undefined : swapOrder(note);
    return counterpart &&
      counterpart.offeredFaucetId === order.requestedFaucetId &&
      counterpart.requestedFaucetId === order.offeredFaucetId
      ? [
          {
            noteId: note.id,
            order: counterpart,
            fills: matchFills(order, counterpart),
          },
        ]
      : [];
  });
};

// What the note page's Match orders opens with: the first open order that
// settles against the one held by `noteId` and a wallet (among `walletIds`)
// that may execute the match, or undefined when there is none, and no button.
export const firstMatch = (
  noteId: string,
  openNotes: Parameters<typeof matchCounterparts>[1],
  walletIds: string[],
) => {
  const own = openNotes.find(({ id }) => id === noteId);
  const ownOrder = own ? swapOrder(own) : undefined;
  if (!ownOrder) {
    return undefined;
  }
  for (const { noteId: counterpartNoteId, order, fills } of matchCounterparts(
    noteId,
    openNotes,
  )) {
    const executorId = fills
      ? walletIds.find((id) => mayExecuteMatch(ownOrder, order, id))
      : undefined;
    if (executorId) {
      return { counterpartNoteId, executorId };
    }
  }
  return undefined;
};

// The notes the transactions of the app state consumed. A transaction is in
// the app state as soon as it's submitted, while the notes list marks its
// input notes consumed a sync later (seconds): an order's actions go by both,
// so a filled or cancelled order offers nothing in between.
export const spentNoteIds = (
  transactions: { inputNotes: { id: string }[] }[],
) =>
  new Set(
    transactions.flatMap(({ inputNotes }) => inputNotes.map(({ id }) => id)),
  );

// Who may act on an order. The script tells the creator from anyone else by
// the consuming account: the creator's consume always takes the offered asset
// back (a cancel), anyone else's fills the order (spec/dex-tutorial.md).
export const mayFillOrder = (order: SwapOrder, accountId: string) =>
  accountId !== order.creatorId;

export const mayCancelOrder = (order: SwapOrder, accountId: string) =>
  accountId === order.creatorId;

// A match consumes both orders in one transaction: its executor fills both,
// so it can be neither creator (it would cancel its own order instead, and
// the transaction wouldn't balance).
export const mayExecuteMatch = (
  a: SwapOrder,
  b: SwapOrder,
  accountId: string,
) => mayFillOrder(a, accountId) && mayFillOrder(b, accountId);

// The client's record of an order it created (the SDK's `PswapLineageRecord`,
// read by `clientGetSwapOrderLineage` in lib/web-client.ts): advanced by the
// syncs through fills, ended by a full fill or a cancel. Another client's
// order has none: the tracking is the creator's.
export type SwapOrderLineage = {
  state: "open" | "filled" | "cancelled";
  // The order's current note: the last remainder, or the order as placed.
  tipNoteId: string;
  remainingOffered: bigint;
  remainingRequested: bigint;
};

// One line on where an order stands. A terminal lineage's depth isn't shown:
// the SDK counts one more round for a cancel (spec/dex-tutorial.md).
export const swapOrderStatus = (
  order: SwapOrder,
  lineage: SwapOrderLineage,
  format: (asset: { faucetId: string; amount: bigint }) => string,
) => {
  if (lineage.state === "filled") {
    return "Filled";
  }
  if (lineage.state === "cancelled") {
    return "Cancelled";
  }
  return `Open: ${format({
    faucetId: order.offeredFaucetId,
    amount: lineage.remainingOffered,
  })} for ${format({
    faucetId: order.requestedFaucetId,
    amount: lineage.remainingRequested,
  })}`;
};
