import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { StorageItem } from "../types/account.ts";
import defaultScripts from "../types/default-scripts/index.ts";
import type { Script } from "../types/script.ts";
import {
  codeStatusRoots,
  staleComponentIds,
  storageLayoutMismatches,
  upgradeComponents,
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
  test("asks for the upgrade root and the user's components' roots", () => {
    assert.deepEqual(
      codeStatusRoots({
        componentScripts: [basicWallet, upgradeManager, counter],
        upgradeRoot: "0xupgrade",
      }),
      ["0xupgrade", "0xget", "0xincrement"],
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
        replacedId: "counter",
        scriptId: "counter-5",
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
