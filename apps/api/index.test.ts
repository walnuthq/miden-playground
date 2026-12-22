import assert from "node:assert/strict";
import { test } from "node:test";
import app from "./index.ts";
import type { AppEnv } from "./lib/app.ts";

const ORIGIN = "https://miden-playground.walnut.dev";

const PARAMS: Record<string, string> = {
  id: "3f2b8c1e-5d47-4a9b-8e21-7c6d5e4f3a2b",
  exampleId: "none",
  network: "mtst",
  name: "unknown",
};

// The routes that write to the database. The next test fails when the app has
// a route that is neither here nor in OTHER_ROUTES.
const WRITING_ROUTES = [
  "POST /scripts",
  "POST /scripts/import",
  "POST /scripts/fork",
  "POST /scripts/examples/:exampleId",
  "POST /scripts/:id/fork",
  "PATCH /scripts/:id",
  "DELETE /scripts/:id",
];

const OTHER_ROUTES = [
  "GET /",
  "POST /wake",
  "GET /scripts/dependencies/:name",
  "GET /scripts/:id",
  "GET /scripts/:id/export",
  "POST /verified-account-components/:network",
  "POST /verified-notes/:network",
];

// Bindings that note when a request reaches the rate limit or the database: a
// paused write must be refused before both. Neither works, so a request that
// needs one ends in an error, but never a 503.
const env = (writesPaused?: string) => {
  const reached: string[] = [];
  const bindings = {
    ...(writesPaused !== undefined && { WRITES_PAUSED: writesPaused }),
    get DB() {
      reached.push("database");
      return {
        prepare: () => {
          throw new Error("no database");
        },
      };
    },
    RATE_LIMITER: {
      getByName: () => ({
        hit: async () => {
          reached.push("rate limit");
          return { allowed: false, retryAfter: 7 };
        },
      }),
    },
  } as unknown as AppEnv["Bindings"];
  return { bindings, reached };
};

const send = (route: string, writesPaused?: string, body?: BodyInit) => {
  const [method = "", path = ""] = route.split(" ");
  const { bindings, reached } = env(writesPaused);
  const request = new Request(
    `http://api.test${path.replace(/:(\w+)/g, (_, name: string) => PARAMS[name] ?? "")}`,
    {
      method,
      headers: { Origin: ORIGIN, "cf-connecting-ip": "203.0.113.7" },
      ...(body !== undefined && { body, duplex: "half" }),
    },
  );
  const context = {
    waitUntil: () => {},
    passThroughOnException: () => {},
    props: {},
  };
  return {
    reached,
    request,
    response: Promise.resolve(app.fetch(request, bindings, context)),
  };
};

test("every route is known to write, or not to", () => {
  const routes = app.routes
    .filter(({ method }) => method !== "ALL")
    .map(({ method, path }) => `${method} ${path}`);
  assert.deepEqual(
    [...new Set(routes)].toSorted(),
    [...WRITING_ROUTES, ...OTHER_ROUTES].toSorted(),
  );
});

for (const route of WRITING_ROUTES) {
  test(`paused, ${route} answers 503 and touches nothing`, async () => {
    const { response, reached } = send(route, "1");
    const { status, headers } = await response;
    assert.equal(status, 503);
    assert.equal(headers.get("Retry-After"), "60");
    assert.equal(
      await (await response).text(),
      "Error: Scripts can't be changed for a few minutes. Try again later.",
    );
    // The web app can read the refusal.
    assert.equal(headers.get("Access-Control-Allow-Origin"), ORIGIN);
    assert.deepEqual(reached, []);
  });
}

test("paused, a write is refused before its body is read", async () => {
  // Without a Content-Length, as a chunked request arrives.
  const { response, request } = send(
    "POST /scripts",
    "1",
    new Blob(["{"]).stream(),
  );
  assert.equal((await response).status, 503);
  assert.equal(request.bodyUsed, false);
});

for (const value of ["0", "false"]) {
  test(`"${value}" pauses too`, async () => {
    const { response } = send("DELETE /scripts/:id", value);
    assert.equal((await response).status, 503);
  });
}

test("paused, the other routes go on", async (t) => {
  // There is no database: the reads fail, each with a log.
  t.mock.method(console, "error", () => {});
  for (const route of OTHER_ROUTES) {
    const { response } = send(route, "1");
    assert.notEqual((await response).status, 503, route);
  }
});

for (const [state, value] of [
  ["unset", undefined],
  ["empty", ""],
] as const) {
  test(`with WRITES_PAUSED ${state}, writes go on`, async (t) => {
    t.mock.method(console, "error", () => {});
    for (const route of WRITING_ROUTES) {
      const { response, reached } = send(route, value);
      assert.notEqual((await response).status, 503, route);
      assert.ok(reached.length > 0, `${route} reached nothing`);
    }
  });
}

// A build tried before a merge calls this API from the web Worker's `qa` preview
// alias.
test("the web Worker's qa preview may call the API", async () => {
  const origin = "https://qa-miden-playground-web.walnuthq.workers.dev";
  const response = await app.request("/", { headers: { Origin: origin } });
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
});

// The Worker that miden-playground-web replaced is deleted, and its name is free.
test("the deleted web Worker's qa preview may not call the API", async () => {
  const response = await app.request("/", {
    headers: { Origin: "https://qa-miden-playground.walnuthq.workers.dev" },
  });
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});
