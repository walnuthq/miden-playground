// Changing the key that signs for an account (spec/post-quantum-wallet-
// tutorial.md, PR C): an account whose code has `set_public_key` (the
// Rotatable Single Sig template's) rewrites Single Sig's two slots with it.
// The transaction that does it is still signed by the old key (`auth_tx`
// reads the slots' initial values), the next ones by the new key. No SDK
// import: the unit tests run on plain node.
import type { StorageItem } from "../types/account.ts";
import { SET_PUBLIC_KEY_PROCEDURE_ROOT } from "./account-upgrades.ts";
import {
  defaultProcedureExport,
  invokeProcedureCustomTransactionScript,
} from "./script.ts";
import {
  SINGLE_SIG_PUBLIC_KEY_SLOT,
  SINGLE_SIG_SCHEME_SLOT,
  type SignatureScheme,
  signatureSchemeIds,
} from "./single-sig.ts";
import { wordFelts } from "./storage-slots.ts";

// The scheme the account's key is in, from Single Sig's `scheme` slot:
// undefined without the slot, or for an id the app doesn't name.
export const signingKeyScheme = (
  storage: StorageItem[],
): SignatureScheme | undefined => {
  const item = storage.find(({ name }) => name === SINGLE_SIG_SCHEME_SLOT);
  if (!item || item.type !== "value") {
    return undefined;
  }
  const [id] = wordFelts(item.item);
  return (Object.keys(signatureSchemeIds) as SignatureScheme[]).find(
    (scheme) => BigInt(signatureSchemeIds[scheme]) === id,
  );
};

// The commitment of the key that signs for the account, from Single Sig's
// `pub_key` slot: the key the keystore must hold for the account to sign.
export const signingKeyCommitment = (storage: StorageItem[]) =>
  storage.find(
    ({ name, type }) => name === SINGLE_SIG_PUBLIC_KEY_SLOT && type === "value",
  )?.item;

// The transaction script that installs a key: `publicKey` is its commitment,
// a word in hex. It calls the procedure by root, so no package is linked: the
// account's code is all it needs, whichever script brought the procedure.
export const setPublicKeyScript = ({
  publicKey,
  scheme,
}: {
  publicKey: string;
  scheme: SignatureScheme;
}) =>
  invokeProcedureCustomTransactionScript({
    procedureExport: {
      ...defaultProcedureExport(),
      path: "set_public_key",
      digest: SET_PUBLIC_KEY_PROCEDURE_ROOT,
    },
    procedureInputs: [
      { name: "pub_key", type: "Word", value: publicKey },
      {
        name: "scheme_id",
        type: "Felt",
        value: String(signatureSchemeIds[scheme]),
      },
    ],
  });

// A key as the SDK hands one back, down to what the read-back compares.
type HeldKey = {
  publicKey: () => { toCommitment: () => { toHex: () => string } };
};

// Puts a new signing key in the keystore and reads it back: `publicKey` is
// its commitment, the one the key change's script installs. Throws unless
// the keystore then holds that key, so the change is never submitted for a
// key the Playground couldn't sign with: nothing could undo it.
export const storeSigningKey = async ({
  publicKey,
  store,
  read,
}: {
  publicKey: string;
  store: () => Promise<unknown>;
  // Throws for a key the keystore doesn't hold.
  read: (publicKey: string) => Promise<HeldKey>;
}) => {
  await store();
  let cause: unknown;
  let held: string | undefined;
  try {
    held = (await read(publicKey)).publicKey().toCommitment().toHex();
  } catch (error) {
    cause = error;
  }
  if (held !== publicKey) {
    throw new Error(
      "The keystore didn't keep the new key. The account's key wasn't changed.",
      { cause },
    );
  }
};
