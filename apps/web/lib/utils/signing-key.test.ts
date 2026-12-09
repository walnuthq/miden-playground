import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { StorageItem } from "../types/account.ts";
import {
  setPublicKeyScript,
  signingKeyCommitment,
  signingKeyScheme,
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
