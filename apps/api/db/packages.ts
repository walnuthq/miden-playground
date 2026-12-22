import { and, eq, isNull } from "drizzle-orm";
import { getContext } from "hono/context-storage";
import { getDb } from "@/db";
import { NO_COMMITMENT, packagesTable } from "@/db/schema";
import type { AppEnv } from "@/lib/app";
import {
  type DefaultDependency,
  defaultDependenciesRecords,
} from "@/lib/default-dependencies";
import { tooLarge } from "@/lib/errors";
import { deleteMasp, putMasp, readMasp } from "@/lib/masp-store";
import type { NewPackage, Package } from "@/lib/types";
import { UpstreamError } from "@/lib/upstream";
import { isValidUUIDv4 } from "@/lib/uuid";

// A package is a row, and an object of the MASPS bucket once it's compiled
// (lib/masp-store.ts). D1 and R2 share no transaction, so the object is
// written before the row that describes it, and removed after: a failure in
// between leaves an object without its row, never a compiled row without its
// object.
const getBucket = () => getContext<AppEnv>().env.MASPS;

// D1 holds 2,000,000 bytes in a row. The margin is for what the values below
// leave out: the row's other columns, and SQLite's own overhead.
const MAX_ROW_BYTES = 1_900_000;

const encoder = new TextEncoder();

// Refuses, before anything is written, values that wouldn't fit in a row.
const assertRowFits = (values: Partial<NewPackage>) => {
  const bytes = Object.values(values).reduce<number>(
    (total, value) =>
      total +
      encoder.encode(typeof value === "string" ? value : JSON.stringify(value))
        .length,
    0,
  );
  if (bytes > MAX_ROW_BYTES) {
    throw tooLarge("Error: This script is too large to be stored.");
  }
};

// D1 takes 100 parameters in a statement.
const MAX_IDS = 50;

const inChunks = async <T>(
  ids: string[],
  read: (chunk: string[]) => Promise<T[]>,
) => {
  const rows: T[] = [];
  for (let start = 0; start < ids.length; start += MAX_IDS) {
    rows.push(...(await read(ids.slice(start, start + MAX_IDS))));
  }
  return rows;
};

export const getPackage = (id: string) =>
  getDb().query.packagesTable.findFirst({ where: { id } });

// Full rows, for a fork: in no particular order, without the missing ones.
export const getPackages = (ids: string[]) =>
  inChunks(ids, (chunk) =>
    getDb().query.packagesTable.findMany({ where: { id: { in: chunk } } }),
  );

// A package's compiled package in base64, empty without one. Only a compiled
// package has one: an object left behind by a failed delete isn't read.
export const packageMasp = async ({
  id,
  status,
}: Pick<Package, "id" | "status">) =>
  status === "compiled" ? readMasp(getBucket(), id) : "";

// A package and the packages it depends on, in turn: full rows, the package
// first. Undefined when it doesn't exist. Stops reading once there are more
// than `max`, which the caller refuses.
export const getPackageTree = async (id: string, max: number) => {
  const { packages, missing } = await getPackageForest([id], max);
  return missing.length > 0 ? undefined : packages;
};

// The same from several packages, roots first: a dependency they share is
// read once. `missing` lists the roots that don't exist.
export const getPackageForest = async (ids: string[], max: number) => {
  const roots = await getPackages([...new Set(ids)]);
  const found = new Map(roots.map((dbPackage) => [dbPackage.id, dbPackage]));
  const missing = ids.filter((id) => !found.has(id));
  let pending = roots.flatMap(({ dependencies }) => dependencies);
  while (pending.length > 0 && found.size <= max) {
    const batch = await getPackages([
      ...new Set(
        pending.filter(
          (dependency) => isValidUUIDv4(dependency) && !found.has(dependency),
        ),
      ),
    ]);
    pending = [];
    for (const dbPackage of batch) {
      found.set(dbPackage.id, dbPackage);
      pending.push(...dbPackage.dependencies);
    }
  }
  return { packages: [...found.values()], missing };
};

// Inserts copies of stored packages (`from`), each with a copy of its artifact,
// all or none. Answers the artifacts, by the copies' ids.
export const insertPackageCopies = async (
  copies: { from: string; row: NewPackage & { id: string } }[],
) => {
  const bucket = getBucket();
  for (const { row } of copies) {
    assertRowFits(row);
  }
  const masps = new Map<string, string>();
  const copyArtifact = async (from: string, id: string) => {
    const masp = await readMasp(bucket, from);
    if (masp === "") {
      // Deleted, or its next build failed, since the row was read.
      throw new UpstreamError(
        "Error: The compiled package is gone. Try again.",
        502,
      );
    }
    masps.set(id, masp);
    await putMasp(bucket, id, masp);
  };
  try {
    // All settled before a failure is handled, so that no artifact is written
    // after the ones to remove were.
    const copied = await Promise.allSettled(
      copies.map(({ from, row: { id, status } }) => {
        masps.set(id, "");
        return status === "compiled" ? copyArtifact(from, id) : undefined;
      }),
    );
    const failed = copied.find(({ status }) => status === "rejected");
    if (failed?.status === "rejected") {
      throw failed.reason;
    }
    const db = getDb();
    // One statement a row, for D1's limits, in one transaction.
    const [first, ...others] = copies.map(({ row }) =>
      db.insert(packagesTable).values(row),
    );
    if (first) {
      await db.batch([first, ...others]);
    }
  } catch (error) {
    await Promise.all(
      [...masps].map(([id, masp]) => masp !== "" && deleteMasp(bucket, id)),
    );
    throw error;
  }
  return masps;
};

// Makes the token's hash the owner of a package that has none. False when it
// got an owner meanwhile (or is gone).
export const claimPackage = async (id: string, ownerKeyHash: string) => {
  const claimed = await getDb()
    .update(packagesTable)
    .set({ ownerKeyHash })
    .where(and(eq(packagesTable.id, id), isNull(packagesTable.ownerKeyHash)))
    .returning({ id: packagesTable.id });
  return claimed.length > 0;
};

export const insertPackage = async (newPackage: NewPackage) => {
  assertRowFits(newPackage);
  const [insertedPackage] = await getDb()
    .insert(packagesTable)
    .values(newPackage)
    .returning({ id: packagesTable.id });
  if (!insertedPackage) {
    throw new Error("ERROR: insert package failed");
  }
  return insertedPackage.id;
};

type Build = Pick<Package, "id" | "files" | "dependencies" | "metadata">;

const updatePackage = async ({
  id,
  ...values
}: Pick<Package, "id"> & Partial<Package>) => {
  await getDb()
    .update(packagesTable)
    .set(values)
    .where(eq(packagesTable.id, id));
};

// Records a successful build. If the update fails once the artifact is stored,
// the row describes the artifact before it, until the next compile.
export const saveCompiledPackage = async ({
  masp,
  ...build
}: Build & Pick<Package, "commitment" | "exports"> & { masp: string }) => {
  assertRowFits(build);
  await putMasp(getBucket(), build.id, masp);
  await updatePackage({ ...build, status: "compiled" });
};

// Records a build that made no package: nothing is left of the last one's.
export const saveFailedBuild = async (build: Build) => {
  assertRowFits(build);
  await updatePackage({
    ...build,
    status: "error",
    commitment: NO_COMMITMENT,
    exports: [],
  });
  await deleteMasp(getBucket(), build.id);
};

export const deletePackage = async (id: string) => {
  await getDb().delete(packagesTable).where(eq(packagesTable.id, id));
  await deleteMasp(getBucket(), id);
};

export const getDependencies = async (dependencies: string[]) => {
  const defaultDependencies = dependencies
    .filter(
      (dependency) =>
        !isValidUUIDv4(dependency) &&
        Object.hasOwn(defaultDependenciesRecords, dependency),
    )
    .map((dependency) => ({
      ...defaultDependenciesRecords[dependency as DefaultDependency],
      // Default dependencies have none.
      dependencies: [] as string[],
    }));
  const dbDependencies = await inChunks(
    dependencies.filter((dependency) => isValidUUIDv4(dependency)),
    (chunk) =>
      getDb().query.packagesTable.findMany({
        columns: {
          id: true,
          name: true,
          type: true,
          commitment: true,
          files: true,
          dependencies: true,
        },
        where: { id: { in: chunk } },
      }),
  );
  return [...defaultDependencies, ...dbDependencies];
};

// The dependencies of a build: the given ones and, in turn, the ones they
// depend on. A package's miden-project.toml lists only its direct ones.
export const getDependenciesDeep = async (dependencies: string[]) => {
  const found = new Map<
    string,
    Awaited<ReturnType<typeof getDependencies>>[number]
  >();
  let pending = dependencies;
  while (pending.length > 0) {
    const batch = await getDependencies(pending);
    pending = [];
    for (const dependency of batch) {
      if (found.has(dependency.id)) {
        continue;
      }
      found.set(dependency.id, dependency);
      pending.push(...dependency.dependencies.filter((id) => !found.has(id)));
    }
  }
  return [...found.values()];
};
