// Copies the API's packages from the Postgres it ran on to D1, and their
// compiled packages to R2, once, for the move (spec/api-on-d1.md), or checks
// that both sides hold the same. Removed with the Postgres instance.
//
// - Postgres is read in one READ ONLY transaction, so the copy is of one
//   moment. Its connection string comes from `POSTGRES_URL`, never printed.
// - Each artifact is stored before its row is inserted: an interrupted copy
//   leaves objects without rows, never the reverse. D1 takes bound values, one
//   row a statement.
// - The target must have the table (`pnpm db:migrate`), no row and no object:
//   anything else is refused, so a second run can't double anything.
// - Ids are kept. Times are cut to the millisecond, which is what D1 keeps.
// - `--check` writes nothing: it compares a hash of every row, JSON keys
//   sorted, and of every artifact's bytes, and exits 1 on any difference.
//
// From the repository's root, with Wrangler's login:
//
//   read -rs POSTGRES_URL && export POSTGRES_URL
//   pnpm --filter miden-playground-api copy-from-postgres --database-id <id> --bucket <name>
//   pnpm --filter miden-playground-api copy-from-postgres --database-id <id> --bucket <name> --check
//
// `--local` in place of both names is the database and the bucket of
// `wrangler dev`. A copy that fails partway leaves the target with some rows or
// objects, which the next run refuses: empty both first.

import { createHash } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { parseArgs } from "node:util";
import pg from "pg";
import { maspKey, putMasp } from "../lib/masp-store.ts";
import { openTarget, type Target } from "./cloudflare-target.ts";

type Value = string | number | null;

type Column = { name: string; kind?: "json" | "array" | "time" | "boolean" };

// The table's columns, as both databases name them.
const COLUMNS = [
  { name: "id" },
  { name: "name" },
  { name: "type" },
  { name: "status" },
  { name: "read_only", kind: "boolean" },
  { name: "files", kind: "json" },
  { name: "commitment" },
  { name: "exports", kind: "array" },
  { name: "dependencies", kind: "array" },
  { name: "metadata", kind: "json" },
  { name: "owner_key_hash" },
  { name: "created_at", kind: "time" },
  { name: "updated_at", kind: "time" },
] as const satisfies Column[];

type Row = Record<(typeof COLUMNS)[number]["name"], Value> & { id: string };

// A package of Postgres: the row D1 gets, and its artifact in base64.
export type SourceRow = Row & { masp: string };

// How Postgres is asked for a column, so that it answers what D1 stores. A
// time has no time zone and the Worker always read it as UTC, as
// `extract(epoch …)` does; it's cut to the millisecond before the arithmetic,
// which is then exact on any Postgres.
const selected = ({ name, kind }: Column) => {
  switch (kind) {
    case "time":
      return `round((extract(epoch from date_trunc('milliseconds', "${name}")) * 1000)::numeric)::bigint::text as "${name}"`;
    case "boolean":
      return `"${name}"::int::text as "${name}"`;
    case "array":
      return `to_jsonb("${name}")::text as "${name}"`;
    default:
      return `"${name}"::text as "${name}"`;
  }
};

const NUMBER_KINDS = new Set<Column["kind"]>(["time", "boolean"]);

const readPostgres = async (connectionString: string) => {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(
      "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    const { rows } = await client.query<Record<string, string | null>>(
      `select ${COLUMNS.map(selected).join(", ")}, masp from packages order by packages.id`,
    );
    await client.query("ROLLBACK");
    return rows.map((row) => {
      const values = COLUMNS.map(({ name, ...column }) => {
        const value = row[name] ?? null;
        const isNumber = "kind" in column && NUMBER_KINDS.has(column.kind);
        return [name, isNumber && value !== null ? Number(value) : value];
      });
      return {
        ...(Object.fromEntries(values) as Row),
        masp: row.masp ?? "",
      };
    });
  } finally {
    await client.end();
  }
};

// R2 requests at a time. More of them share the same upload speed, and on a
// slow connection each then lasts long enough to be dropped.
const CONCURRENCY = 2;
const ATTEMPTS = 5;

// An R2 request, sent again when it fails: each can be repeated safely.
const retried = async <T>(request: () => Promise<T>): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      if (attempt === ATTEMPTS) {
        throw error;
      }
      console.log(`An R2 request failed, trying again (${attempt}).`);
      await setTimeout(attempt * 500);
    }
  }
};

const inParallel = async <T>(items: T[], work: (item: T) => Promise<void>) => {
  const queue = items.values();
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (const item of queue) {
        await work(item);
      }
    }),
  );
};

const objectKeys = async (bucket: R2Bucket) => {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ cursor });
    keys.push(...page.objects.map(({ key }) => key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
};

// What a batch sends at most: D1 runs it in one transaction, and a request has
// a size of its own to stay under.
const MAX_BATCH_BYTES = 1_000_000;
const MAX_BATCH_ROWS = 50;
// D1 holds 2,000,000 bytes in a row; the API refuses a package over this.
const MAX_ROW_BYTES = 1_900_000;

const bytesOf = (row: SourceRow) =>
  COLUMNS.reduce((bytes, { name }) => {
    const value = row[name];
    return bytes + (typeof value === "string" ? Buffer.byteLength(value) : 8);
  }, 0);

const batchesOf = (rows: SourceRow[]) => {
  const batches: SourceRow[][] = [];
  let batch: SourceRow[] = [];
  let bytes = 0;
  for (const row of rows) {
    const size = bytesOf(row);
    if (batch.length >= MAX_BATCH_ROWS || bytes + size > MAX_BATCH_BYTES) {
      batches.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(row);
    bytes += size;
  }
  return [...batches, batch].filter(({ length }) => length > 0);
};

/** Copies the rows. False, with nothing written, when the target can't take them. */
export const copy = async (
  d1: D1Database,
  bucket: R2Bucket,
  source: SourceRow[],
) => {
  const existing = await d1.prepare("select id from packages limit 1").first();
  const { objects } = await bucket.list({ limit: 1 });
  if (existing || objects.length > 0) {
    console.error(
      `The target isn't empty: the ${existing ? "database has rows" : "bucket has objects"}. Nothing was copied.`,
    );
    return false;
  }
  const large = source.find((row) => bytesOf(row) > MAX_ROW_BYTES);
  if (large) {
    console.error(
      `${large.id} is ${bytesOf(large)} bytes, over what a D1 row may hold. Nothing was copied.`,
    );
    return false;
  }
  const insert = d1.prepare(
    `insert into packages (${COLUMNS.map(({ name }) => `"${name}"`).join(", ")}) values (${COLUMNS.map(() => "?").join(", ")})`,
  );
  let copied = 0;
  let artifacts = 0;
  for (const batch of batchesOf(source)) {
    await inParallel(batch, async ({ id, masp }) => {
      if (masp !== "") {
        await retried(() => putMasp(bucket, id, masp));
        artifacts++;
        if (artifacts % 10 === 0) {
          console.log(`${artifacts} artifacts`);
        }
      }
    });
    await d1.batch(
      batch.map((row) => insert.bind(...COLUMNS.map(({ name }) => row[name]))),
    );
    copied += batch.length;
    console.log(
      `${copied} of ${source.length} rows copied, ${artifacts} artifacts`,
    );
  }
  return true;
};

// Rows of D1 a request answers.
const PAGE_ROWS = 20;

const readD1 = async (d1: D1Database) => {
  const rows: Row[] = [];
  const page = d1.prepare(
    `select ${COLUMNS.map(({ name }) => `"${name}"`).join(", ")} from packages where id > ? order by id limit ${PAGE_ROWS}`,
  );
  for (;;) {
    const { results } = await page.bind(rows.at(-1)?.id ?? "").all<Row>();
    rows.push(...results);
    if (results.length < PAGE_ROWS) {
      return rows;
    }
  }
};

// A value with every object's keys in order, so that two JSON texts of the
// same value compare equal however each database wrote them.
const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sorted);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, inner]) => [key, sorted(inner)]),
    );
  }
  return value;
};

const hash = (data: string | Uint8Array) =>
  createHash("sha256").update(data).digest("hex");

const hashOfRow = (row: Row) =>
  hash(
    JSON.stringify(
      COLUMNS.map(({ name, ...column }) => {
        const value = row[name];
        const isJson =
          "kind" in column &&
          (column.kind === "json" || column.kind === "array");
        return isJson && typeof value === "string"
          ? sorted(JSON.parse(value))
          : value;
      }),
    ),
  );

// The differences between two lists of hashes, by id or key.
const compare = (
  expected: Map<string, string>,
  actual: Map<string, string>,
) => [
  ...[...expected].flatMap(([key, value]) =>
    actual.has(key)
      ? actual.get(key) === value
        ? []
        : [`${key}: differs`]
      : [`${key}: missing`],
  ),
  ...[...actual.keys()]
    .filter((key) => !expected.has(key))
    .map((key) => `${key}: not in Postgres`),
];

/** Compares both sides, prints every difference, and says if there is none. */
export const check = async (
  d1: D1Database,
  bucket: R2Bucket,
  source: SourceRow[],
) => {
  const rows = await readD1(d1);
  const keys = await objectKeys(bucket);
  const artifacts = new Map<string, string>();
  await inParallel(keys, async (key) => {
    await retried(async () => {
      const object = await bucket.get(key);
      if (object) {
        artifacts.set(key, hash(new Uint8Array(await object.arrayBuffer())));
      }
    });
  });
  const withMasp = source.filter(({ masp }) => masp !== "");
  const differences = [
    ...compare(
      new Map(source.map((row) => [row.id, hashOfRow(row)])),
      new Map(rows.map((row) => [row.id, hashOfRow(row)])),
    ),
    ...compare(
      new Map(
        withMasp.map(({ id, masp }) => [
          maspKey(id),
          hash(Buffer.from(masp, "base64")),
        ]),
      ),
      artifacts,
    ),
  ];
  console.log(
    `Postgres: ${source.length} rows, ${withMasp.length} artifacts. Cloudflare: ${rows.length} rows, ${artifacts.size} artifacts.`,
  );
  for (const difference of differences) {
    console.error(`  ${difference}`);
  }
  if (differences.length > 0) {
    console.error(`${differences.length} differences.`);
    return false;
  }
  console.log("No difference.");
  return true;
};

const USAGE =
  "copy-from-postgres (--database-id <id> --bucket <name> | --local) [--check], with POSTGRES_URL set";

const targetFrom = ({
  local,
  "database-id": databaseId,
  bucket: bucketName,
}: {
  local: boolean;
  "database-id"?: string;
  bucket?: string;
}): Target | undefined => {
  if (local) {
    return databaseId || bucketName ? undefined : { local: true };
  }
  return databaseId && bucketName ? { databaseId, bucketName } : undefined;
};

const main = async () => {
  const { values } = parseArgs({
    options: {
      "database-id": { type: "string" },
      bucket: { type: "string" },
      local: { type: "boolean", default: false },
      check: { type: "boolean", default: false },
    },
  });
  const target = targetFrom(values);
  const postgresUrl = process.env.POSTGRES_URL;
  if (!target || !postgresUrl) {
    console.error(USAGE);
    return false;
  }
  const started = Date.now();
  const source = await readPostgres(postgresUrl);
  const { d1, bucket, close } = await openTarget(target);
  try {
    return await (values.check ? check : copy)(d1, bucket, source);
  } finally {
    await close();
    console.log(`${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
};

if (import.meta.main) {
  process.exitCode = (await main()) ? 0 : 1;
}
