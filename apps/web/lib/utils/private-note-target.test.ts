import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  type OutputNoteSummary,
  privateNoteTarget,
} from "./private-note-target.ts";

const P2ID = "0xp2id";
// 0x1a2b3c4d5e6f70811a2b3c4d5e6f70 as its prefix and suffix felts.
const ALICE = "0x1a2b3c4d5e6f70811a2b3c4d5e6f70";
const ALICE_PREFIX = BigInt("0x1a2b3c4d5e6f7081").toString();
const ALICE_SUFFIX = BigInt("0x1a2b3c4d5e6f7000").toString();
const BOB_PREFIX = BigInt("0x2a2b3c4d5e6f7081").toString();

const p2id = (
  type: OutputNoteSummary["type"],
  prefix = ALICE_PREFIX,
): OutputNoteSummary => ({
  type,
  scriptRoot: P2ID,
  storage: [ALICE_SUFFIX, prefix, "0", "0"],
});

describe("privateNoteTarget", () => {
  test("no output note, or only public ones: nothing to deliver", () => {
    assert.deepEqual(privateNoteTarget([], P2ID), { kind: "none" });
    assert.deepEqual(privateNoteTarget([p2id("public")], P2ID), {
      kind: "none",
    });
  });

  test("a private P2ID note goes to the account in its storage", () => {
    assert.deepEqual(privateNoteTarget([p2id("private")], P2ID), {
      kind: "target",
      accountId: ALICE,
    });
  });

  test("public notes don't count, whoever they go to", () => {
    assert.deepEqual(
      privateNoteTarget([p2id("public", BOB_PREFIX), p2id("private")], P2ID),
      { kind: "target", accountId: ALICE },
    );
  });

  test("several private notes to one account share its target", () => {
    assert.deepEqual(
      privateNoteTarget([p2id("private"), p2id("private")], P2ID),
      { kind: "target", accountId: ALICE },
    );
  });

  test("private notes to several accounts aren't delivered", () => {
    assert.equal(
      privateNoteTarget([p2id("private"), p2id("private", BOB_PREFIX)], P2ID)
        .kind,
      "undeliverable",
    );
  });

  test("a private note with another script isn't delivered, nor are the P2ID ones next to it", () => {
    assert.equal(
      privateNoteTarget(
        [p2id("private"), { ...p2id("private"), scriptRoot: "0xother" }],
        P2ID,
      ).kind,
      "undeliverable",
    );
  });

  test("a private note without its details isn't delivered", () => {
    assert.equal(
      privateNoteTarget([{ type: "private" }], P2ID).kind,
      "undeliverable",
    );
  });

  test("a P2ID root with another storage layout isn't read as a target", () => {
    assert.equal(
      privateNoteTarget(
        [{ type: "private", scriptRoot: P2ID, storage: [ALICE_SUFFIX] }],
        P2ID,
      ).kind,
      "undeliverable",
    );
  });
});
