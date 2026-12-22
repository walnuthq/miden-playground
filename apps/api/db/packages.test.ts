import assert from "node:assert/strict";
import { test } from "node:test";
import { errorStatusAndMessage, HttpError } from "../lib/errors.ts";
import { UpstreamError } from "../lib/upstream.ts";
import { inRequest, openBindings } from "../test/bindings.ts";
import {
  claimPackage,
  deletePackage,
  getDependenciesDeep,
  getPackage,
  getPackageForest,
  getPackages,
  insertPackage,
  insertPackageCopies,
  packageMasp,
  saveCompiledPackage,
  saveFailedBuild,
} from "./packages.ts";

const bindings = openBindings();

const run = <T>(work: () => Promise<T>) => inRequest(bindings(), work);

test("a package reads back as it was inserted, every column", async () => {
  const before = Date.now();
  const exports = [
    {
      Procedure: {
        path: "::counter::get_count",
        digest: "0xd1",
        signature: { abi: 0, params: [], results: ["felt"] },
        readOnly: true,
      },
    },
  ];
  const id = await run(() =>
    insertPackage({
      name: "counter",
      type: "note",
      status: "compiled",
      readOnly: true,
      files: { "counter/counter.masm": 'push."é" # "quoted"\n' },
      commitment: "0xc0",
      exports,
      dependencies: ["basic-wallet"],
      metadata: { slotNames: ["counter::count"] },
      ownerKeyHash: "hash",
    }),
  );
  const stored = await run(() => getPackage(id));
  assert.ok(stored);
  const { createdAt, updatedAt, ...columns } = stored;
  assert.deepEqual(columns, {
    id,
    name: "counter",
    type: "note",
    status: "compiled",
    readOnly: true,
    files: { "counter/counter.masm": 'push."é" # "quoted"\n' },
    commitment: "0xc0",
    exports,
    dependencies: ["basic-wallet"],
    metadata: { slotNames: ["counter::count"] },
    ownerKeyHash: "hash",
  });
  for (const time of [createdAt, updatedAt]) {
    assert.ok(time.getTime() >= before && time.getTime() <= Date.now());
  }
});

test("an insert without the other columns gets their defaults", async () => {
  const id = await run(() => insertPackage({ name: "draft" }));
  const stored = await run(() => getPackage(id));
  assert.ok(stored);
  const { createdAt: _, updatedAt: __, ...columns } = stored;
  assert.deepEqual(columns, {
    id,
    name: "draft",
    type: "account-component",
    status: "draft",
    readOnly: false,
    files: {},
    commitment:
      "0x0000000000000000000000000000000000000000000000000000000000000000",
    exports: [],
    dependencies: [],
    metadata: null,
    ownerKeyHash: null,
  });
});

for (const column of ["type", "status"] as const) {
  test(`the database refuses an unknown ${column}`, async () => {
    await assert.rejects(
      run(() => insertPackage({ name: "bad", [column]: "tx-script" })),
    );
  });
}

test("a package without an owner is claimed once", async () => {
  const id = await run(() => insertPackage({ name: "old" }));
  const claims = await Promise.all(
    ["first", "second"].map((hash) => run(() => claimPackage(id, hash))),
  );
  assert.deepEqual(claims.toSorted(), [false, true]);
  const stored = await run(() => getPackage(id));
  assert.equal(stored?.ownerKeyHash, claims[0] ? "first" : "second");
});

const uuid = (index: number) =>
  `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

// A root that depends on 120 packages, the first of which has one of its own.
const insertWideTree = async () => {
  const dependencies = Array.from({ length: 120 }, (_, index) =>
    uuid(index + 1),
  );
  await run(async () => {
    await insertPackage({ id: uuid(0), name: "root", dependencies });
    await insertPackage({ id: uuid(999), name: "deep" });
    for (const id of dependencies) {
      await insertPackage({
        id,
        name: id,
        dependencies: id === uuid(1) ? [uuid(999)] : [],
      });
    }
  });
  return dependencies;
};

test("a tree is read whole past D1's parameters", async () => {
  const dependencies = await insertWideTree();
  const { packages, missing } = await run(() =>
    getPackageForest([uuid(0), uuid(500)], 1000),
  );
  assert.deepEqual(missing, [uuid(500)]);
  assert.equal(packages[0]?.name, "root");
  assert.deepEqual(
    packages.map(({ id }) => id).toSorted(),
    [uuid(0), ...dependencies, uuid(999)].toSorted(),
  );
});

test("a build's dependencies are read whole past D1's parameters", async () => {
  const dependencies = await insertWideTree();
  const found = await run(() =>
    getDependenciesDeep(["basic-wallet", ...dependencies]),
  );
  assert.deepEqual(
    found.map(({ id }) => id).toSorted(),
    ["basic-wallet", ...dependencies, uuid(999)].toSorted(),
  );
});

// A source of that many bytes in UTF-8, and half as many characters.
const sourceFor = (bytes: number) => "é".repeat(Math.floor(bytes / 2));

const isTooLarge = (error: unknown) =>
  error instanceof HttpError && error.status === 413;

test("a row may hold 1,900,000 bytes, and is refused past them", async () => {
  // "large" takes 5 bytes, and `{"a":""}` 8.
  const source = "x".repeat(1_899_987);
  const id = await run(() =>
    insertPackage({ name: "large", files: { a: source } }),
  );
  assert.equal((await run(() => getPackage(id)))?.files.a, source);
  await assert.rejects(
    run(() => insertPackage({ name: "large", files: { a: `${source}x` } })),
    isTooLarge,
  );
  // The limit is in bytes, not in characters.
  await assert.rejects(
    run(() =>
      insertPackage({ name: "large", files: { a: sourceFor(1_900_000) } }),
    ),
    isTooLarge,
  );
});

const compiled = (id: string, masp: string, commitment = "0xc0") => ({
  id,
  files: { "a/a.masm": masp },
  masp,
  commitment,
  exports: [],
  dependencies: [],
  metadata: null,
});

test("a compiled package is stored with its artifact", async () => {
  const id = await run(() => insertPackage({ name: "counter" }));
  await run(() => saveCompiledPackage(compiled(id, "bWFzcA==")));
  const stored = await run(() => getPackage(id));
  assert.equal(stored?.status, "compiled");
  assert.equal(stored.commitment, "0xc0");
  assert.equal(await run(() => packageMasp(stored)), "bWFzcA==");
});

test("a package too large to store keeps its last build", async () => {
  const id = await run(() => insertPackage({ name: "counter" }));
  await run(() => saveCompiledPackage(compiled(id, "b2xk")));
  await assert.rejects(
    run(() =>
      saveCompiledPackage({
        ...compiled(id, "bmV3", "0xc1"),
        files: { a: sourceFor(1_900_000) },
      }),
    ),
    isTooLarge,
  );
  const stored = await run(() => getPackage(id));
  assert.equal(stored?.commitment, "0xc0");
  assert.equal(
    await run(() => packageMasp({ id, status: "compiled" })),
    "b2xk",
  );
});

// The bindings, with one of the bucket's methods failing.
const failingBucket = (method: "put" | "delete") => {
  const { DB, MASPS } = bindings();
  return {
    DB,
    MASPS: {
      put: (...args: Parameters<R2Bucket["put"]>) => MASPS.put(...args),
      get: (key: string) => MASPS.get(key),
      delete: (key: string) => MASPS.delete(key),
      [method]: async () => {
        throw new Error("R2 is down");
      },
    } as unknown as R2Bucket,
  };
};

test("a build whose artifact can't be stored changes nothing", async (t) => {
  t.mock.method(console, "error", () => {});
  const id = await run(() => insertPackage({ name: "counter" }));
  await assert.rejects(
    inRequest(failingBucket("put"), () =>
      saveCompiledPackage(compiled(id, "bmV3")),
    ),
    UpstreamError,
  );
  assert.equal((await run(() => getPackage(id)))?.status, "draft");
});

test("a build whose row can't be updated keeps the row of the last one", async () => {
  const id = await run(() => insertPackage({ name: "counter" }));
  await run(() => saveCompiledPackage(compiled(id, "b2xk")));
  const { MASPS } = bindings();
  const failing = {
    MASPS,
    DB: {
      prepare: () => {
        throw new Error("D1 is down");
      },
    } as unknown as D1Database,
  };
  await assert.rejects(
    inRequest(failing, () => saveCompiledPackage(compiled(id, "bmV3", "0xc1"))),
  );
  // Accepted: the new artifact under the old commitment, until a compile.
  const stored = await run(() => getPackage(id));
  assert.equal(stored?.commitment, "0xc0");
  assert.equal(
    await run(() => packageMasp({ id, status: "compiled" })),
    "bmV3",
  );
});

test("a failed build is recorded even if the last artifact stays", async (t) => {
  t.mock.method(console, "error", () => {});
  const id = await run(() => insertPackage({ name: "counter" }));
  await run(() => saveCompiledPackage(compiled(id, "b2xk")));
  await inRequest(failingBucket("delete"), () =>
    saveFailedBuild({ id, files: {}, dependencies: [], metadata: null }),
  );
  const stored = await run(() => getPackage(id));
  assert.equal(stored?.status, "error");
  assert.equal(await run(() => packageMasp(stored)), "");
});

test("a failed build leaves neither the artifact nor its commitment", async () => {
  const id = await run(() => insertPackage({ name: "counter" }));
  await run(() => saveCompiledPackage(compiled(id, "b2xk")));
  await run(() =>
    saveFailedBuild({
      id,
      files: { "a/a.masm": "broken" },
      dependencies: [],
      metadata: null,
    }),
  );
  const stored = await run(() => getPackage(id));
  assert.equal(stored?.status, "error");
  assert.deepEqual(stored.files, { "a/a.masm": "broken" });
  assert.match(stored.commitment, /^0x0{64}$/);
  assert.equal(await run(() => packageMasp(stored)), "");
  assert.equal((await bindings().MASPS.list()).objects.length, 0);
});

test("a deleted package takes its artifact, or leaves it behind", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const [first, second] = [uuid(1), uuid(2)];
  for (const id of [first, second]) {
    await run(() => insertPackage({ id, name: "counter" }));
    await run(() => saveCompiledPackage(compiled(id, "bWFzcA==")));
  }
  await run(() => deletePackage(first));
  assert.equal(log.mock.callCount(), 0);
  await inRequest(failingBucket("delete"), () => deletePackage(second));
  assert.equal(log.mock.callCount(), 1);
  assert.equal(await run(() => getPackage(second)), undefined);
  assert.deepEqual(
    (await bindings().MASPS.list()).objects.map(({ key }) => key),
    [`${second}.masp`],
  );
});

// Two stored packages, one compiled, and the copies a fork makes of them.
const copies = async () => {
  await run(async () => {
    await insertPackage({ id: uuid(1), name: "compiled" });
    await insertPackage({ id: uuid(2), name: "draft" });
    await saveCompiledPackage(compiled(uuid(1), "bWFzcA=="));
  });
  return [
    {
      from: uuid(1),
      row: { id: uuid(11), name: "compiled", status: "compiled" as const },
    },
    { from: uuid(2), row: { id: uuid(12), name: "draft" } },
  ];
};

const objectKeys = async () =>
  (await bindings().MASPS.list()).objects.map(({ key }) => key);

test("copies are stored with their artifacts", async () => {
  const masps = await run(async () => insertPackageCopies(await copies()));
  assert.deepEqual(
    [...masps],
    [
      [uuid(11), "bWFzcA=="],
      [uuid(12), ""],
    ],
  );
  assert.equal((await run(() => getPackages([uuid(11), uuid(12)]))).length, 2);
  assert.deepEqual(await objectKeys(), [`${uuid(1)}.masp`, `${uuid(11)}.masp`]);
});

test("a compiled package whose artifact is gone isn't copied", async () => {
  const both = await copies();
  // As when it's deleted while it's forked.
  await run(() => deletePackage(uuid(1)));
  await assert.rejects(
    run(() => insertPackageCopies(both)),
    UpstreamError,
  );
  assert.deepEqual(await run(() => getPackages([uuid(11), uuid(12)])), []);
});

test("copies are stored all or none: a row that fails", async () => {
  const [first, second] = await copies();
  assert.ok(first && second);
  await assert.rejects(
    // The second copy takes an id that exists.
    run(() =>
      insertPackageCopies([
        first,
        { ...second, row: { ...second.row, id: uuid(2) } },
      ]),
    ),
  );
  assert.equal(await run(() => getPackage(uuid(11))), undefined);
  assert.deepEqual(await objectKeys(), [`${uuid(1)}.masp`]);
});

test("copies are stored all or none: an artifact that fails", async (t) => {
  t.mock.method(console, "error", () => {});
  const both = await copies();
  await assert.rejects(
    inRequest(failingBucket("put"), () => insertPackageCopies(both)),
    UpstreamError,
  );
  assert.deepEqual(await run(() => getPackages([uuid(11), uuid(12)])), []);
  assert.deepEqual(await objectKeys(), [`${uuid(1)}.masp`]);
});

test("a failed query or batch answers a client nothing about it", async () => {
  const secret = "SECRET-SOURCE";
  const row = { id: uuid(1), name: "a", files: { a: secret } };
  await run(() => insertPackage(row));
  const failures: (() => Promise<unknown>)[] = [
    () => insertPackage(row),
    () => insertPackageCopies([{ from: uuid(5), row }]),
  ];
  for (const work of failures) {
    const error = await run(work).then(
      () => assert.fail("the insert succeeded"),
      (error: unknown) => error,
    );
    assert.deepEqual(errorStatusAndMessage(error), {
      status: 500,
      message: "Error: Internal server error.",
    });
  }
});
