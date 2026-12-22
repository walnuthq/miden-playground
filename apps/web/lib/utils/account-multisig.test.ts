import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Proposal } from "@openzeppelin/miden-multisig-client";
import type { AccountMultisig } from "../types/account.ts";
import { withProposals } from "./account-multisig.ts";

const proposal = (id: string, status: Proposal["status"]) =>
  ({ id, status }) as Proposal;

const config = {
  signerCommitments: ["0x01"],
  guardianCommitment: "0x02",
} as AccountMultisig["config"];

describe("withProposals", () => {
  test("a guardian wallet still holds its signer key after a proposal is executed", () => {
    const multisig: AccountMultisig = {
      config,
      proposals: [proposal("0xaa", "ready")],
      signerKeyHeld: true,
    };
    const executed = withProposals(multisig, [proposal("0xaa", "finalized")]);
    assert.equal(executed.signerKeyHeld, true);
    assert.deepEqual(executed.proposals, [proposal("0xaa", "finalized")]);
    assert.equal(executed.config, config);
  });

  test("a guardian wallet signed by Bread Wallet doesn't gain the signer key", () => {
    const multisig: AccountMultisig = { config, proposals: [] };
    const updated = withProposals(multisig, [proposal("0xbb", "pending")]);
    assert.equal(updated.signerKeyHeld, undefined);
    assert.equal("signerKeyHeld" in updated, false);
  });
});
