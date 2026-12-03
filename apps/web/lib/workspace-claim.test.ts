import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

// A localStorage stand-in, shared by "tabs": `fail` makes it throw, as a
// blocked storage does.
const store = new Map<string, string>();
let fail = false;
const check = () => {
  if (fail) {
    throw new Error("SecurityError");
  }
};
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => {
      check();
      return store.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      check();
      store.set(key, value);
    },
  },
});

const { adoptWorkspace, claimWorkspace, workspaceReplaced } =
  await import("./workspace-claim.ts");

const KEY = "miden-playground:workspace";

beforeEach(() => {
  store.clear();
  fail = false;
  adoptWorkspace();
});

test("the first tab names the workspace, the next ones adopt it", () => {
  const id = store.get(KEY);
  assert.match(id ?? "", /^[0-9a-f-]{36}$/);
  adoptWorkspace();
  assert.equal(store.get(KEY), id);
  assert.equal(workspaceReplaced(), false);
});

test("a switch in this tab claims the workspace under a new id", () => {
  const id = store.get(KEY);
  assert.equal(claimWorkspace(), true);
  assert.notEqual(store.get(KEY), id);
  assert.equal(workspaceReplaced(), false);
});

test("another tab's claim replaces this tab, for good", () => {
  const id = store.get(KEY) as string;
  store.set(KEY, "another-tab");
  assert.equal(workspaceReplaced(), true);
  // Even if the key reads this tab's id again.
  store.set(KEY, id);
  assert.equal(workspaceReplaced(), true);
});

test("a replaced tab can't claim the workspace back", () => {
  store.set(KEY, "another-tab");
  assert.equal(claimWorkspace(), false);
  assert.equal(store.get(KEY), "another-tab");
});

test("a removed key replaces the tab", () => {
  store.delete(KEY);
  assert.equal(workspaceReplaced(), true);
});

test("a tab loaded after a switch runs the new workspace", () => {
  store.set(KEY, "another-tab");
  adoptWorkspace();
  assert.equal(workspaceReplaced(), false);
});

test("with storage blocked nothing is checked", () => {
  fail = true;
  adoptWorkspace();
  assert.equal(workspaceReplaced(), false);
  assert.equal(claimWorkspace(), true);
  fail = false;
  assert.equal(workspaceReplaced(), false);
});

test("storage that fails later doesn't replace the tab", () => {
  fail = true;
  assert.equal(workspaceReplaced(), false);
  assert.equal(claimWorkspace(), true);
});
