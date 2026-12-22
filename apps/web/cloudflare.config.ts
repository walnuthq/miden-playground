import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "miden-playground-web",
    entrypoint: "worker/index.ts",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    // Vercel proxies playground.miden.xyz to a workers.dev URL, which carries the
    // Worker's name (the rewrite of saimeunt/miden-playground-redirect): never
    // rename or delete the Worker it names before changing it.
    workersDev: true,
    previewUrls: true,
    // Deploys attach the custom domains listed here.
    domains: ["miden-playground.walnut.dev"],
    // The Vite build. Unknown paths get index.html, for the client-side router.
    // Only the analytics route and the client WASM (precompressed) run the
    // Worker, everything else is served straight from the assets.
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/ingest", "/assets/*.wasm"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Analytics events from the app (POST /ingest in worker/index.ts).
      // Cloudflare creates the dataset on the first write.
      ANALYTICS: bindings.analyticsEngineDataset({
        name: "miden_playground_events",
      }),
      // The only site whose events /ingest accepts, which keeps other hostnames
      // and preview URLs out of the data. Emptied in .dev.vars for `pnpm dev`.
      ANALYTICS_HOSTNAME: bindings.text("playground.miden.xyz"),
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
      traces: { enabled: false, persist: true, headSamplingRate: 1 },
    },
  },
});
