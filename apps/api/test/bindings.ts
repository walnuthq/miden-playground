import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, beforeEach } from "node:test";
import { Hono } from "hono";
import { contextStorage } from "hono/context-storage";
import { getPlatformProxy } from "wrangler";
import { dbMiddleware } from "@/db/middleware";
import type { AppEnv } from "@/lib/app";

type Bindings = Pick<AppEnv["Bindings"], "DB" | "MASPS">;

const MIGRATIONS_DIR = join(import.meta.dirname, "../drizzle");

// The migrations as Wrangler applies them: each folder's migration.sql, in the
// order of the folders' names, a statement at a time.
const migrationStatements = () =>
  readdirSync(MIGRATIONS_DIR)
    .toSorted()
    .flatMap((folder) =>
      readFileSync(join(MIGRATIONS_DIR, folder, "migration.sql"), "utf8").split(
        "--> statement-breakpoint",
      ),
    )
    .map((statement) => statement.trim())
    .filter((statement) => statement !== "");

// Wrangler's local D1 and R2 for the tests of a file: in memory, migrated
// once, emptied before each test, with no network.
export const openBindings = () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Bindings>>> | undefined;
  const bindings = () => {
    if (!proxy) {
      throw new Error("The bindings are opened by a hook: use them in a test.");
    }
    return proxy.env;
  };
  before(async () => {
    proxy = await getPlatformProxy<Bindings>({
      configPath: join(import.meta.dirname, "wrangler.jsonc"),
      envFiles: [],
      persist: false,
      remoteBindings: false,
    });
    for (const statement of migrationStatements()) {
      await proxy.env.DB.prepare(statement).run();
    }
  });
  beforeEach(async () => {
    const { DB, MASPS } = bindings();
    await DB.prepare("delete from packages").run();
    const { objects } = await MASPS.list();
    await Promise.all(objects.map(({ key }) => MASPS.delete(key)));
  });
  after(() => proxy?.dispose());
  return bindings;
};

// Runs `run` as a request's handler does, with the request's bindings.
export const inRequest = async <T>(
  bindings: Bindings,
  run: () => Promise<T>,
): Promise<T> => {
  const { promise, resolve } = Promise.withResolvers<T>();
  await new Hono<AppEnv>()
    .use(contextStorage())
    .use(dbMiddleware)
    .get("/", (c) => {
      resolve(run());
      return promise.then(
        () => c.body(null, 204),
        () => c.body(null, 500),
      );
    })
    .request("/", {}, bindings);
  return promise;
};
