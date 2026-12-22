import assert from "node:assert/strict";
import { test } from "node:test";
import { serveAsset } from "./serve-asset.ts";

const site = "https://playground.test";

// The assets binding with `notFoundHandling: "none"`: "/" is index.html.
const assets = {
  fetch: async (request: Request) => {
    // The binding reads the body, which can't be read or sent twice.
    await request.text();
    const { pathname } = new URL(request.url);
    if (pathname === "/") {
      if (request.method !== "GET") {
        return new Response(null, { status: 405 });
      }
      return new Response("index.html");
    }
    if (pathname === "/index.html") {
      return new Response(null, { status: 307, headers: { location: "/" } });
    }
    // `_headers` applies to a missing file too.
    return new Response(null, {
      status: 404,
      headers: { "cache-control": "public,max-age=31536000,immutable" },
    });
  },
};

const get = (pathname: string) =>
  serveAsset(new Request(`${site}${pathname}`), assets);

test("a page's URL gets index.html, for the client-side router", async () => {
  for (const pathname of ["/scripts", "/accounts/mtst1abc", "/v1.2/x?y=a.b"]) {
    const response = await get(pathname);
    assert.equal(response.status, 200, pathname);
    assert.equal(await response.text(), "index.html", pathname);
  }
});

test("a missing file is a 404, not index.html", async () => {
  for (const pathname of [
    "/assets/index-gone.js",
    "/assets/gone",
    "/sitemap.xml",
  ]) {
    assert.equal((await get(pathname)).status, 404, pathname);
  }
});

test("the assets' own redirects are kept", async () => {
  assert.equal((await get("/index.html")).status, 307);
});

test("a missing file's 404 isn't cached", async () => {
  const response = await get("/assets/index-gone.js");
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("a form posted to a page's URL is refused", async () => {
  const request = new Request(`${site}/scripts`, {
    method: "POST",
    body: "a=b",
  });
  assert.equal((await serveAsset(request, assets)).status, 405);
});
