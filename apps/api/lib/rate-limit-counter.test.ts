import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearEndedWindow,
  countRequest,
  type RateLimitStorage,
} from "./rate-limit-counter.ts";

const START = Date.UTC(2026, 11, 16, 12);

// What a Durable Object's storage keeps, and the alarm set on it.
const fakeStorage = () => {
  const entries = new Map<string, unknown>();
  const storage = {
    alarm: undefined as number | undefined,
    size: () => entries.size,
    kv: {
      get: <T>(key: string) => structuredClone(entries.get(key)) as T,
      put: (key: string, value: unknown) => {
        entries.set(key, structuredClone(value));
      },
    },
    setAlarm: async (time: number) => {
      storage.alarm = time;
    },
    deleteAll: async () => {
      entries.clear();
      storage.alarm = undefined;
    },
  } satisfies RateLimitStorage & Record<string, unknown>;
  return storage;
};

const send = async (
  storage: RateLimitStorage,
  requests: number,
  now: number,
) => {
  const results = [];
  for (let request = 0; request < requests; request += 1) {
    results.push(await countRequest({ storage, now, limit: 30 }));
  }
  return results;
};

test("the 31st request of a window is refused", async () => {
  const results = await send(fakeStorage(), 31, START);
  assert.equal(results.filter(({ allowed }) => allowed).length, 30);
  assert.equal(results[30]?.allowed, false);
});

test("a new window resets the count", async () => {
  const storage = fakeStorage();
  await send(storage, 31, START);
  const [lastOfWindow] = await send(storage, 1, START + 59_999);
  assert.equal(lastOfWindow?.allowed, false);
  const nextWindow = await send(storage, 31, START + 60_000);
  assert.equal(nextWindow.filter(({ allowed }) => allowed).length, 30);
});

test("a refusal says how many seconds are left, rounded up", async () => {
  const storage = fakeStorage();
  await send(storage, 30, START);
  const [early] = await send(storage, 1, START + 15_000);
  assert.deepEqual(early, { allowed: false, retryAfter: 45 });
  const [late] = await send(storage, 1, START + 59_999);
  assert.deepEqual(late, { allowed: false, retryAfter: 1 });
});

test("the storage is cleared once the window ends", async () => {
  const storage = fakeStorage();
  await send(storage, 5, START);
  assert.equal(storage.alarm, START + 60_000);
  await clearEndedWindow({ storage, now: START + 60_000 });
  assert.equal(storage.size(), 0);
  assert.equal(storage.alarm, undefined);
});

// An alarm can run late, after a request opened the next window, or early.
test("an alarm leaves a window that hasn't ended, and runs again", async () => {
  const storage = fakeStorage();
  await send(storage, 30, START);
  storage.alarm = undefined;
  await clearEndedWindow({ storage, now: START + 59_000 });
  assert.equal(storage.alarm, START + 60_000);
  const [result] = await send(storage, 1, START + 59_000);
  assert.deepEqual(result, { allowed: false, retryAfter: 1 });
});

// An idle object is evicted after 10 seconds: its next request runs on a new
// instance, with nothing but the storage. A second copy of the module has none
// of the first one's memory.
test("the count survives losing memory", async () => {
  const storage = fakeStorage();
  await send(storage, 30, START);
  const freshModule = "./rate-limit-counter.ts?evicted";
  const fresh: typeof import("./rate-limit-counter.ts") = await import(
    freshModule
  );
  assert.deepEqual(
    await fresh.countRequest({ storage, now: START + 15_000, limit: 30 }),
    { allowed: false, retryAfter: 45 },
  );
});
