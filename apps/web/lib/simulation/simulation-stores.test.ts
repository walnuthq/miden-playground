import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  deleteAbandonedSimulationStores,
  holdSimulationStore,
  newSimulationStoreName,
  SIMULATION_STORE_PREFIX,
} from "./simulation-stores.ts";

// On the real Web Locks, which node has: each test frees what it holds.
const { locks } = globalThis.navigator;

const cleanup = (own: string, stores: string[]) => {
  const left = new Set(stores);
  return {
    left,
    run: () =>
      deleteAbandonedSimulationStores({
        locks,
        own,
        listStores: async () => [...left],
        deleteStore: async (name) => {
          left.delete(name);
        },
      }),
  };
};

describe("simulation stores", () => {
  test("a name per page, under the prefix", () => {
    const first = newSimulationStoreName();
    assert.ok(first.startsWith(`${SIMULATION_STORE_PREFIX}_`));
    assert.notEqual(first, newSimulationStoreName());
  });

  test("deletes the stores no page holds, never its own or a live page's", async () => {
    const own = newSimulationStoreName();
    const live = newSimulationStoreName();
    const closed = newSimulationStoreName();
    const releaseOwn = await holdSimulationStore(locks, own);
    const releaseLive = await holdSimulationStore(locks, live);
    const { left, run } = cleanup(own, [
      own,
      live,
      closed,
      // The name before it was per page, and the networks' stores.
      SIMULATION_STORE_PREFIX,
      "MidenClientDB_mtst",
      "mock_client_db",
    ]);
    assert.deepEqual(await run(), [SIMULATION_STORE_PREFIX, closed].sort());
    assert.deepEqual(
      [...left].sort(),
      [own, live, "MidenClientDB_mtst", "mock_client_db"].sort(),
    );
    // Once the live page is gone, its store goes too.
    releaseLive();
    assert.deepEqual(await run(), [live]);
    releaseOwn();
  });

  test("a page's lock is its own until released", async () => {
    const store = newSimulationStoreName();
    const release = await holdSimulationStore(locks, store);
    const granted = await locks.request(
      `playground-simulation-store:${store}`,
      { ifAvailable: true },
      (lock) => lock !== null,
    );
    assert.equal(granted, false);
    release();
  });
});
