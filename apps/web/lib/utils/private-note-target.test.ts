import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  type OutputNoteSummary,
  privateNoteTarget,
} from "./private-note-target.ts";

const P2ID = "0xp2id";
const ALICE = "0x1a2b3c4d5e6f70811a2b3c4d5e6f70";
const BOB = "0x2a2b3c4d5e6f70811a2b3c4d5e6f70";

const p2id = (
  type: OutputNoteSummary["type"],
  targetId = ALICE,
): OutputNoteSummary => ({
  type,
  scriptRoot: P2ID,
  standard: { kind: "p2id", targetId },
});

describe("privateNoteTarget", () => {
  test("no output note, or only public ones: nothing to deliver", () => {
    assert.deepEqual(privateNoteTarget([]), { kind: "none" });
    assert.deepEqual(privateNoteTarget([p2id("public")]), { kind: "none" });
  });

  test("a private P2ID note goes to its decoded target", () => {
    assert.deepEqual(privateNoteTarget([p2id("private")]), {
      kind: "target",
      accountId: ALICE,
    });
  });

  test("public notes don't count, whoever they go to", () => {
    assert.deepEqual(
      privateNoteTarget([p2id("public", BOB), p2id("private")]),
      {
        kind: "target",
        accountId: ALICE,
      },
    );
  });

  test("several private notes to one account share its target", () => {
    assert.deepEqual(privateNoteTarget([p2id("private"), p2id("private")]), {
      kind: "target",
      accountId: ALICE,
    });
  });

  test("private notes to several accounts aren't delivered", () => {
    assert.equal(
      privateNoteTarget([p2id("private"), p2id("private", BOB)]).kind,
      "undeliverable",
    );
  });

  test("a private note with another script isn't delivered, nor are the P2ID ones next to it", () => {
    assert.equal(
      privateNoteTarget([
        p2id("private"),
        { type: "private", scriptRoot: "0xother" },
      ]).kind,
      "undeliverable",
    );
  });

  test("a private P2IDE note isn't delivered", () => {
    assert.equal(
      privateNoteTarget([
        {
          type: "private",
          scriptRoot: "0xp2ide",
          standard: { kind: "p2ide", targetId: ALICE, reclaimHeight: 10 },
        },
      ]).kind,
      "undeliverable",
    );
  });

  test("a private note without its details isn't delivered", () => {
    assert.equal(
      privateNoteTarget([{ type: "private" }]).kind,
      "undeliverable",
    );
  });

  test("a P2ID root whose storage didn't decode isn't read as a target", () => {
    assert.equal(
      privateNoteTarget([{ type: "private", scriptRoot: P2ID }]).kind,
      "undeliverable",
    );
  });
});
