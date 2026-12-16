import assert from "node:assert/strict";
import { test } from "node:test";
import { UpstreamError, upstreamErrorResponse } from "./upstream.ts";

test("a rate-limited upstream keeps its 429, message and Retry-After", async () => {
  const response = upstreamErrorResponse(
    new UpstreamError("too many verifications, retry later", 429, "60"),
  );
  assert.equal(response?.status, 429);
  assert.equal(response?.headers.get("Retry-After"), "60");
  assert.equal(await response?.text(), "too many verifications, retry later");
});
