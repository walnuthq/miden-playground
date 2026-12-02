// A guardian wallet's signer key, as the Playground shows it and takes it back:
// the hex of `AuthSecretKey.serialize()` for an ECDSA k256 key, a scheme byte
// then the 32-byte secret. Kept apart from lib/multisig-signer.ts, which needs
// the SDK, so the unit tests can run it on plain node.

export const SIGNER_KEY_BYTES = 33;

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
  return Uint8Array.from(hex.match(/.{2}/g) ?? [], (byte) =>
    Number.parseInt(byte, 16),
  );
};
