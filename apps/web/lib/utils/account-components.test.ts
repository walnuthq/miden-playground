import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { StorageItem } from "../types/account.ts";
import defaultScripts from "../types/default-scripts/index.ts";
import type { Script } from "../types/script.ts";
import {
  authComponents,
  componentStorageSlots,
  componentTitle,
  deployableAccountComponents,
  isBuiltInScript,
  listedAccountComponents,
} from "./account-components.ts";
import { defaultScript } from "./script.ts";

const script = (overrides: Partial<Script>): Script => ({
  ...defaultScript(),
  status: "compiled",
  masp: "AAAA",
  ...overrides,
});

const counter = script({ id: "c", name: "counter-account" });
const draft = script({ id: "d", name: "draft", status: "draft", masp: "" });
const failed = script({ id: "e", name: "failed", status: "error" });
const auth = script({
  id: "a",
  name: "my-auth",
  type: "authentication-component",
});
const note = script({ id: "n", name: "note", type: "note" });
const scripts = [...defaultScripts, counter, draft, failed, auth, note];

describe("account components", () => {
  test("the built-ins, the retired counter's copy included", () => {
    assert.equal(isBuiltInScript({ id: "basic-wallet" }), true);
    assert.equal(isBuiltInScript({ id: "counter-contract" }), true);
    assert.equal(isBuiltInScript({ id: "upgrade-manager" }), true);
    assert.equal(isBuiltInScript(counter), false);
  });

  test("built-ins have titles, the rest their names", () => {
    assert.equal(componentTitle({ id: "auth-no-auth", name: "x" }), "No Auth");
    assert.equal(
      componentTitle({ id: "basic-wallet", name: "x" }),
      "Basic Wallet",
    );
    assert.equal(
      componentTitle({ id: "upgrade-manager", name: "x" }),
      "Upgrade Manager",
    );
    assert.equal(componentTitle(counter), "counter-account");
  });

  test("deploys the user's compiled account components, no built-in", () => {
    assert.deepEqual(
      deployableAccountComponents(scripts).map(({ id }) => id),
      ["c"],
    );
  });

  test("offers the built-in auth components, then the user's", () => {
    assert.deepEqual(
      authComponents(scripts).map(({ id }) => id),
      [
        "auth-no-auth",
        "auth-single-sig",
        "auth-guarded-multisig",
        "auth-network-account",
        "a",
      ],
    );
  });

  test("a component's slots: its schema's, else its package's prefix", () => {
    const storage: StorageItem[] = [
      {
        name: "counter_account::counter_contract::count_map",
        type: "map",
        item: "",
        mapEntries: [],
      },
      {
        name: "miden::standards::auth::singlesig::pub_key",
        type: "value",
        item: "",
        mapEntries: [],
      },
    ];
    assert.deepEqual(componentStorageSlots(counter, storage), [
      { name: "counter_account::counter_contract::count_map", type: "map" },
    ]);
    assert.deepEqual(
      componentStorageSlots(
        {
          name: "counter-account",
          metadata: {
            storage: {
              slots: [{ name: "x::y::z", type: "value", valueType: "word" }],
            },
          },
        },
        storage,
      ),
      [{ name: "x::y::z", type: "value" }],
    );
    assert.deepEqual(
      componentStorageSlots({ name: "other", metadata: null }, storage),
      [],
    );
  });

  test("a slot carries its schema's description", () => {
    const singleSig = defaultScripts.find(({ id }) => id === "auth-single-sig");
    assert.ok(singleSig);
    assert.deepEqual(componentStorageSlots(singleSig, []), [
      { name: "miden::standards::auth::singlesig::pub_key", type: "value" },
      {
        name: "miden::standards::auth::singlesig::scheme",
        type: "value",
        description: "1 = ECDSA, 2 = Falcon",
      },
    ]);
  });
});

describe("listed account components", () => {
  const procedure = (digest: string) =>
    ({ digest }) as Script["procedureExports"][number];
  const counterCode = [procedure("0x01"), procedure("0x02")];
  const newCode = [procedure("0x01"), procedure("0x03")];
  // The workspace's counter, recompiled since deploy: the account runs the
  // older build (counterCode).
  const workspace = script({
    id: "w",
    name: "upgradable-counter",
    commitment: "0xw",
    procedureExports: newCode,
  });
  // The registry's copies of the running code, verified under two names.
  const example = script({
    id: "r1",
    name: "counter-account",
    commitment: "0xr1",
    procedureExports: [procedure("0x02"), procedure("0x01")],
    createdAt: 1,
  });
  const stranger = script({
    id: "r2",
    name: "upgradable-counter",
    commitment: "0xr2",
    procedureExports: counterCode,
    createdAt: 2,
  });
  const ids = ({
    components,
    labelledIds,
  }: ReturnType<typeof listedAccountComponents>) => ({
    components: components.map(({ id }) => id),
    labelled: [...labelledIds],
  });

  test("one copy per code, the first verified, labelled", () => {
    assert.deepEqual(
      ids(
        listedAccountComponents({
          accountScripts: [workspace],
          registryScripts: [stranger, example],
          staleIds: [],
          replaceStale: true,
        }),
      ),
      { components: ["w", "r1"], labelled: ["r1"] },
    );
  });

  test("a copy of a workspace script's code isn't listed, whatever its name", () => {
    const deployed = script({
      id: "c",
      name: "counter-account",
      commitment: "0xc",
      procedureExports: counterCode,
    });
    assert.deepEqual(
      ids(
        listedAccountComponents({
          accountScripts: [deployed],
          registryScripts: [example, stranger],
          staleIds: [],
          replaceStale: true,
        }),
      ),
      { components: ["c"], labelled: [] },
    );
  });

  test("a stale script is replaced by the copy under its name, unlabelled", () => {
    assert.deepEqual(
      ids(
        listedAccountComponents({
          accountScripts: [workspace],
          registryScripts: [example, stranger],
          staleIds: ["w"],
          replaceStale: true,
        }),
      ),
      { components: ["r2"], labelled: [] },
    );
  });

  test("a stale script with no copy under its name stays", () => {
    assert.deepEqual(
      ids(
        listedAccountComponents({
          accountScripts: [workspace],
          registryScripts: [example],
          staleIds: ["w"],
          replaceStale: true,
        }),
      ),
      { components: ["w", "r1"], labelled: ["r1"] },
    );
  });

  test("in a tutorial a stale script is never replaced", () => {
    assert.deepEqual(
      ids(
        listedAccountComponents({
          accountScripts: [workspace],
          registryScripts: [example, stranger],
          staleIds: ["w"],
          replaceStale: false,
        }),
      ),
      { components: ["w", "r1"], labelled: ["r1"] },
    );
  });

  test("components without procedures are compared by commitment", () => {
    const empty = (id: string, commitment: string) =>
      script({ id, name: id, commitment, procedureExports: [] });
    assert.deepEqual(
      ids(
        listedAccountComponents({
          accountScripts: [empty("a", "0xa")],
          registryScripts: [empty("b", "0xa"), empty("c", "0xc")],
          staleIds: [],
          replaceStale: true,
        }),
      ),
      { components: ["a", "c"], labelled: ["c"] },
    );
  });
});
