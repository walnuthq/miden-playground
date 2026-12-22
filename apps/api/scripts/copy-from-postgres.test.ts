import assert from "node:assert/strict";
import { test } from "node:test";
import { openBindings } from "../test/bindings.ts";
import { check, copy, type SourceRow } from "./copy-from-postgres.ts";

const bindings = openBindings();

const uuid = (index: number) =>
  `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

// A package as Postgres answers it, JSON in its own spacing and key order.
const row = (index: number, fields: Partial<SourceRow> = {}): SourceRow => ({
  id: uuid(index),
  name: "counter",
  type: "account-component",
  status: "compiled",
  read_only: 0,
  files: '{"b": "2", "a": "1"}',
  commitment: "0xc0",
  exports: '[{"Procedure": {"path": "p", "digest": "d"}}]',
  dependencies: `["${uuid(1)}"]`,
  metadata: null,
  owner_key_hash: "hash",
  created_at: 1_797_800_000_123,
  updated_at: 1_797_800_000_456,
  masp: "bWFzcA==",
  ...fields,
});

const quiet = (t: { mock: typeof import("node:test").mock }) => {
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});
};

const source = () => [
  ...Array.from({ length: 120 }, (_, index) => row(index + 1)),
  row(200, { status: "draft", masp: "" }),
];

test("a copy is found identical, and a second one is refused", async (t) => {
  quiet(t);
  const { DB, MASPS } = bindings();
  assert.equal(await copy(DB, MASPS, source()), true);
  assert.equal(await check(DB, MASPS, source()), true);
  assert.equal(await copy(DB, MASPS, source()), false);
});

test("a bucket that holds an object is refused, with nothing copied", async (t) => {
  quiet(t);
  const { DB, MASPS } = bindings();
  await MASPS.put("other", "x");
  assert.equal(await copy(DB, MASPS, source()), false);
  assert.equal(await check(DB, MASPS, []), false);
  await MASPS.delete("other");
  assert.equal(await check(DB, MASPS, []), true);
});

test("a row over D1's limit is refused, with nothing copied", async (t) => {
  quiet(t);
  const { DB, MASPS } = bindings();
  const large = row(300, { files: `{"a": "${"x".repeat(1_900_000)}"}` });
  assert.equal(await copy(DB, MASPS, [...source(), large]), false);
  assert.equal(await check(DB, MASPS, []), true);
});

const differences: [string, (d1: D1Database, bucket: R2Bucket) => unknown][] = [
  [
    "a changed value",
    (d1) => d1.prepare('update packages set files = \'{"a": "1"}\'').run(),
  ],
  [
    "a missing row",
    (d1) =>
      d1.prepare("delete from packages where id = ?").bind(uuid(200)).run(),
  ],
  ["a changed artifact", (_, bucket) => bucket.put(`${uuid(7)}.masp`, "x")],
  ["a missing artifact", (_, bucket) => bucket.delete(`${uuid(7)}.masp`)],
  [
    "an artifact Postgres doesn't have",
    (_, bucket) => bucket.put(`${uuid(200)}.masp`, "x"),
  ],
];

for (const [name, change] of differences) {
  test(`the check finds ${name}`, async (t) => {
    quiet(t);
    const { DB, MASPS } = bindings();
    await copy(DB, MASPS, source());
    await change(DB, MASPS);
    assert.equal(await check(DB, MASPS, source()), false);
  });
}

test("the check finds a row that only D1 has", async (t) => {
  quiet(t);
  const { DB, MASPS } = bindings();
  await copy(DB, MASPS, source());
  assert.equal(await check(DB, MASPS, source().slice(0, -1)), false);
});

// The bucket, dropping one request in five, as a slow connection does.
const flaky = (bucket: R2Bucket) => {
  let requests = 0;
  const drop = () => {
    if (requests++ % 5 === 0) {
      throw new Error("Network connection lost.");
    }
  };
  return {
    list: (options?: R2ListOptions) => bucket.list(options),
    put: async (key: string, value: Uint8Array) => {
      drop();
      return bucket.put(key, value);
    },
    get: async (key: string) => {
      drop();
      return bucket.get(key);
    },
  } as unknown as R2Bucket;
};

test("a dropped request is sent again, by the copy and by the check", async (t) => {
  quiet(t);
  const { DB, MASPS } = bindings();
  const some = source().slice(0, 6);
  assert.equal(await copy(DB, flaky(MASPS), some), true);
  assert.equal(await check(DB, flaky(MASPS), some), true);
});

test("a copy whose requests all fail stops, with no row", async (t) => {
  quiet(t);
  const { DB, MASPS } = bindings();
  const down = {
    list: () => MASPS.list(),
    put: () => Promise.reject(new Error("Network connection lost.")),
  } as unknown as R2Bucket;
  await assert.rejects(copy(DB, down, source().slice(0, 1)));
  assert.equal(await check(DB, MASPS, []), true);
});
