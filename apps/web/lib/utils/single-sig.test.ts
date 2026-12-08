import assert from "node:assert/strict";
import { describe, test } from "node:test";
import defaultScripts from "../types/default-scripts/index.ts";
import {
  SINGLE_SIG_ID,
  signatureSchemeIds,
  singleSigComponent,
} from "./single-sig.ts";

const PUBLIC_KEY =
  "0x1fcde6e60044a1b2c3d4e5f60718293a4b5c6d7e8f9011223344556677889900";

describe("signature schemes", () => {
  test("the protocol's ids: 1 is ECDSA, 2 is Falcon", () => {
    assert.deepEqual(signatureSchemeIds, { ecdsa: 1, falcon: 2 });
  });
});

describe("the built-in Single Sig's storage schema", () => {
  test("names the scheme ids under the scheme slot", () => {
    const singleSig = defaultScripts.find(({ id }) => id === SINGLE_SIG_ID);
    assert.equal(
      singleSig?.metadata?.storage?.slots.find(
        ({ name }) => name === "miden::standards::auth::singlesig::scheme",
      )?.description,
      "1 = ECDSA, 2 = Falcon",
    );
  });
});

describe("singleSigComponent", () => {
  test("is Single Sig on the key's commitment and its scheme's id", () => {
    assert.deepEqual(
      singleSigComponent({ scheme: "ecdsa", publicKey: PUBLIC_KEY }),
      {
        scriptId: "auth-single-sig",
        storageSlots: [
          {
            name: "miden::standards::auth::singlesig::pub_key",
            type: "value",
            value: PUBLIC_KEY,
          },
          {
            name: "miden::standards::auth::singlesig::scheme",
            type: "value",
            value: "1",
          },
        ],
      },
    );
    assert.equal(
      singleSigComponent({ scheme: "falcon", publicKey: PUBLIC_KEY })
        .storageSlots[1]?.value,
      "2",
    );
  });

  test("sets the slots the built-in Single Sig declares", () => {
    const singleSig = defaultScripts.find(({ id }) => id === SINGLE_SIG_ID);
    assert.deepEqual(
      singleSigComponent({
        scheme: "falcon",
        publicKey: PUBLIC_KEY,
      }).storageSlots.map(({ name, type }) => ({ name, type })),
      singleSig?.metadata?.storage?.slots.map(({ name, type }) => ({
        name,
        type,
      })),
    );
  });
});
