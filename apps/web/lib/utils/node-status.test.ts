import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  failedSyncsAfter,
  nodeStatus,
  nodeStatusWatched,
  type SyncOutcome,
} from "./node-status.ts";

const statusAfter = (outcomes: SyncOutcome[]) =>
  nodeStatus(outcomes.reduce(failedSyncsAfter, 0));

describe("nodeStatus", () => {
  test("is ok before any sync", () => {
    assert.equal(statusAfter([]), "ok");
  });

  test("stays ok after one failed sync", () => {
    assert.equal(statusAfter(["synced", "failed"]), "ok");
  });

  test("is unreachable after two failed syncs in a row", () => {
    assert.equal(statusAfter(["failed", "failed"]), "unreachable");
    assert.equal(statusAfter(["failed", "failed", "failed"]), "unreachable");
  });

  test("needs the failures in a row", () => {
    assert.equal(statusAfter(["failed", "synced", "failed"]), "ok");
  });

  test("is ok again on the first successful sync", () => {
    assert.equal(statusAfter(["failed", "failed", "synced"]), "ok");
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
