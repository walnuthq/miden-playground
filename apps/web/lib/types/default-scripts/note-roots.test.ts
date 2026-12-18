import assert from "node:assert/strict";
import { describe, test } from "node:test";
// The SDK's Node binding (its package's `node` export): the standard note
// scripts' roots as the installed SDK computes them.
import { NoteScript } from "@miden-sdk/miden-sdk";
import { PSWAP_NOTE_CODE } from "../../constants.ts";
import defaultScripts from "./index.ts";

// A built-in note script recognizes a standard note by its commitment, the
// note's script root (`verifyStandardNotes`, lib/web-client.ts). An SDK bump
// that changes a standard script's code changes its root: refresh the
// built-in's MASM and its constant in lib/constants.ts together.
describe("built-in note scripts", () => {
  const sdkRoots: Record<string, () => NoteScript> = {
    p2id: () => NoteScript.p2id(),
    pswap: () => NoteScript.pswap(),
    "fee-sponsorship": () => NoteScript.feeSponsorship(),
    "tx-fee": () => NoteScript.txFee(),
  };

  test("each one's commitment is the SDK's script root", () => {
    for (const [id, sdkScript] of Object.entries(sdkRoots)) {
      const script = defaultScripts.find((script) => script.id === id);
      assert.ok(script, `no built-in ${id}`);
      const root = sdkScript().root().toHex();
      assert.equal(script.commitment, root, id);
      assert.ok(
        script.procedureExports.some(({ digest }) => digest === root),
        `${id} exports no procedure with its root`,
      );
    }
  });

  test("the PSWAP root is the one the spike read from SDK 0.19.2", () => {
    assert.equal(
      PSWAP_NOTE_CODE,
      "0x8caafbeead87a70f6b95ad35caf01fb33ed84e8b05190af0fbd5f67719323fed",
    );
  });
});
