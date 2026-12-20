import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { SwapOrderNote } from "../types/note.ts";
import {
  fillPayout,
  firstMatch,
  matchCounterparts,
  matchFills,
  mayCancelOrder,
  mayExecuteMatch,
  mayFillOrder,
  remainderOf,
  spentNoteIds,
  swapOrderStatus,
  type SwapOrder,
  swapOrder,
} from "./swap-order.ts";

const ALICE = "0x1a2b3c4d5e6f70811a2b3c4d5e6f70";
const TKA = "0xa1a2b3c4d5e6f70a1a2b3c4d5e6f70";
const TKB = "0xb1a2b3c4d5e6f70b1a2b3c4d5e6f70";
const BOB = "0x2a2b3c4d5e6f70812a2b3c4d5e6f70";
const TKC = "0xc1a2b3c4d5e6f70c1a2b3c4d5e6f70";

const order = (
  creatorId: string,
  offered: [string, bigint],
  requested: [string, bigint],
): SwapOrder => ({
  creatorId,
  offeredFaucetId: offered[0],
  offeredAmount: offered[1],
  requestedFaucetId: requested[0],
  requestedAmount: requested[1],
  orderId: "1",
  depth: 0,
  paybackType: "public",
});

// Alice's order: 100 TKA for 25 TKB, as the SDK decodes it.
const aliceOrder: SwapOrderNote = {
  kind: "pswap",
  creatorId: ALICE,
  requestedFaucetId: TKB,
  requestedAmount: "25",
  orderId: "1234567890123456789",
  depth: 0,
  paybackType: "public",
};

// Amounts from spec/dex-tutorial.md, "Spike findings": whole tokens of two
// faucets with 0 decimals.
describe("fillPayout", () => {
  test("a fill pays the filler in proportion", () => {
    // Bob fills 10 TKB of 100 TKA for 25 TKB: 40 TKA.
    assert.equal(fillPayout({ offered: 100n, requested: 25n, fill: 10n }), 40n);
  });

  test("a fill that doesn't divide is rounded down, for the creator", () => {
    // 7 TKB against 100 TKA for 30 TKB: floor(700 / 30).
    assert.equal(fillPayout({ offered: 100n, requested: 30n, fill: 7n }), 23n);
  });

  test("a full fill pays the whole offered asset", () => {
    assert.equal(
      fillPayout({ offered: 100n, requested: 25n, fill: 25n }),
      100n,
    );
  });

  test("an over-fill still pays the whole offered asset, no more", () => {
    // The script divides by the fill when it exceeds the request: the
    // creator keeps the surplus (spike, "Errors").
    assert.equal(
      fillPayout({ offered: 100n, requested: 25n, fill: 50n }),
      100n,
    );
  });
});

describe("remainderOf", () => {
  test("a part fill leaves the rest of both sides open", () => {
    assert.deepEqual(
      remainderOf({ offered: 100n, requested: 25n, fill: 10n }),
      {
        offered: 60n,
        requested: 15n,
      },
    );
    assert.deepEqual(remainderOf({ offered: 100n, requested: 30n, fill: 7n }), {
      offered: 77n,
      requested: 23n,
    });
  });

  test("a full fill or an over-fill leaves nothing open", () => {
    assert.equal(
      remainderOf({ offered: 100n, requested: 25n, fill: 25n }),
      undefined,
    );
    assert.equal(
      remainderOf({ offered: 100n, requested: 25n, fill: 30n }),
      undefined,
    );
  });
});

describe("swapOrder", () => {
  test("an order reads its two sides from the note", () => {
    assert.deepEqual(
      swapOrder({
        standard: aliceOrder,
        fungibleAssets: [{ faucetId: TKA, amount: "100" }],
      }),
      {
        creatorId: ALICE,
        offeredFaucetId: TKA,
        offeredAmount: 100n,
        requestedFaucetId: TKB,
        requestedAmount: 25n,
        orderId: "1234567890123456789",
        depth: 0,
        paybackType: "public",
      },
    );
  });

  test("any other note isn't an order", () => {
    assert.equal(
      swapOrder({
        standard: { kind: "p2id", targetId: ALICE },
        fungibleAssets: [{ faucetId: TKA, amount: "100" }],
      }),
      undefined,
    );
    assert.equal(
      swapOrder({ fungibleAssets: [{ faucetId: TKA, amount: "100" }] }),
      undefined,
    );
  });

  test("an order without its asset isn't one", () => {
    assert.equal(
      swapOrder({ standard: aliceOrder, fungibleAssets: [] }),
      undefined,
    );
  });
});

// spec/dex-tutorial.md, "Spike findings, 3": each fill is the note args'
// `note_fill` of its order, supplied by the other order's note.
describe("matchFills", () => {
  const alice = order(ALICE, [TKA, 100n], [TKB, 25n]);

  test("equal orders fill each other in full", () => {
    const bob = order(BOB, [TKB, 25n], [TKA, 100n]);
    assert.deepEqual(matchFills(alice, bob), { fillA: 25n, fillB: 100n });
    assert.deepEqual(matchFills(bob, alice), { fillA: 100n, fillB: 25n });
  });

  test("a smaller order at the same price fills the larger in part", () => {
    const bob = order(BOB, [TKB, 10n], [TKA, 40n]);
    assert.deepEqual(matchFills(alice, bob), { fillA: 10n, fillB: 40n });
    assert.deepEqual(matchFills(bob, alice), { fillA: 40n, fillB: 10n });
  });

  test("orders at different prices don't match", () => {
    // The app offers exact matches only: exact fills would leave 5 TKB with
    // no owner, and an over-fill would give the surplus to one creator.
    const bob = order(BOB, [TKB, 30n], [TKA, 100n]);
    assert.equal(matchFills(alice, bob), undefined);
    assert.equal(matchFills(bob, alice), undefined);
  });

  test("orders that don't trade each other's assets don't match", () => {
    assert.equal(
      matchFills(alice, order(BOB, [TKC, 25n], [TKA, 100n])),
      undefined,
    );
    assert.equal(
      matchFills(alice, order(BOB, [TKB, 25n], [TKC, 100n])),
      undefined,
    );
    assert.equal(matchFills(alice, alice), undefined);
  });
});

describe("matchCounterparts", () => {
  // Open notes of the app state, as the SDK decoded them.
  const note = (
    id: string,
    creatorId: string,
    offered: [string, string],
    requested: [string, string],
  ) => ({
    id,
    standard: {
      ...aliceOrder,
      creatorId,
      requestedFaucetId: requested[0],
      requestedAmount: requested[1],
    },
    fungibleAssets: [{ faucetId: offered[0], amount: offered[1] }],
  });
  const alice = note("0xa", ALICE, [TKA, "100"], [TKB, "25"]);

  test("lists the orders on the other side, each with its fills or none", () => {
    const equal = note("0xb", BOB, [TKB, "25"], [TKA, "100"]);
    const smaller = note("0xc", BOB, [TKB, "10"], [TKA, "40"]);
    const otherPrice = note("0xd", BOB, [TKB, "30"], [TKA, "100"]);
    const counterparts = matchCounterparts(alice.id, [
      alice,
      equal,
      smaller,
      otherPrice,
    ]);
    assert.deepEqual(
      counterparts.map(({ noteId, fills }) => ({ noteId, fills })),
      [
        { noteId: "0xb", fills: { fillA: 25n, fillB: 100n } },
        { noteId: "0xc", fills: { fillA: 10n, fillB: 40n } },
        { noteId: "0xd", fills: undefined },
      ],
    );
    assert.equal(counterparts[0]?.order.creatorId, BOB);
  });

  test("leaves out the order itself, orders on the same side, other assets and other notes", () => {
    assert.deepEqual(
      matchCounterparts(alice.id, [
        alice,
        note("0xb", BOB, [TKA, "100"], [TKB, "25"]),
        note("0xc", BOB, [TKC, "25"], [TKA, "100"]),
        { id: "0xd", fungibleAssets: [{ faucetId: TKB, amount: "25" }] },
      ]),
      [],
    );
  });

  test("firstMatch: the first order that settles and a wallet that may execute it", () => {
    const CAROL = "0x3a2b3c4d5e6f70813a2b3c4d5e6f70";
    const otherPrice = note("0xd", BOB, [TKB, "30"], [TKA, "100"]);
    const equal = note("0xb", BOB, [TKB, "25"], [TKA, "100"]);
    assert.deepEqual(
      firstMatch(alice.id, [alice, otherPrice, equal], [ALICE, BOB, CAROL]),
      { counterpartNoteId: "0xb", executorId: CAROL },
    );
    // Only the two creators: nobody may execute it.
    assert.equal(firstMatch(alice.id, [alice, equal], [ALICE, BOB]), undefined);
    // Only an order at another price: nothing to match.
    assert.equal(
      firstMatch(alice.id, [alice, otherPrice], [ALICE, BOB, CAROL]),
      undefined,
    );
  });

  test("lists nothing for a note that isn't an order, or isn't listed", () => {
    const equal = note("0xb", BOB, [TKB, "25"], [TKA, "100"]);
    assert.deepEqual(matchCounterparts("0xe", [alice, equal]), []);
  });
});

// spec/dex-tutorial.md, "Spike findings, 2 and 3": for its creator the script
// takes the reclaim branch, whatever the note args.
describe("who may act on an order", () => {
  const CAROL = "0x3a2b3c4d5e6f70813a2b3c4d5e6f70";
  const alice = order(ALICE, [TKA, 100n], [TKB, 25n]);
  const bob = order(BOB, [TKB, 25n], [TKA, 100n]);

  test("anyone but the creator fills an order", () => {
    assert.equal(mayFillOrder(alice, BOB), true);
    assert.equal(mayFillOrder(alice, ALICE), false);
  });

  test("only the creator cancels an order", () => {
    assert.equal(mayCancelOrder(alice, ALICE), true);
    assert.equal(mayCancelOrder(alice, BOB), false);
  });

  test("a match is executed by neither creator", () => {
    assert.equal(mayExecuteMatch(alice, bob, CAROL), true);
    assert.equal(mayExecuteMatch(alice, bob, ALICE), false);
    assert.equal(mayExecuteMatch(alice, bob, BOB), false);
  });
});

describe("swapOrderStatus", () => {
  const format = ({ faucetId, amount }: { faucetId: string; amount: bigint }) =>
    `${amount} ${faucetId === TKA ? "TKA" : "TKB"}`;
  const order = swapOrder({
    standard: aliceOrder,
    fungibleAssets: [{ faucetId: TKA, amount: "100" }],
  });

  test("an open order says what is left of it", () => {
    assert.ok(order);
    assert.equal(
      swapOrderStatus(
        order,
        {
          state: "open",
          tipNoteId: "0xtip",
          remainingOffered: 60n,
          remainingRequested: 15n,
        },
        format,
      ),
      "Open: 60 TKA for 15 TKB",
    );
  });

  test("a terminal order says how it ended, and nothing of its depth", () => {
    assert.ok(order);
    const ended = {
      tipNoteId: "0xtip",
      remainingOffered: 0n,
      remainingRequested: 0n,
    };
    assert.equal(
      swapOrderStatus(order, { ...ended, state: "filled" }, format),
      "Filled",
    );
    assert.equal(
      swapOrderStatus(order, { ...ended, state: "cancelled" }, format),
      "Cancelled",
    );
  });
});

describe("spentNoteIds", () => {
  test("the notes the app state's transactions consumed", () => {
    // The notes list marks a note consumed a sync after the transaction that
    // consumed it: an order's actions go by the transaction.
    const spent = spentNoteIds([
      { inputNotes: [{ id: "0x01" }, { id: "0x02" }] },
      { inputNotes: [] },
      { inputNotes: [{ id: "0x03" }] },
    ]);
    assert.deepEqual([...spent], ["0x01", "0x02", "0x03"]);
    assert.equal(spentNoteIds([]).has("0x01"), false);
  });
});
