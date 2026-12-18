import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { InputNote } from "../types/note.ts";
import { defaultState, stateDeserializer, stateSerializer } from "./state.ts";

const note = (id: string, standard?: InputNote["standard"]): InputNote => ({
  id,
  type: "public",
  state: "committed",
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

describe("stateDeserializer and swap orders", () => {
  test("a state persisted before the pswap built-in loads, and gains it", () => {
    const persisted = JSON.parse(stateSerializer(defaultState()));
    persisted.scripts = persisted.scripts.filter(
      ({ id }: { id: string }) => id !== "pswap",
    );
    persisted.inputNotes = [
      note("0x01", {
        kind: "p2id",
        targetId: "0x2a2b3c4d5e6f70812a2b3c4d5e6f70",
      }),
      note("0x02"),
    ];
    const state = stateDeserializer(JSON.stringify(persisted));
    assert.ok(state.scripts.some(({ id }) => id === "pswap"));
    assert.deepEqual(state.inputNotes, persisted.inputNotes);
  });

  test("an order's decoded storage survives a save and a load", () => {
    const order = note("0x03", {
      kind: "pswap",
      creatorId: "0x1a2b3c4d5e6f70811a2b3c4d5e6f70",
      requestedFaucetId: "0xb1a2b3c4d5e6f70b1a2b3c4d5e6f70",
      requestedAmount: "25",
      orderId: "18446744069414584321",
      depth: 1,
      paybackType: "public",
    });
    const state = stateDeserializer(
      stateSerializer({ ...defaultState(), inputNotes: [order] }),
    );
    assert.deepEqual(state.inputNotes, [order]);
  });
});
