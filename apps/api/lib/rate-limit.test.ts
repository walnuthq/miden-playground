import assert from "node:assert/strict";
import { test } from "node:test";
import { rateLimitKey, clientAddressHeaders } from "./rate-limit.ts";

test("rateLimitKey is the client address Cloudflare reports", () => {
  const headers = new Headers({ "cf-connecting-ip": "203.0.113.7" });
  assert.equal(rateLimitKey(headers), "203.0.113.7");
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
