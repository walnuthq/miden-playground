import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Account } from "@/lib/types/account";
import type { Script } from "@/lib/types/script";
import { defaultAccount } from "@/lib/utils/account";
import { defaultProcedureExport, defaultScript } from "@/lib/utils/script";
import { postQuantumWallet } from "./wallet.ts";

// set_public_key's root (spec/post-quantum-wallet-tutorial.md, step 0).
const SET_PUBLIC_KEY =
  "0xc9d1e9af5b13cbfb242e1330037ac5d3986e8436ca218b88262ec7199b859ea6";
const AUTH_TX =
  "0xef78e050e8a0086115519fc1440ef6f26d94b63292a4d55f0aa1cd3451777565";
const ECDSA =
  "0x0100000000000000000000000000000000000000000000000000000000000000";
const FALCON =
  "0x0200000000000000000000000000000000000000000000000000000000000000";

const wallet = ({
  id,
  components,
  scheme,
}: {
  id: string;
  components: string[];
  scheme: string;
}): Account => ({
  ...defaultAccount(),
  id,
  name: id,
  identifier: `mmck1${id}`,
  components,
  storage: [
    {
      name: "miden::standards::auth::singlesig::pub_key",
      type: "value",
      item: `0x${"ab".repeat(32)}`,
      mapEntries: [],
    },
    {
      name: "miden::standards::auth::singlesig::scheme",
      type: "value",
      item: scheme,
      mapEntries: [],
    },
  ],
});

const rotatable = (digests: string[]): Script => ({
  ...defaultScript(),
  id: "8f9e0c1a-0000-4000-8000-000000000000",
  name: "rotatable-auth",
  type: "authentication-component",
  status: "compiled",
  procedureExports: digests.map((digest) => ({
    ...defaultProcedureExport(),
    digest,
  })),
});

describe("postQuantumWallet", () => {
  test("finds the upgradable ECDSA wallet of step 1", () => {
    const accounts = [
      wallet({
        id: "falcon",
        components: ["basic-wallet", "auth-single-sig"],
        scheme: FALCON,
      }),
      wallet({
        id: "ecdsa",
        components: ["basic-wallet", "auth-single-sig", "upgrade-manager"],
        scheme: ECDSA,
      }),
    ];
    assert.equal(
      postQuantumWallet({ accounts, scripts: [] }).wallet?.id,
      "ecdsa",
    );
  });

  test("after the upgrade and the switch to Falcon, the wallet running the script", () => {
    const script = rotatable([AUTH_TX, SET_PUBLIC_KEY]);
    const accounts = [
      wallet({
        id: "another",
        components: ["basic-wallet", "auth-single-sig", "upgrade-manager"],
        scheme: ECDSA,
      }),
      wallet({
        id: "upgraded",
        components: ["basic-wallet", script.id, "upgrade-manager"],
        scheme: FALCON,
      }),
    ];
    const found = postQuantumWallet({ accounts, scripts: [script] });
    assert.equal(found.script?.id, script.id);
    assert.equal(found.wallet?.id, "upgraded");
    assert.equal(found.scheme, "falcon");
  });

  test("names a wallet created with the wrong choices, while none is right", () => {
    const falcon = wallet({
      id: "falcon",
      components: ["basic-wallet", "auth-single-sig", "upgrade-manager"],
      scheme: FALCON,
    });
    const plain = wallet({
      id: "plain",
      components: ["basic-wallet", "auth-single-sig"],
      scheme: ECDSA,
    });
    assert.deepEqual(
      postQuantumWallet({ accounts: [falcon], scripts: [] }).mistake,
      { account: falcon, falcon: true, notUpgradable: false },
    );
    assert.deepEqual(
      postQuantumWallet({ accounts: [plain], scripts: [] }).mistake,
      { account: plain, falcon: false, notUpgradable: true },
    );
    const right = wallet({
      id: "right",
      components: ["basic-wallet", "auth-single-sig", "upgrade-manager"],
      scheme: ECDSA,
    });
    assert.equal(
      postQuantumWallet({ accounts: [plain, right], scripts: [] }).mistake,
      undefined,
    );
  });

  test("the script can change the key once a build exporting set_public_key's root is compiled", () => {
    const canChange = (script: Script) =>
      postQuantumWallet({ accounts: [], scripts: [script] }).scriptChangesKey;
    assert.equal(canChange(rotatable([AUTH_TX, SET_PUBLIC_KEY])), true);
    // An edited set_public_key has another root.
    assert.equal(canChange(rotatable([AUTH_TX, "0x1234"])), false);
    assert.equal(
      canChange({ ...rotatable([AUTH_TX, SET_PUBLIC_KEY]), status: "draft" }),
      false,
    );
  });

  test("a second script created from the example replaces an edited first one", () => {
    const edited = rotatable([AUTH_TX, "0x1234"]);
    const second = {
      ...rotatable([AUTH_TX, SET_PUBLIC_KEY]),
      id: "second",
    };
    const found = postQuantumWallet({
      accounts: [],
      scripts: [edited, second],
    });
    assert.equal(found.script?.id, "second");
    assert.equal(found.scriptChangesKey, true);
  });

  test("the script the wallet runs, whichever builds the others have", () => {
    const first = rotatable([AUTH_TX, SET_PUBLIC_KEY]);
    const run = { ...rotatable([AUTH_TX, "0x1234"]), id: "run" };
    const upgraded = wallet({
      id: "upgraded",
      components: ["basic-wallet", "run", "upgrade-manager"],
      scheme: ECDSA,
    });
    const found = postQuantumWallet({
      accounts: [upgraded],
      scripts: [first, run],
    });
    assert.equal(found.script?.id, "run");
    assert.equal(found.wallet?.id, "upgraded");
  });
});
