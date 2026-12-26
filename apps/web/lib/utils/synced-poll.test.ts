import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { syncedPoll } from "./synced-poll.ts";

// A clock the poll's waits move forward, with no real time spent.
const fakeClock = () => {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
    spend: (ms: number) => {
      time += ms;
    },
  };
};

describe("syncedPoll", () => {
  test("syncs before each look, and returns what a look finds", async () => {
    const clock = fakeClock();
    const calls: string[] = [];
    let looks = 0;
    const found = await syncedPoll({
      sync: async () => {
        calls.push("sync");
      },
      look: async () => {
        calls.push("look");
        looks += 1;
        return looks === 3 ? "note" : undefined;
      },
      intervalMs: 2_000,
      timeoutMs: 300_000,
      ...clock,
    });
    assert.equal(found, "note");
    assert.deepEqual(calls, ["sync", "look", "sync", "look", "sync", "look"]);
    // Two waits between three looks.
    assert.equal(clock.now(), 4_000);
  });

  test("gives up at the time bound, however long each sync takes", async () => {
    const clock = fakeClock();
    let syncs = 0;
    const found = await syncedPoll({
      // A node that hangs: each sync ends at its 10 s deadline.
      sync: async () => {
        syncs += 1;
        clock.spend(10_000);
      },
      look: async () => undefined,
      intervalMs: 2_000,
      timeoutMs: 300_000,
      ...clock,
    });
    assert.equal(found, undefined);
    // 12 s a round: the bound is the clock's, not a count of rounds. The
    // last look, after the last wait, comes with its own sync.
    assert.equal(syncs, 26);
    assert.equal(clock.now(), 310_000);
  });

  test("looks once more after the last wait", async () => {
    const clock = fakeClock();
    let looks = 0;
    const found = await syncedPoll({
      sync: async () => {},
      look: async () => {
        looks += 1;
        return clock.now() >= 4_000 ? "note" : undefined;
      },
      intervalMs: 2_000,
      timeoutMs: 4_000,
      ...clock,
    });
    assert.equal(found, "note");
    assert.equal(looks, 3);
  });
});
