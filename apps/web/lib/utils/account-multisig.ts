import type { Proposal } from "@openzeppelin/miden-multisig-client";
import type { AccountMultisig } from "@/lib/types/account";

// A guardian wallet's multisig data once its proposals changed (one was
// created, signed or executed). The rest is kept: without `signerKeyHeld`,
// the wallet loses its proposal actions and its "Copy signer key" button.
export const withProposals = (
  multisig: AccountMultisig,
  proposals: Proposal[],
): AccountMultisig => ({ ...multisig, proposals });
