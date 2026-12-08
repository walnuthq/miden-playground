// A guardian wallet's signer key, as the Playground shows it and takes it back:
// the hex of `AuthSecretKey.serialize()` for a Falcon key, a scheme byte then
// the 1281-byte secret. Kept apart from lib/multisig-signer.ts, which needs
// the SDK, so the unit tests can run it on plain node.

import { signatureSchemeIds } from "./single-sig.ts";

export const SIGNER_KEY_BYTES = 1282;

// The scheme byte of a Falcon key: its scheme's id. An ECDSA key's is 1, and
// its 33 bytes still deserialize when more bytes follow them.
const FALCON_SCHEME_BYTE = signatureSchemeIds.falcon;

// Whether these are the bytes of a signer key: a serialized Falcon key.
export const isSignerKey = (bytes: Uint8Array) =>
  bytes.length === SIGNER_KEY_BYTES && bytes[0] === FALCON_SCHEME_BYTE;

export const signerKeyToHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

// The bytes of a pasted signer key: hex, with or without `0x`, surrounding
// spaces trimmed. Throws a message for the user on anything else.
export const signerKeyBytes = (text: string) => {
  const hex = text.trim().replace(/^0x/i, "");
  if (hex === "") {
    throw new Error("Paste the guardian wallet's signer key.");
  }
  if (!/^[0-9a-f]*$/i.test(hex)) {
    throw new Error(
      "A signer key is written in hexadecimal: only 0-9 and a-f.",
    );
  }
  if (hex.length !== SIGNER_KEY_BYTES * 2) {
    throw new Error(
      `A signer key is ${SIGNER_KEY_BYTES * 2} hexadecimal characters long, not ${hex.length}.`,
    );
  }
  const bytes = Uint8Array.from(hex.match(/.{2}/g) ?? [], (byte) =>
    Number.parseInt(byte, 16),
  );
  if (!isSignerKey(bytes)) {
    throw new Error("This isn't a signer key.");
  }
  return bytes;
};
