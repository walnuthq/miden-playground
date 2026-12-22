import type { Proposal } from "@openzeppelin/miden-multisig-client";
import type { Account, AccountMultisig } from "@/lib/types/account";
import { isSignerKey } from "./signer-key.ts";

// A guardian wallet's multisig data once its proposals changed (one was
// created, signed or executed). The rest is kept: without `signerKeyHeld`,
// the wallet loses its proposal actions and its "Copy signer key" button.
export const withProposals = (
  multisig: AccountMultisig,
  proposals: Proposal[],
): AccountMultisig => ({ ...multisig, proposals });

// Sets `signerKeyHeld` again on the guardian wallets that lost it: executing a
// proposal dropped it until 2026-12-22, from states and saved projects alike.
// `readKey` reads a wallet's serialized key from the keystore. A wallet signed
// by Bread Wallet never had one there, and an ECDSA key no longer signs: both
// stay without the flag. So does a wallet whose read fails, until the next
// sync.
export const withHeldSignerKeys = (
  accounts: Account[],
  readKey: (accountId: string) => Promise<Uint8Array | null>,
) =>
  Promise.all(
    accounts.map(async (account) => {
      const { id, multisig } = account;
      if (!multisig || multisig.signerKeyHeld) {
        return account;
      }
      const key = await readKey(id).catch((error) => {
        console.error("ERROR: readSignerKey", error);
        return null;
      });
      return key && isSignerKey(key)
        ? { ...account, multisig: { ...multisig, signerKeyHeld: true } }
        : account;
    }),
  );
