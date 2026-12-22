import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Proposal } from "@openzeppelin/miden-multisig-client";
import type { Account, AccountMultisig } from "../types/account.ts";
import { withHeldSignerKeys, withProposals } from "./account-multisig.ts";
import { SIGNER_KEY_BYTES } from "./signer-key.ts";
import { signatureSchemeIds } from "./single-sig.ts";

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

describe("withHeldSignerKeys", () => {
  const falconKey = new Uint8Array(SIGNER_KEY_BYTES);
  falconKey[0] = signatureSchemeIds.falcon;
  const ecdsaKey = new Uint8Array(33);
  ecdsaKey[0] = signatureSchemeIds.ecdsa;
  const account = (id: string, multisig?: AccountMultisig) =>
    ({ id, multisig }) as Account;
  const flags = (accounts: Account[]) =>
    accounts.map(({ multisig }) => multisig?.signerKeyHeld);

  test("a guardian wallet gets its flag back when the keystore holds its key", async () => {
    const lost = account("0x01", { config, proposals: [] });
    const [repaired] = await withHeldSignerKeys([lost], async () => falconKey);
    assert.deepEqual(repaired, {
      ...lost,
      multisig: { config, proposals: [], signerKeyHeld: true },
    });
  });

  test("a guardian wallet without a usable key stays as it is", async () => {
    const wallets = [
      account("0x01", { config, proposals: [] }),
      account("0x02", { config, proposals: [] }),
      account("0x03", { config, proposals: [] }),
    ];
    const accounts = await withHeldSignerKeys(wallets, async (id) => {
      // Signed by Bread Wallet, by an older ECDSA key, and a failed read.
      if (id === "0x03") {
        throw new Error("store closed");
      }
      return id === "0x02" ? ecdsaKey : null;
    });
    assert.deepEqual(flags(accounts), [undefined, undefined, undefined]);
  });

  test("the keystore is read only for guardian wallets without the flag", async () => {
    const read: string[] = [];
    const wallets = [
      account("0x01"),
      account("0x02", { config, proposals: [], signerKeyHeld: true }),
      account("0x03", { config, proposals: [] }),
    ];
    const accounts = await withHeldSignerKeys(wallets, async (id) => {
      read.push(id);
      return falconKey;
    });
    assert.deepEqual(read, ["0x03"]);
    assert.deepEqual(flags(accounts), [undefined, true, true]);
  });
});
