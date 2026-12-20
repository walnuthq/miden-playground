import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { InputNote } from "@/lib/types/note";
import type { Transaction, TransactionNote } from "@/lib/types/transaction";
import { swapAssets } from "./orders.ts";

// The tutorial's accounts (its setup names them) and two 6-decimal tokens.
const A = "0xa0000000000000000000000000000a";
const B = "0xb0000000000000000000000000000b";
const C = "0xc0000000000000000000000000000c";
const MDN = "0xd0000000000000000000000000000d";
const GLD = "0xe0000000000000000000000000000e";
const wallets = [
  { id: A, name: "Wallet A" },
  { id: B, name: "Wallet B" },
  { id: C, name: "Wallet C" },
];
const tokens = (amount: number) => BigInt(amount * 1_000_000);

const note = (
  id: string,
  fields: Partial<TransactionNote>,
): TransactionNote => ({
  id,
  type: "public",
  scriptRoot: "",
  scriptId: "",
  senderId: "",
  fungibleAssets: [],
  storage: [],
  ...fields,
});

// An order note: `creator` offers `offered` of one token for `requested` of
// the other, round `depth` of order `orderId`.
const order = (
  id: string,
  {
    creator,
    offered,
    requested,
    orderId,
    depth = 0,
    sells = MDN,
  }: {
    creator: string;
    offered: number;
    requested: number;
    orderId: string;
    depth?: number;
    sells?: string;
  },
) =>
  note(id, {
    senderId: creator,
    fungibleAssets: [{ faucetId: sells, amount: tokens(offered).toString() }],
    standard: {
      kind: "pswap",
      creatorId: creator,
      requestedFaucetId: sells === MDN ? GLD : MDN,
      requestedAmount: tokens(requested).toString(),
      orderId,
      depth,
      paybackType: "public",
    },
  });

const payback = (
  id: string,
  target: string,
  faucetId: string,
  amount: number,
) =>
  note(id, {
    fungibleAssets: [{ faucetId, amount: tokens(amount).toString() }],
    standard: { kind: "p2id", targetId: target },
  });

// Each transaction in a block of its own, as on a MockChain: the block
// orders them (the app state lists the synced ones first, in no set order).
let block = 0;
const transaction = (
  id: string,
  accountId: string,
  {
    inputNotes = [],
    outputNotes = [],
  }: { inputNotes?: TransactionNote[]; outputNotes?: TransactionNote[] },
): Transaction => {
  block += 1;
  return {
    id,
    status: `Committed #${block}`,
    accountId,
    scriptRoot: "",
    inputNotes,
    outputNotes,
    updatedAt: block,
  };
};

const listed = (id: string, state: InputNote["state"]) => ({ id, state });

// The worked example of spec/dex-tutorial.md: 100 MDN for 25 GLD, 10 GLD filled.
const placed = order("0x01", {
  creator: A,
  offered: 100,
  requested: 25,
  orderId: "7",
});
const remainder = order("0x02", {
  creator: A,
  offered: 60,
  requested: 15,
  orderId: "7",
  depth: 1,
});
const paid = payback("0x03", A, GLD, 10);
const place = transaction("tx1", A, { outputNotes: [placed] });
const fill = transaction("tx2", B, {
  inputNotes: [placed],
  outputNotes: [paid, remainder],
});
const collect = transaction("tx3", A, { inputNotes: [paid] });
const cancel = transaction("tx4", A, { inputNotes: [remainder] });

const run = (
  transactions: Transaction[],
  notes = [] as { id: string; state: InputNote["state"] }[],
) => swapAssets({ wallets, transactions, inputNotes: notes });

describe("swapAssets", () => {
  test("finds the tutorial's wallets by name", () => {
    const { walletA, walletB, walletC } = run([]);
    assert.deepEqual([walletA?.id, walletB?.id, walletC?.id], [A, B, C]);
  });

  test("step 2: Wallet A's order, whatever its amounts", () => {
    assert.equal(run([]).order, undefined);
    const other = order("0x09", {
      creator: A,
      offered: 30,
      requested: 12.5,
      orderId: "8",
    });
    const result = run([transaction("tx", A, { outputNotes: [other] })]);
    assert.equal(result.order?.noteId, "0x09");
    assert.equal(result.order?.order.offeredAmount, tokens(30));
    assert.equal(result.order?.order.requestedAmount, tokens(12.5));
  });

  test("step 4: a fill that leaves a remainder of the order open", () => {
    const result = run([place, fill]);
    assert.equal(result.fill?.remainder.noteId, "0x02");
    assert.equal(result.fill?.remainder.order.depth, 1);
    assert.equal(result.fill?.remainder.order.offeredAmount, tokens(60));
    assert.equal(result.fill?.paybackNoteId, "0x03");
    assert.equal(result.fill?.fillerId, B);
    assert.equal(result.fill?.fillerName, "Wallet B");
    assert.equal(result.lastFill?.remainder.noteId, "0x02");
    // 10 GLD filled: what the payback carries.
    assert.equal(result.fill?.amount, tokens(10));
    assert.equal(result.orderGone, undefined);
  });

  test("step 4: a full fill leaves no remainder, and says so", () => {
    const full = transaction("tx2", B, {
      inputNotes: [placed],
      outputNotes: [payback("0x03", A, GLD, 25)],
    });
    const result = run([place, full]);
    assert.equal(result.fill, undefined);
    assert.equal(result.orderGone, "filled");
    // A new order to fill in part: the hint goes, and the steps quote it.
    const again = order("0x05", {
      creator: A,
      offered: 50,
      requested: 20,
      orderId: "9",
    });
    const next = run([
      place,
      full,
      transaction("tx3", A, { outputNotes: [again] }),
    ]);
    assert.equal(next.orderGone, undefined);
    assert.equal(next.order?.noteId, "0x05");
  });

  test("step 4: an order cancelled before its fill says so", () => {
    const cancelled = transaction("tx2", A, { inputNotes: [placed] });
    assert.equal(run([place, cancelled]).orderGone, "cancelled");
  });

  test("step 4: the remainder is a note of the same order, one round on", () => {
    const another = order("0x08", {
      creator: A,
      offered: 60,
      requested: 15,
      orderId: "99",
      depth: 1,
    });
    const odd = transaction("tx2", B, {
      inputNotes: [placed],
      outputNotes: [paid, another],
    });
    assert.equal(run([place, odd]).fill, undefined);
  });

  test("step 5: done once the payback of step 4's fill is consumed", () => {
    assert.equal(run([place, fill]).paybackCollected, false);
    assert.equal(run([place, fill, collect]).paybackCollected, true);
    // Or as the notes list says, after a sync.
    assert.equal(
      run([place, fill], [listed("0x03", "consumed-authenticated-local")])
        .paybackCollected,
      true,
    );
    // Wallet A consuming another note doesn't count.
    const other = transaction("tx3", A, {
      inputNotes: [payback("0x04", A, GLD, 1)],
    });
    assert.equal(run([place, fill, other]).paybackCollected, false);
  });

  test("step 5: what the consume takes: every payback Wallet A is owed", () => {
    assert.equal(run([place]).collection, undefined);
    assert.deepEqual(run([place, fill]).collection, {
      count: 1,
      assets: [{ faucetId: GLD, amount: tokens(10) }],
    });
    // Another order of Wallet A was filled in full first: its payback is
    // consumed along with step 4's.
    const first = order("0x10", {
      creator: A,
      offered: 200,
      requested: 40,
      orderId: "6",
    });
    const earlier = [
      transaction("tx0", A, { outputNotes: [first] }),
      transaction("tx0b", B, {
        inputNotes: [first],
        outputNotes: [payback("0x11", A, GLD, 40)],
      }),
    ];
    const both = { count: 2, assets: [{ faucetId: GLD, amount: tokens(50) }] };
    assert.deepEqual(run([...earlier, place, fill]).collection, both);
    // Once collected, what that transaction consumed: the step keeps its
    // numbers.
    const collectBoth = transaction("tx3b", A, {
      inputNotes: [payback("0x11", A, GLD, 40), paid],
    });
    assert.deepEqual(
      run([...earlier, place, fill, collectBoth]).collection,
      both,
    );
    // Collected one at a time: step 4's payback alone.
    const collectFirst = transaction("tx3c", A, {
      inputNotes: [payback("0x11", A, GLD, 40)],
    });
    assert.deepEqual(
      run([...earlier, place, fill, collectFirst, collect]).collection,
      { count: 1, assets: [{ faucetId: GLD, amount: tokens(10) }] },
    );
    // A payment of another token to Wallet A is consumed too.
    const gift = transaction("tx5", B, {
      outputNotes: [payback("0x12", A, MDN, 3)],
    });
    assert.deepEqual(run([place, fill, gift]).collection, {
      count: 2,
      assets: [
        { faucetId: GLD, amount: tokens(10) },
        { faucetId: MDN, amount: tokens(3) },
      ],
    });
  });

  test("step 6: done once Wallet A consumes the remainder: its cancel", () => {
    assert.equal(run([place, fill, collect]).remainderCancelled, false);
    assert.equal(run([place, fill, collect, cancel]).remainderCancelled, true);
    // What Wallet A took back: the remainder's 60 MDN.
    assert.equal(
      run([place, fill, collect, cancel]).cancelled?.order.offeredAmount,
      tokens(60),
    );
    assert.equal(run([place, fill, collect]).cancelled, undefined);
    assert.equal(run([place, fill, collect]).remainderGone, false);
  });

  test("step 6: in whatever order the app state lists the transactions", () => {
    // Never by their place in the list: here, newest first.
    const result = run([cancel, collect, fill, place]);
    assert.equal(result.remainderCancelled, true);
    assert.equal(result.remainderGone, false);
    assert.equal(result.paybackCollected, true);
  });

  test("step 6: a remainder filled by someone else leaves nothing to cancel", () => {
    const rest = transaction("tx4", B, {
      inputNotes: [remainder],
      outputNotes: [payback("0x05", A, GLD, 15)],
    });
    const result = run([place, fill, collect, rest]);
    assert.equal(result.remainderCancelled, false);
    assert.equal(result.remainderGone, true);
    // Then any order of Wallet A it cancels does.
    const another = order("0x06", {
      creator: A,
      offered: 10,
      requested: 1,
      orderId: "10",
    });
    const done = run([
      place,
      fill,
      collect,
      rest,
      transaction("tx5", A, { outputNotes: [another] }),
      transaction("tx6", A, { inputNotes: [another] }),
    ]);
    assert.equal(done.remainderCancelled, true);
    // The order it cancelled, not the remainder someone else filled.
    assert.equal(done.cancelled?.noteId, "0x06");
    assert.equal(done.cancelled?.order.offeredAmount, tokens(10));
    assert.equal(done.remainderGone, false);
  });

  test("step 6: after a second fill, the remainder that fill left", () => {
    const second = order("0x07", {
      creator: A,
      offered: 20,
      requested: 5,
      orderId: "7",
      depth: 2,
    });
    const fillAgain = transaction("tx3d", C, {
      inputNotes: [remainder],
      outputNotes: [payback("0x08", A, GLD, 10), second],
    });
    const result = run([place, fill, collect, fillAgain]);
    // Steps 4 and 5 keep the first fill and its payback.
    assert.equal(result.fill?.remainder.noteId, "0x02");
    assert.equal(result.fill?.fillerName, "Wallet B");
    assert.equal(result.paybackCollected, true);
    // Step 6 cancels what is open: the second fill's remainder, round 2.
    assert.equal(result.lastFill?.remainder.noteId, "0x07");
    assert.equal(result.lastFill?.remainder.order.depth, 2);
    assert.equal(result.lastFill?.remainder.order.offeredAmount, tokens(20));
    assert.equal(result.lastFill?.fillerName, "Wallet C");
    assert.equal(result.remainderGone, false);
    assert.equal(result.remainderCancelled, false);
    const cancelSecond = transaction("tx4d", A, { inputNotes: [second] });
    assert.equal(
      run([place, fill, collect, fillAgain, cancelSecond]).remainderCancelled,
      true,
    );
  });

  test("step 6: cancelling another order leaves the remainder to cancel", () => {
    const another = order("0x06", {
      creator: A,
      offered: 10,
      requested: 1,
      orderId: "10",
    });
    const result = run([
      place,
      fill,
      collect,
      transaction("tx5", A, { outputNotes: [another] }),
      transaction("tx6", A, { inputNotes: [another] }),
    ]);
    assert.equal(result.remainderCancelled, false);
    assert.equal(result.cancelled, undefined);
    assert.equal(result.remainderGone, false);
  });

  const earlier = [place, fill, collect, cancel];
  const orderA = order("0x11", {
    creator: A,
    offered: 100,
    requested: 25,
    orderId: "21",
  });
  const orderB = order("0x12", {
    creator: B,
    offered: 25,
    requested: 100,
    orderId: "22",
    sells: GLD,
  });
  const placeA = transaction("tx7", A, { outputNotes: [orderA] });
  const placeB = transaction("tx8", B, { outputNotes: [orderB] });

  test("step 7: two open opposite orders, one per creator", () => {
    assert.equal(run([...earlier, placeA]).pair, undefined);
    const result = run([...earlier, placeA, placeB]);
    assert.equal(result.pair?.a.noteId, "0x11");
    assert.equal(result.pair?.b.noteId, "0x12");
    assert.equal(result.pairAtOtherPrice, undefined);
    // Equal orders fill each other: no remainder, 2 paybacks.
    assert.equal(result.pair?.created, 2);
    // Two orders of Wallet A aren't a pair.
    const twice = order("0x13", {
      creator: A,
      offered: 100,
      requested: 25,
      orderId: "23",
    });
    assert.equal(
      run([...earlier, placeA, transaction("tx9", A, { outputNotes: [twice] })])
        .pair,
      undefined,
    );
  });

  test("step 7: orders at different prices don't match, and say so", () => {
    const dearer = order("0x12", {
      creator: B,
      offered: 30,
      requested: 100,
      orderId: "22",
      sells: GLD,
    });
    const result = run([
      ...earlier,
      placeA,
      transaction("tx8", B, { outputNotes: [dearer] }),
    ]);
    assert.equal(result.pair, undefined);
    // Wallet A's order, whose price the hint quotes.
    assert.equal(result.pairAtOtherPrice?.noteId, "0x11");
  });

  test("step 7: unequal orders at the same price leave a remainder", () => {
    const smaller = order("0x12", {
      creator: B,
      offered: 10,
      requested: 40,
      orderId: "22",
      sells: GLD,
    });
    const result = run([
      ...earlier,
      placeA,
      transaction("tx8", B, { outputNotes: [smaller] }),
    ]);
    // Two paybacks and the rest of Wallet A's order.
    assert.equal(result.pair?.created, 3);
  });

  test("step 8: a Wallet C transaction that consumes two orders", () => {
    assert.equal(run([...earlier, placeA, placeB]).match, undefined);
    const match = transaction("tx9", C, {
      inputNotes: [orderA, orderB],
      outputNotes: [payback("0x21", A, GLD, 25), payback("0x22", B, MDN, 100)],
    });
    const result = run([...earlier, placeA, placeB, match]);
    // What the step quotes once the orders are gone: the match's own notes.
    assert.deepEqual(result.match, { leftOpen: false, created: 2 });
    // The orders are no longer open.
    assert.equal(result.pair, undefined);
  });
});
