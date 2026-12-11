import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { StorageItem } from "../types/account.ts";
import {
  setPublicKeyScript,
  signingKeyCommitment,
  signingKeyScheme,
  storeSigningKey,
} from "./signing-key.ts";

const valueItem = (name: string, item: string): StorageItem => ({
  name,
  type: "value",
  item,
  mapEntries: [],
});

const PUBLIC_KEY =
  "0x888a9ae2afcaf9c4cee81ef646f9c951506bfc9dcd215d4112e1a7677a879626";

const singleSigStorage = (scheme: string) => [
  valueItem("miden::standards::auth::singlesig::pub_key", PUBLIC_KEY),
  valueItem("miden::standards::auth::singlesig::scheme", scheme),
];

describe("signingKeyScheme", () => {
  test("reads Single Sig's scheme slot: 1 is ECDSA, 2 is Falcon", () => {
    assert.equal(
      signingKeyScheme(
        singleSigStorage(
          "0x0100000000000000000000000000000000000000000000000000000000000000",
        ),
      ),
      "ecdsa",
    );
    assert.equal(
      signingKeyScheme(
        singleSigStorage(
          "0x0200000000000000000000000000000000000000000000000000000000000000",
        ),
      ),
      "falcon",
    );
  });

  test("is undefined without the slot or for an id the app doesn't name", () => {
    assert.equal(signingKeyScheme([]), undefined);
    assert.equal(
      signingKeyScheme(
        singleSigStorage(
          "0x0300000000000000000000000000000000000000000000000000000000000000",
        ),
      ),
      undefined,
    );
  });
});

describe("signingKeyCommitment", () => {
  test("is Single Sig's pub_key slot, the key's commitment", () => {
    assert.equal(
      signingKeyCommitment(
        singleSigStorage(
          "0x0200000000000000000000000000000000000000000000000000000000000000",
        ),
      ),
      PUBLIC_KEY,
    );
  });

  test("is undefined without the slot", () => {
    assert.equal(signingKeyCommitment([]), undefined);
  });
});

describe("setPublicKeyScript", () => {
  // Checked on the SDK 0.19.0 mock chain (Node binding): the account's
  // `pub_key` slot then holds PUBLIC_KEY and `scheme` 2, and the Falcon key
  // signs the next transaction. Called by root: no package is linked, so the
  // account's code is all it needs.
  test("calls set_public_key by root with the key, then the scheme id", () => {
    assert.equal(
      setPublicKeyScript({ publicKey: PUBLIC_KEY, scheme: "falcon" }),
      `
use miden::core::sys

@transaction_script
pub proc main(args: word)
    push.2
push.${PUBLIC_KEY}
    call.0xc9d1e9af5b13cbfb242e1330037ac5d3986e8436ca218b88262ec7199b859ea6
    exec.sys::truncate_stack
end
`,
    );
  });
});

// A keystore as the SDK's client is one: a key goes in, and is read back by
// its public key's commitment, which throws for a key it doesn't hold.
const OTHER_PUBLIC_KEY =
  "0x1111111111111111111111111111111111111111111111111111111111111111";

const keyOf = (commitment: string) => ({
  publicKey: () => ({ toCommitment: () => ({ toHex: () => commitment }) }),
});

const keystore = () => {
  const keys = new Map<string, ReturnType<typeof keyOf>>();
  return {
    keys,
    read: async (publicKey: string) => {
      const key = keys.get(publicKey);
      if (!key) {
        throw new Error("no key for this commitment");
      }
      return key;
    },
  };
};

describe("storeSigningKey", () => {
  test("resolves once the keystore gives the stored key back", async () => {
    const { keys, read } = keystore();
    await assert.doesNotReject(
      storeSigningKey({
        publicKey: PUBLIC_KEY,
        store: async () => {
          keys.set(PUBLIC_KEY, keyOf(PUBLIC_KEY));
        },
        read,
      }),
    );
  });

  test("throws when the keystore doesn't give the key back", async () => {
    const { read } = keystore();
    await assert.rejects(
      storeSigningKey({ publicKey: PUBLIC_KEY, store: async () => {}, read }),
      (error: Error) =>
        /keystore .* new key/.test(error.message) &&
        (error.cause as Error).message === "no key for this commitment",
    );
  });

  test("throws when the keystore gives back another key", async () => {
    await assert.rejects(
      storeSigningKey({
        publicKey: PUBLIC_KEY,
        store: async () => {},
        read: async () => keyOf(OTHER_PUBLIC_KEY),
      }),
      /keystore .* new key/,
    );
  });
});
