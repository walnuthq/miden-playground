import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { newWalletComponents, usesWalletFactory } from "./new-wallet.ts";

const PUBLIC_KEY =
  "0x1fcde6e60044a1b2c3d4e5f60718293a4b5c6d7e8f9011223344556677889900";

describe("usesWalletFactory", () => {
  test("only a Falcon wallet that isn't upgradable comes from the SDK's factory", () => {
    assert.equal(
      usesWalletFactory({ scheme: "falcon", upgradable: false }),
      true,
    );
    assert.equal(
      usesWalletFactory({ scheme: "ecdsa", upgradable: false }),
      false,
    );
    assert.equal(
      usesWalletFactory({ scheme: "falcon", upgradable: true }),
      false,
    );
    assert.equal(
      usesWalletFactory({ scheme: "ecdsa", upgradable: true }),
      false,
    );
  });
});

describe("newWalletComponents", () => {
  test("a wallet is deployed with Single Sig alone", () => {
    assert.deepEqual(
      newWalletComponents({
        scheme: "ecdsa",
        publicKey: PUBLIC_KEY,
        upgradable: false,
      }).map(({ scriptId }) => scriptId),
      ["auth-single-sig"],
    );
  });

  test("an upgradable one with the Upgrade Manager after it, its Authority slot empty", () => {
    const components = newWalletComponents({
      scheme: "ecdsa",
      publicKey: PUBLIC_KEY,
      upgradable: true,
    });
    assert.deepEqual(
      components.map(({ scriptId }) => scriptId),
      ["auth-single-sig", "upgrade-manager"],
    );
    assert.deepEqual(
      components[0]?.storageSlots.map(({ value }) => value),
      [PUBLIC_KEY, "1"],
    );
    assert.deepEqual(
      components[1]?.storageSlots.map(({ value }) => value),
      ["0"],
    );
  });
});
