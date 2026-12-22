import { bindings, defineConfig, exports } from "cf/config";

// Production's settings, and the local ones, which are what every command uses
// without `--mode production`: `cf dev` can't reach production's database. The
// local name only matters if someone deploys without the mode: that makes a
// separate Worker instead of overwriting production with local values. But
// `cf deploy --prebuilt` ships the last build in the mode it was made with, and
// `pnpm build` makes production's.
const PRODUCTION = {
  name: "miden-playground-api",
  // Deploys attach the custom domains listed here.
  domains: ["miden-playground-api.walnut.dev"],
  webUrl: "https://playground.miden.xyz",
  apiCompileUrl:
    "https://miden-source-code-verification-api-compile.walnut.dev",
  apiRegistryUrl:
    "https://miden-source-code-verification-api-registry.walnut.dev",
  // package.json's `db:migrate` names this id too.
  database: {
    name: "miden-playground-api",
    id: "16a4bf44-2c71-4293-b18d-d67e06b1e64a",
  },
  bucket: "miden-playground-masp",
};

const LOCAL: typeof PRODUCTION = {
  name: "miden-playground-api-dev",
  domains: [],
  // Override these three in .env.local (see .env.example).
  webUrl: "http://localhost:3000",
  apiCompileUrl: "http://localhost:8080",
  apiRegistryUrl: "http://localhost:8081",
  // No real database's, but `cf` wants a UUID. package.json's `db:migrate:local`
  // names this id too.
  database: {
    name: "miden-playground-api-local",
    id: "00000000-0000-4000-8000-000000000000",
  },
  bucket: "miden-playground-masp-local",
};

export default defineConfig(({ mode }) => {
  const settings = mode === "production" ? PRODUCTION : LOCAL;
  return {
    worker: {
      name: settings.name,
      entrypoint: "index.ts",
      compatibilityDate: "2026-10-01",
      // nodejs_compat fills `process.env` from vars and secrets (read by
      // lib/constants.ts) and provides `Buffer` (lib/masp-store.ts).
      // enable_request_signal aborts `request.signal` when the client
      // disconnects, which cancels the upstream compile/verify calls it is
      // passed to.
      compatibilityFlags: ["nodejs_compat", "enable_request_signal"],
      domains: settings.domains,
      workersDev: false,
      previewUrls: false,
      env: {
        WEB_URL: bindings.text(settings.webUrl),
        API_COMPILE_URL: bindings.text(settings.apiCompileUrl),
        API_REGISTRY_URL: bindings.text(settings.apiRegistryUrl),
        // WRITES_PAUSED is deliberately not here: it's a secret, so that
        // pausing and resuming need no deploy of the code, and a deploy keeps
        // it (README, "Pausing writes"). `bindings.secret()` would require it.

        // The scripts (db/schema.ts). The deploy workflow applies the pending
        // migrations before each deploy (`pnpm db:migrate`), `pnpm dev` to the
        // local database. Read replication stays off: the API reads back what
        // it just wrote.
        DB: bindings.d1(settings.database),
        // The compiled packages, one object each (lib/masp-store.ts).
        MASPS: bindings.r2({ name: settings.bucket }),
        // Counts each client's requests to the routes that compile, verify or
        // create rows, one object per client and budget (lib/rate-limit.ts).
        RATE_LIMITER: bindings.durableObject({
          worker: settings.name,
          exportName: "RateLimiter",
        }),
      },
      // The Durable Object classes of index.ts that exist now, not a history.
      // One-way: Cloudflare refuses a later deploy that goes back to Wrangler's
      // `migrations`. `state: "deleted"` would erase a class's storage for good.
      exports: {
        RateLimiter: exports.durableObject({ storage: "sqlite" }),
      },
      observability: {
        enabled: false,
        headSamplingRate: 1,
        logs: {
          enabled: true,
          headSamplingRate: 1,
          persist: true,
          invocationLogs: true,
        },
      },
    },
  };
});
