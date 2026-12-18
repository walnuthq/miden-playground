import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { P2ID_NOTE_CODE } from "../constants.ts";
import { noteTargetId } from "./note-target.ts";

const ALICE = "0x1a2b3c4d5e6f70811a2b3c4d5e6f70";
const BOB = "0x2a2b3c4d5e6f70811a2b3c4d5e6f70";
// ALICE as P2ID storage: suffix, prefix, salt, salt.
const ALICE_STORAGE = [
  BigInt("0x1a2b3c4d5e6f7000").toString(),
  BigInt("0x1a2b3c4d5e6f7081").toString(),
  "0",
  "0",
];

describe("noteTargetId", () => {
  test("a decoded note's target is the SDK's, whatever its storage", () => {
    assert.equal(
      noteTargetId({
        standard: { kind: "p2id", targetId: BOB },
        scriptRoot: P2ID_NOTE_CODE,
        storage: ALICE_STORAGE,
      }),
      BOB,
    );
    assert.equal(
      noteTargetId({
        standard: { kind: "p2ide", targetId: BOB, timelockHeight: 12 },
        scriptRoot: "0xp2ide",
        storage: [],
      }),
      BOB,
    );
  });

  test("an undecoded P2ID note is read from its storage", () => {
    assert.equal(
      noteTargetId({ scriptRoot: P2ID_NOTE_CODE, storage: ALICE_STORAGE }),
      ALICE,
    );
  });

  test("a swap order has no target, whoever created it", () => {
    assert.equal(
      noteTargetId({
        standard: {
          kind: "pswap",
          creatorId: ALICE,
          requestedFaucetId: BOB,
          requestedAmount: "25",
          orderId: "1234",
          depth: 0,
          paybackType: "public",
        },
        scriptRoot: "0xpswap",
        storage: ALICE_STORAGE,
      }),
      "",
    );
  });

  test("any other undecoded note has no target", () => {
    assert.equal(
      noteTargetId({ scriptRoot: "0xother", storage: ALICE_STORAGE }),
      "",
    );
    assert.equal(noteTargetId({ scriptRoot: P2ID_NOTE_CODE, storage: [] }), "");
  });
});
