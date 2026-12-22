import { toDataPoint } from "../lib/analytics-events";

// Serves the SPA from static assets (cloudflare.config.ts `assets`), the client
// WASM precompressed, and records analytics events in Analytics Engine. Only
// the paths in `assets.runWorkerFirst` reach this Worker.

// Serves the client WASM's brotli level 11 file, which the build writes next to
// it (precompressWasm in vite.config.ts), instead of Cloudflare's on-the-fly
// compression: 4.0 MB instead of 5.8 MB. The SDK compiles it with
// instantiateStreaming, which needs the WASM content type.
const serveWasm = async (request: Request, env: Env, url: URL) => {
  // Behind Cloudflare, the header may no longer be what the client sent.
  const acceptEncoding =
    (request.cf?.clientAcceptEncoding as string | undefined) ??
    request.headers.get("accept-encoding") ??
    "";
  if (/\bbr\b/.test(acceptEncoding)) {
    const headers = new Headers(request.headers);
    // The file's bytes as they are, whole.
    headers.set("accept-encoding", "identity");
    headers.delete("range");
    const precompressed = await env.ASSETS.fetch(
      new Request(new URL(`${url.pathname}.br`, url), {
        method: request.method,
        headers,
      }),
    );
    // A missing file gets index.html and a 200 (`notFoundHandling`).
    const found =
      precompressed.status === 304 ||
      (precompressed.ok &&
        !precompressed.headers.get("content-type")?.startsWith("text/html"));
    if (found) {
      const responseHeaders = new Headers(precompressed.headers);
      responseHeaders.set("content-type", "application/wasm");
      responseHeaders.set("content-encoding", "br");
      return new Response(precompressed.body, {
        status: precompressed.status,
        headers: responseHeaders,
        // Already compressed: the runtime must send the bytes as they are.
        encodeBody: "manual",
      });
    }
  }
  return env.ASSETS.fetch(request);
};

const MAX_INGEST_BYTES = 1024;

const isFromSite = (request: Request, hostname: string) => {
  // Not the request's URL: behind the Vercel proxy, that's workers.dev.
  const origin = request.headers.get("origin");
  return (
    origin !== null &&
    URL.canParse(origin) &&
    new URL(origin).hostname === hostname
  );
};

// Records an event from the app (lib/analytics.ts). Analytics Engine gets only
// what toDataPoint lets through: no IP, user agent or cookie.
const ingest = async (request: Request, env: Env) => {
  // Disabled when the hostname is unset (`pnpm dev`, .dev.vars).
  if (!env.ANALYTICS_HOSTNAME) {
    return new Response("Not found", { status: 404 });
  }
  if (request.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { allow: "POST" },
    });
  }
  if (!isFromSite(request, env.ANALYTICS_HOSTNAME)) {
    return new Response("Forbidden", { status: 403 });
  }
  if (Number(request.headers.get("content-length")) > MAX_INGEST_BYTES) {
    return new Response("Too large", { status: 413 });
  }
  const body = await request.text();
  if (body.length > MAX_INGEST_BYTES) {
    return new Response("Too large", { status: 413 });
  }
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const dataPoint = toDataPoint(event);
  if (!dataPoint) {
    return new Response("Bad request", { status: 400 });
  }
  env.ANALYTICS.writeDataPoint(dataPoint);
  return new Response(null, { status: 204 });
};

export default {
  fetch: async (request, env) => {
    const url = new URL(request.url);
    if (url.pathname === "/ingest") {
      return ingest(request, env);
    }
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      /^\/assets\/[^/]+\.wasm$/.test(url.pathname)
    ) {
      return serveWasm(request, env, url);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
