import {
  AccountId,
  AuthSecretKey,
  type WasmWebClient,
} from "@miden-sdk/miden-sdk";
import { FalconSigner } from "@openzeppelin/miden-multisig-client";
import {
  isSignerKey,
  signerKeyBytes,
  signerKeyToHex,
} from "@/lib/utils/signer-key";

// A guardian wallet's signer is a key the Playground generates and keeps in
// the client's keystore, under the guardian wallet's id (the multisig client's
// `bindAccountKey` puts it there). It never goes in the app state, which is
// persisted in clear and feeds project links; the store dump of a saved
// project or tutorial carries it, like the sandbox wallets' keys.
// Falcon, like the sandbox wallets: post-quantum. Its serialized secret key is
// 1282 bytes, so the user copies it with a button and nothing prints it.
// Miden Guardian's own key is asked for in the same scheme.
// The scheme is named here and in `isSignerKey` (lib/utils/signer-key.ts),
// nowhere else.
export const SIGNER_SCHEME = "falcon";
const newKey = () => AuthSecretKey.rpoFalconWithRNG();
const toSigner = (secretKey: AuthSecretKey) => new FalconSigner(secretKey);

export const newSigner = () => toSigner(newKey());

// The signer for a key read from the keystore. A guardian wallet deployed
// before the signer moved to Falcon holds an ECDSA key, which no longer signs
// here.
export const signerFromKey = (secretKey: AuthSecretKey) => {
  if (!isSignerKey(secretKey.serialize())) {
    throw new Error(
      "This guardian wallet uses an older signer key. Deploy a new one.",
    );
  }
  return toSigner(secretKey);
};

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
  return toSigner(secretKey);
};
