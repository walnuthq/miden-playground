import assert from "node:assert/strict";
import { test } from "node:test";
import { Hono } from "hono";
import type { AppEnv } from "./app.ts";
import {
  clientAddressHeaders,
  importRateLimit,
  rateLimit,
  rateLimitKey,
} from "./rate-limit.ts";

const keyOf = (address: string) =>
  rateLimitKey(new Headers({ "cf-connecting-ip": address }));

test("rateLimitKey is an IPv4 client's address", () => {
  assert.equal(keyOf("203.0.113.7"), "203.0.113.7");
  assert.notEqual(keyOf("203.0.113.7"), keyOf("203.0.113.8"));
});

test("rateLimitKey groups IPv6 clients by /64", () => {
  assert.equal(keyOf("2001:db8:1:2:a:b:c:d"), "2001:db8:1:2::/64");
  assert.equal(keyOf("2001:db8:1:2::1"), "2001:db8:1:2::/64");
  assert.equal(keyOf("2001:0DB8:0001:0002::1"), "2001:db8:1:2::/64");
  assert.equal(keyOf("2001:db8:1:3::1"), "2001:db8:1:3::/64");
  assert.equal(keyOf("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(keyOf("2001:db8::2:3:4:5:6"), "2001:db8:0:2::/64");
  assert.equal(keyOf("::1"), "0:0:0:0::/64");
});

test("rateLimitKey is undefined without the header", () => {
  assert.equal(rateLimitKey(new Headers()), undefined);
});

test("clientAddressHeaders passes the client address on as x-real-ip", () => {
  const headers = new Headers({ "cf-connecting-ip": "203.0.113.7" });
  assert.deepEqual(clientAddressHeaders(headers), {
    "x-real-ip": "203.0.113.7",
  });
});

test("clientAddressHeaders ignores an x-real-ip the client sent", () => {
  const headers = new Headers({ "x-real-ip": "198.51.100.1" });
  assert.deepEqual(clientAddressHeaders(headers), {});
});

test("clientAddressHeaders passes an IPv6 address on in full", () => {
  const headers = new Headers({ "cf-connecting-ip": "2001:db8:1:2:a:b:c:d" });
  assert.deepEqual(clientAddressHeaders(headers), {
    "x-real-ip": "2001:db8:1:2:a:b:c:d",
  });
});

// Sends one request through a rate-limiting middleware, with `hit` as the
// counter the RATE_LIMITER binding gives for a name.
const request = ({
  middleware = rateLimit,
  hit,
  address = "203.0.113.7",
}: {
  middleware?: typeof rateLimit;
  hit: (name: string, limit: number) => Promise<unknown>;
  address?: string;
}) =>
  new Hono<AppEnv>()
    .post("/", middleware, (c) => c.text("handled"))
    .request(
      "/",
      { method: "POST", headers: { "cf-connecting-ip": address } },
      {
        RATE_LIMITER: {
          getByName: (name: string) => ({
            hit: (limit: number) => hit(name, limit),
          }),
        },
      } as unknown as AppEnv["Bindings"],
    );

test("rateLimit answers 429 with the time left", async () => {
  const response = await request({
    hit: async () => ({ allowed: false, retryAfter: 45 }),
  });
  assert.equal(response.status, 429);
  assert.equal(
    await response.text(),
    "Error: Too many requests. Try again in a minute.",
  );
  assert.equal(response.headers.get("Retry-After"), "45");
});

test("imports are counted apart from the other requests", async () => {
  const hits: [string, number][] = [];
  const hit = async (name: string, limit: number) => {
    hits.push([name, limit]);
    return { allowed: true };
  };
  const address = "2001:db8:1:2:a:b:c:d";
  const response = await request({ hit, address });
  assert.equal(await response.text(), "handled");
  await request({ middleware: importRateLimit, hit, address });
  assert.deepEqual(hits, [
    ["requests 2001:db8:1:2::/64", 60],
    ["imports 2001:db8:1:2::/64", 5],
  ]);
});

test("rateLimit logs a failed counter and lets the request through", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const failure = new Error("Durable Object is overloaded.");
  const response = await request({ hit: () => Promise.reject(failure) });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "handled");
  assert.equal(log.mock.callCount(), 1);
  const logged: unknown[] = log.mock.calls[0]?.arguments ?? [];
  assert.ok(logged.includes(failure));
});

test("rateLimit lets a client with a malformed address through", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const response = await request({
    address: "1:2:3:4:5:6:7:8:9:10",
    hit: async () => ({ allowed: true }),
  });
  assert.equal(response.status, 200);
  assert.equal(log.mock.callCount(), 1);
});

test("rateLimit logs a counter that hangs and lets the request through", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let counterCalled = () => {};
  const called = new Promise<void>((resolve) => {
    counterCalled = resolve;
  });
  const response = request({
    hit: () => {
      counterCalled();
      return new Promise(() => {});
    },
  });
  await called;
  t.mock.timers.tick(2_000);
  assert.equal((await response).status, 200);
  assert.equal(log.mock.callCount(), 1);
});
