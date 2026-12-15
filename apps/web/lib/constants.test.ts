import assert from "node:assert/strict";
import { test } from "node:test";
import { Endpoint } from "@miden-sdk/miden-sdk";
import { MAINNET_RPC_URL } from "./constants.ts";

// The stateless RPC calls reach mainnet through the SDK's own endpoint
// (`Endpoint.mainnet()`, lib/web-client.ts), the multisig client through this
// URL (`rpcUrls`, lib/miden-client.ts): one node, or an account read by one
// is unknown to the other.
test("the app's mainnet RPC URL is the SDK's mainnet endpoint", () => {
  assert.equal(new URL(Endpoint.mainnet().toString()).origin, MAINNET_RPC_URL);
});
