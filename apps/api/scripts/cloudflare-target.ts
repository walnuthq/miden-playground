import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { experimental_readRawConfig, getPlatformProxy } from "wrangler";

// The D1 database and the R2 bucket copy-from-postgres.ts writes to. Wrangler
// serves the bindings to Node: the real ones with the login of whoever runs
// the script (`wrangler login`), or the ones `wrangler dev` uses.
export type Target =
  | { databaseId: string; bucketName: string }
  | { local: true };

// The local bindings of wrangler.jsonc, which name where Wrangler keeps them.
const localTarget = () => {
  const { rawConfig } = experimental_readRawConfig({
    config: resolve(import.meta.dirname, "../wrangler.jsonc"),
  });
  const databaseId = rawConfig.d1_databases?.find(
    ({ binding }) => binding === "DB",
  )?.database_id;
  const bucketName = rawConfig.r2_buckets?.find(
    ({ binding }) => binding === "MASPS",
  )?.bucket_name;
  if (!databaseId || !bucketName) {
    throw new Error("wrangler.jsonc has no DB or no MASPS binding.");
  }
  return { databaseId, bucketName };
};

export const openTarget = async (target: Target) => {
  const local = "local" in target;
  const { databaseId, bucketName } = local ? localTarget() : target;
  // A configuration of the script's own, with these two bindings alone.
  const dir = mkdtempSync(join(tmpdir(), "playground-copy-"));
  const configPath = join(dir, "wrangler.json");
  writeFileSync(
    configPath,
    JSON.stringify({
      name: "miden-playground-copy",
      compatibility_date: "2026-10-01",
      d1_databases: [
        {
          binding: "DB",
          database_name: "target",
          database_id: databaseId,
          remote: !local,
        },
      ],
      r2_buckets: [
        { binding: "MASPS", bucket_name: bucketName, remote: !local },
      ],
    }),
  );
  const removeConfig = () => rmSync(dir, { recursive: true, force: true });
  const proxy = await getPlatformProxy<{ DB: D1Database; MASPS: R2Bucket }>({
    configPath,
    envFiles: [],
    remoteBindings: !local,
    persist: local
      ? { path: resolve(import.meta.dirname, "../.wrangler/state/v3") }
      : false,
  }).catch((error: unknown) => {
    removeConfig();
    throw error;
  });
  return {
    d1: proxy.env.DB,
    bucket: proxy.env.MASPS,
    close: async () => {
      await proxy.dispose();
      removeConfig();
    },
  };
};
