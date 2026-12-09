import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { StorageItem } from "../types/account.ts";
import defaultScripts from "../types/default-scripts/index.ts";
import type { Script } from "../types/script.ts";
import {
  codeStatusRoots,
  componentMissingRoots,
  staleComponentIds,
  storageLayoutMismatches,
  upgradeComponents,
  upgradeTargets,
} from "./account-code-status.ts";
import { defaultProcedureExport, defaultScript } from "./script.ts";

const exports = (...digests: string[]) =>
  digests.map((digest) => ({ ...defaultProcedureExport(), digest }));

const counter: Script = {
  ...defaultScript(),
  id: "counter",
  name: "counter-account",
  type: "account-component",
  status: "compiled",
  procedureExports: exports("0xget", "0xincrement"),
  metadata: {
    storage: {
      slots: [
        {
          name: "counter_account::count_map",
          type: "map",
          keyType: "word",
          valueType: "word",
        },
      ],
    },
  },
};
const builtIn = (id: string) => {
  const script = defaultScripts.find((script) => script.id === id);
  assert.ok(script);
  return script;
};
// A user's authentication component with Single Sig's two slots, as the
// Rotatable Single Sig template's package has them.
const rotatable: Script = {
  ...defaultScript(),
  id: "rotatable",
  name: "my-auth",
  type: "authentication-component",
  status: "compiled",
  masp: "AAAA",
  procedureExports: exports("0xauth_tx", "0xset_public_key"),
  metadata: builtIn("auth-single-sig").metadata,
};
const basicWallet = builtIn("basic-wallet");
const upgradeManager = builtIn("upgrade-manager");

const item = (name: string, type: "value" | "map"): StorageItem => ({
  name,
  type,
  item: "",
  mapEntries: [],
});
const storage = [
  item("counter_account::count_map", "map"),
  item("miden::standards::access::authority::authority_config", "value"),
  item("miden::standards::inspection::storage_schema::commitment", "value"),
];

describe("account code status", () => {
  test("asks for the known roots and the user's components' roots", () => {
    assert.deepEqual(
      codeStatusRoots({
        componentScripts: [basicWallet, upgradeManager, counter],
        knownRoots: ["0xupgrade", "0xsetpublickey"],
      }),
      ["0xupgrade", "0xsetpublickey", "0xget", "0xincrement"],
    );
  });

  test("a known root the code lacks counts only when a component exports it", () => {
    const rotatable = {
      ...counter,
      procedureExports: exports("0xsetpublickey"),
    };
    const knownRoots = ["0xupgrade", "0xsetpublickey"];
    const missing = ["0xupgrade", "0xsetpublickey", "0xincrement"];
    assert.deepEqual(
      componentMissingRoots({
        componentScripts: [basicWallet, upgradeManager, counter],
        knownRoots,
        missing,
      }),
      ["0xincrement"],
    );
    assert.deepEqual(
      componentMissingRoots({
        componentScripts: [basicWallet, upgradeManager, rotatable],
        knownRoots,
        missing,
      }),
      ["0xsetpublickey", "0xincrement"],
    );
  });

  test("a component with a root the code lacks is stale, a built-in never", () => {
    assert.deepEqual(
      staleComponentIds({
        componentScripts: [basicWallet, upgradeManager, counter],
        missingRoots: [
          "0xincrement",
          basicWallet.procedureExports[0]?.digest ?? "",
        ],
      }),
      ["counter"],
    );
    assert.deepEqual(
      staleComponentIds({
        componentScripts: [counter],
        missingRoots: ["0xupgrade"],
      }),
      [],
    );
  });

  test("the new components: the account's, one swapped, slots empty", () => {
    const counter5 = { ...counter, id: "counter-5" };
    assert.deepEqual(
      upgradeComponents({
        componentIds: [
          "basic-wallet",
          "auth-no-auth",
          "upgrade-manager",
          "counter",
        ],
        replacements: { counter: "counter-5" },
        scripts: [...defaultScripts, counter, counter5],
        storage,
      }),
      [
        { scriptId: "auth-no-auth", storageSlots: [] },
        {
          scriptId: "upgrade-manager",
          storageSlots: [
            {
              name: "miden::standards::access::authority::authority_config",
              type: "value",
              value: "0",
            },
          ],
        },
        {
          scriptId: "counter-5",
          storageSlots: [
            { name: "counter_account::count_map", type: "map", value: "" },
          ],
        },
      ],
    );
  });

  test("the new components: the auth component swapped too", () => {
    const counter5 = { ...counter, id: "counter-5" };
    assert.deepEqual(
      upgradeComponents({
        componentIds: [
          "basic-wallet",
          "auth-single-sig",
          "upgrade-manager",
          "counter",
        ],
        replacements: { "auth-single-sig": "rotatable", counter: "counter-5" },
        scripts: [...defaultScripts, counter, counter5, rotatable],
        storage,
      }).map(({ scriptId, storageSlots }) => [
        scriptId,
        storageSlots.map(({ name, value }) => `${name}=${value}`),
      ]),
      [
        [
          "rotatable",
          [
            "miden::standards::auth::singlesig::pub_key=0",
            "miden::standards::auth::singlesig::scheme=0",
          ],
        ],
        [
          "upgrade-manager",
          ["miden::standards::access::authority::authority_config=0"],
        ],
        ["counter-5", ["counter_account::count_map="]],
      ],
    );
  });

  const targets = (componentIds: string[], scripts: Script[]) => {
    const { auth, component } = upgradeTargets({ componentIds, scripts });
    return {
      auth: [auth.replacedId, auth.choices.map(({ id }) => id)],
      component: [component.replacedId, component.choices.map(({ id }) => id)],
    };
  };

  test("a wallet's Single Sig can be swapped for the user's auth components", () => {
    const draft: Script = {
      ...rotatable,
      id: "draft-auth",
      status: "draft",
      masp: "",
    };
    assert.deepEqual(
      targets(
        ["basic-wallet", "auth-single-sig", "upgrade-manager"],
        [...defaultScripts, counter, rotatable, draft],
      ),
      {
        auth: ["auth-single-sig", ["auth-single-sig", "rotatable"]],
        // No account component of the user's: nothing to swap there.
        component: ["", []],
      },
    );
  });

  test("an account on a user's auth component can go back to Single Sig", () => {
    assert.deepEqual(
      targets(
        ["basic-wallet", "rotatable", "upgrade-manager"],
        [...defaultScripts, rotatable],
      ).auth,
      ["rotatable", ["auth-single-sig", "rotatable"]],
    );
  });

  test("the other built-in auth components are fixed", () => {
    const compiledCounter = { ...counter, masp: "AAAA" };
    for (const authId of [
      "auth-no-auth",
      "auth-guarded-multisig",
      "auth-network-account",
    ]) {
      assert.deepEqual(
        targets(
          ["basic-wallet", authId, "upgrade-manager", "counter"],
          [...defaultScripts, compiledCounter, rotatable],
        ),
        { auth: [authId, []], component: ["counter", ["counter"]] },
      );
      // Without an account component of the user's, nothing is offered.
      assert.deepEqual(
        targets(
          ["basic-wallet", authId, "upgrade-manager"],
          [...defaultScripts, compiledCounter, rotatable],
        ).component,
        ["", []],
      );
    }
  });

  test("the same layout matches, the builder's own slot aside", () => {
    assert.deepEqual(
      storageLayoutMismatches({
        newSlots: [
          { name: "counter_account::count_map", type: "map" },
          {
            name: "miden::standards::access::authority::authority_config",
            type: "value",
          },
        ],
        storage,
      }),
      [],
    );
  });

  test("names the added, removed and retyped slots", () => {
    assert.deepEqual(
      storageLayoutMismatches({
        newSlots: [
          { name: "counter_account::count_map", type: "value" },
          { name: "counter_account::extra", type: "value" },
        ],
        storage,
      }),
      [
        { name: "counter_account::extra", reason: "added" },
        {
          name: "miden::standards::access::authority::authority_config",
          reason: "removed",
        },
        { name: "counter_account::count_map", reason: "kind" },
      ],
    );
  });
});
