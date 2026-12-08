import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  isSignerKey,
  SIGNER_KEY_BYTES,
  signerKeyBytes,
  signerKeyToHex,
} from "./signer-key.ts";

const bytes = Uint8Array.from({ length: SIGNER_KEY_BYTES }, (_, i) =>
  i === 0 ? 2 : (i * 37) % 256,
);
const hex = signerKeyToHex(bytes);

describe("signerKeyToHex", () => {
  test("writes two lowercase digits per byte", () => {
    assert.equal(signerKeyToHex(Uint8Array.from([0, 10, 255])), "000aff");
    assert.equal(hex.length, SIGNER_KEY_BYTES * 2);
  });
});

describe("signerKeyBytes", () => {
  test("reads back what signerKeyToHex wrote", () => {
    assert.deepEqual(signerKeyBytes(hex), bytes);
  });

  test("takes a 0x prefix", () => {
    assert.deepEqual(signerKeyBytes(`0x${hex}`), bytes);
    assert.deepEqual(signerKeyBytes(`0X${hex}`), bytes);
  });

  test("takes uppercase digits", () => {
    assert.deepEqual(signerKeyBytes(hex.toUpperCase()), bytes);
  });

  test("trims surrounding spaces and line breaks", () => {
    assert.deepEqual(signerKeyBytes(`  ${hex}\n`), bytes);
    assert.deepEqual(signerKeyBytes(`\t0x${hex} `), bytes);
  });

  test("refuses an empty key", () => {
    assert.throws(() => signerKeyBytes("   "), /Paste the guardian wallet/);
    assert.throws(() => signerKeyBytes("0x"), /Paste the guardian wallet/);
  });

  test("refuses characters that aren't hexadecimal", () => {
    assert.throws(() => signerKeyBytes(`${hex.slice(0, -1)}g`), /hexadecimal/);
    assert.throws(
      () => signerKeyBytes(`${hex.slice(0, 32)} ${hex.slice(32)}`),
      /hexadecimal/,
    );
  });

  test("refuses a key of the wrong length", () => {
    assert.throws(() => signerKeyBytes(hex.slice(0, -2)), /not 2562/);
    assert.throws(() => signerKeyBytes(`${hex}0`), /not 2565/);
    // A serialized ECDSA key: the Playground signs with Falcon.
    assert.throws(() => signerKeyBytes("ab".repeat(33)), /2564.*not 66/);
  });

  test("refuses a key of another scheme, padded to the length", () => {
    const ecdsa = Uint8Array.from(bytes);
    ecdsa[0] = 1;
    assert.throws(
      () => signerKeyBytes(signerKeyToHex(ecdsa)),
      /isn't a signer key/,
    );
  });
});

describe("isSignerKey", () => {
  test("takes a Falcon key's bytes", () => {
    assert.equal(isSignerKey(bytes), true);
  });

  test("refuses an ECDSA key's bytes", () => {
    assert.equal(
      isSignerKey(Uint8Array.from([1, ...bytes.slice(1, 33)])),
      false,
    );
  });
});
