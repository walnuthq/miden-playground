import {
  AccountId,
  AuthSecretKey,
  type WasmWebClient,
} from "@miden-sdk/miden-sdk";
import { EcdsaSigner } from "@openzeppelin/miden-multisig-client";
import { signerKeyBytes, signerKeyToHex } from "@/lib/utils/signer-key";

// A guardian wallet's signer is a key the Playground generates and keeps in
// the client's keystore, under the guardian wallet's id (the multisig client's
// `bindAccountKey` puts it there). It never goes in the app state, which is
// persisted in clear and feeds project links; the store dump of a saved
// project or tutorial carries it, like the sandbox wallets' keys.
// ECDSA, not Falcon: its serialized secret key is 33 bytes, which the user
// copies and pastes back, where Falcon's is 1282.
export const SIGNER_SCHEME = "ecdsa";

export const newSigner = () => new EcdsaSigner(AuthSecretKey.ecdsaWithRNG());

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

export const signerKeyHex = (secretKey: AuthSecretKey) =>
  signerKeyToHex(secretKey.serialize());

// The signer for a pasted key. Throws a message for the user when it isn't
// one.
export const signerFromHex = (text: string) => {
  const bytes = signerKeyBytes(text);
  let secretKey: AuthSecretKey;
  try {
    secretKey = AuthSecretKey.deserialize(bytes);
  } catch {
    throw new Error("This isn't a signer key.");
  }
  return new EcdsaSigner(secretKey);
};
