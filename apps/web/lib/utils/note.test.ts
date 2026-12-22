import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { InputNote } from "../types/note.ts";
import { isOpenOrder, offersPlainConsume } from "./note.ts";

const note = (
  state: InputNote["state"],
  standard?: InputNote["standard"],
): InputNote => ({
  id: "0x01",
  type: "public",
  state,
  tag: "0",
  serialNum: "0x0",
  senderId: "0x1a2b3c4d5e6f70811a2b3c4d5e6f70",
  scriptRoot: "0x0",
  scriptId: "",
  fungibleAssets: [
    { faucetId: "0xa1a2b3c4d5e6f70a1a2b3c4d5e6f70", amount: "100" },
  ],
  storage: [],
  ...(standard ? { standard } : {}),
  nullifier: "",
  blockNum: 1,
  noteFileBytes: "",
  updatedAt: 0,
});

describe("offersPlainConsume", () => {
  test("an unconsumed note offers a plain consume", () => {
    assert.equal(offersPlainConsume(note("committed")), true);
  });

  test("a consumed or expected note doesn't", () => {
    assert.equal(offersPlainConsume(note("consumed-external")), false);
    assert.equal(offersPlainConsume(note("expected")), false);
  });

  test("a note a submitted transaction is consuming doesn't, before the commit", () => {
    assert.equal(offersPlainConsume(note("processing-authenticated")), false);
    assert.equal(offersPlainConsume(note("processing-unauthenticated")), false);
  });

  test("a swap order never does: it's filled, cancelled or matched", () => {
    assert.equal(
      offersPlainConsume(
        note("committed", {
          kind: "pswap",
          creatorId: "0x1a2b3c4d5e6f70811a2b3c4d5e6f70",
          requestedFaucetId: "0xb1a2b3c4d5e6f70b1a2b3c4d5e6f70",
          requestedAmount: "25",
          orderId: "1",
          depth: 0,
          paybackType: "public",
        }),
      ),
      false,
    );
  });
});

describe("isOpenOrder", () => {
  const pswap: InputNote["standard"] = {
    kind: "pswap",
    creatorId: "0x1a2b3c4d5e6f70811a2b3c4d5e6f70",
    requestedFaucetId: "0xb1a2b3c4d5e6f70b1a2b3c4d5e6f70",
    requestedAmount: "25",
    orderId: "1",
    depth: 0,
    paybackType: "public",
  };

  test("an order no transaction consumed is open", () => {
    assert.equal(isOpenOrder(note("committed", pswap), new Set()), true);
    assert.equal(
      isOpenOrder(note("committed", pswap), new Set(["0x02"])),
      true,
    );
  });

  test("an order the notes list shows consumed isn't", () => {
    assert.equal(
      isOpenOrder(note("consumed-external", pswap), new Set()),
      false,
    );
  });

  test("an order the notes list shows being consumed isn't", () => {
    assert.equal(
      isOpenOrder(note("processing-authenticated", pswap), new Set()),
      false,
    );
  });

  test("an order a submitted transaction consumed isn't, before the sync marks it", () => {
    assert.equal(
      isOpenOrder(note("committed", pswap), new Set(["0x01"])),
      false,
    );
  });

  test("a note that isn't an order isn't", () => {
    assert.equal(isOpenOrder(note("committed"), new Set()), false);
  });
});
