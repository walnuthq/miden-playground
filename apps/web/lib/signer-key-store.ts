import { AccountId, type WasmWebClient } from "@miden-sdk/miden-sdk";

// Kept apart from lib/multisig-signer.ts, which brings the multisig client:
// every sync may read a key (hooks/use-app-state.ts).

// A guardian wallet's signer key, read from the keystore, or null when the
// Playground doesn't hold it. The app's client reads what the multisig
// client's own client wrote: both open the same store.
export const readSignerKey = async (
  client: WasmWebClient,
  accountId: string,
) => {
  const [commitment] = await client.getPublicKeyCommitmentsOfAccount(
    AccountId.fromHex(accountId),
  );
  if (!commitment) {
    return null;
  }
  try {
    return await client.getAccountAuthByPubKeyCommitment(commitment);
  } catch {
    return null;
  }
};
