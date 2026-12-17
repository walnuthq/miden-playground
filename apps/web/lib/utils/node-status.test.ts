import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { setImmediate as settled } from "node:timers/promises";
import {
  createNodeWatch,
  type NodeStatus,
  nodeStatusWatched,
} from "./node-status.ts";

// A watch on a node whose status calls the test answers by hand, and what the
// watch said of it.
const watchNode = () => {
  const calls: { resolve: () => void; reject: (error: Error) => void }[] = [];
  const changes: NodeStatus[] = [];
  const watch = createNodeWatch({
    pingNode: () =>
      new Promise<void>((resolve, reject) => calls.push({ resolve, reject })),
    onChange: (status) => changes.push(status),
  });
  return {
    watch,
    calls,
    changes,
    answer: async () => {
      calls.at(-1)?.resolve();
      await settled();
    },
    refuse: async () => {
      calls.at(-1)?.reject(new Error("Failed to fetch"));
      await settled();
    },
  };
};

describe("createNodeWatch", () => {
  test("is unreachable when a failed sync's status call fails too", async () => {
    const { watch, changes, refuse } = watchNode();
    watch.syncEnded("failed");
    assert.deepEqual(changes, []);
    await refuse();
    assert.deepEqual(changes, ["unreachable"]);
  });

  test("says nothing of a failed sync while the node answers", async () => {
    const { watch, changes, answer } = watchNode();
    watch.syncEnded("failed");
    await answer();
    assert.deepEqual(changes, []);
  });

  test("makes no status call while the syncs succeed", () => {
    const { watch, calls } = watchNode();
    watch.syncEnded("synced");
    watch.syncEnded("synced");
    assert.equal(calls.length, 0);
  });

  test("is ok again on the first successful sync", async () => {
    const { watch, changes, refuse } = watchNode();
    watch.syncEnded("failed");
    await refuse();
    watch.syncEnded("synced");
    assert.deepEqual(changes, ["unreachable", "ok"]);
  });

  test("is ok again when the node answers, the sync still failing", async () => {
    const { watch, changes, refuse, answer } = watchNode();
    watch.syncEnded("failed");
    await refuse();
    watch.syncEnded("failed");
    await answer();
    assert.deepEqual(changes, ["unreachable", "ok"]);
  });

  test("ignores a status call that fails after a successful sync", async () => {
    const { watch, changes, refuse } = watchNode();
    watch.syncEnded("failed");
    watch.syncEnded("synced");
    await refuse();
    assert.deepEqual(changes, []);
  });

  // A status call can hang for 10 s, longer than the 5 s between two syncs.
  test("keeps one status call at a time, and its answer counts", async () => {
    const { watch, calls, changes, refuse } = watchNode();
    watch.syncEnded("failed");
    watch.syncEnded("failed");
    assert.equal(calls.length, 1);
    await refuse();
    assert.deepEqual(changes, ["unreachable"]);
  });

  test("says nothing once stopped", async () => {
    const { watch, changes, refuse } = watchNode();
    watch.syncEnded("failed");
    watch.stop();
    await refuse();
    assert.deepEqual(changes, []);
  });
});

describe("nodeStatusWatched", () => {
  const watched = {
    networkId: "mtst" as const,
    visible: true,
    switching: false,
  };

  test("watches a visible tab on a network with a node", () => {
    for (const networkId of ["mm", "mtst", "mdev", "mlcl"] as const) {
      assert.equal(nodeStatusWatched({ ...watched, networkId }), true);
    }
  });

  test("never watches the MockChain sandbox", () => {
    assert.equal(nodeStatusWatched({ ...watched, networkId: "mmck" }), false);
  });

  test("doesn't watch a hidden tab", () => {
    assert.equal(nodeStatusWatched({ ...watched, visible: false }), false);
  });

  test("doesn't watch during a workspace switch", () => {
    assert.equal(nodeStatusWatched({ ...watched, switching: true }), false);
  });
});
