// The built-in Single Sig authentication component: the signature schemes it
// verifies and the two storage slots that say which key and scheme sign for
// an account. No SDK import: the unit tests run on plain node, and the
// built-ins' storage schemas read it.
import type { StorageSlot } from "../types/storage-slot.ts";

export const SINGLE_SIG_ID = "auth-single-sig";

// The schemes, by the label the app shows. Falcon first: the default.
export const signatureSchemes = { falcon: "Falcon", ecdsa: "ECDSA" } as const;

export type SignatureScheme = keyof typeof signatureSchemes;

export const DEFAULT_SIGNATURE_SCHEME: SignatureScheme = "falcon";

// The protocol's scheme ids (`miden::standards::auth::signature`): the value
// of Single Sig's `scheme` slot, and the first byte of a serialized
// `AuthSecretKey`.
export const signatureSchemeIds = {
  ecdsa: 1,
  falcon: 2,
} as const satisfies Record<SignatureScheme, number>;

// What the Components tab shows under the `scheme` slot's name.
export const SINGLE_SIG_SCHEME_DESCRIPTION = `${signatureSchemeIds.ecdsa} = ${signatureSchemes.ecdsa}, ${signatureSchemeIds.falcon} = ${signatureSchemes.falcon}`;

export const SINGLE_SIG_PUBLIC_KEY_SLOT =
  "miden::standards::auth::singlesig::pub_key";
export const SINGLE_SIG_SCHEME_SLOT =
  "miden::standards::auth::singlesig::scheme";

// Single Sig as an account is deployed with it: `publicKey` is the key's
// commitment, a word in hex.
export const singleSigComponent = ({
  scheme,
  publicKey,
}: {
  scheme: SignatureScheme;
  publicKey: string;
}): { scriptId: string; storageSlots: StorageSlot[] } => ({
  scriptId: SINGLE_SIG_ID,
  storageSlots: [
    { name: SINGLE_SIG_PUBLIC_KEY_SLOT, type: "value", value: publicKey },
    {
      name: SINGLE_SIG_SCHEME_SLOT,
      type: "value",
      value: String(signatureSchemeIds[scheme]),
    },
  ],
});
