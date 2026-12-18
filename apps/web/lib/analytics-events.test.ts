import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { toDataPoint } from "./analytics-events.ts";

describe("toDataPoint", () => {
  test("keeps the columns in their positions", () => {
    assert.deepEqual(
      toDataPoint({
        name: "complete_tutorial_step",
        route: "/scripts/:id",
        tutorial_id: "create-and-fund-wallet",
        network_id: "mtst",
        wallet_connected: true,
        tutorial_step: 3,
        visit: true,
        automated: false,
        example_id: "counter-contract",
        script_type: "account-component",
        outcome: "ok",
        target: "component",
        script_count: 4,
        account_count: 2,
      }),
      {
        indexes: ["complete_tutorial_step"],
        blobs: [
          "complete_tutorial_step",
          "/scripts/:id",
          "create-and-fund-wallet",
          "mtst",
          "true",
          "false",
          "counter-contract",
          "account-component",
          "ok",
          "component",
        ],
        doubles: [3, 1, 4, 2],
      },
    );
  });

  test("fills the fields an event doesn't have", () => {
    assert.deepEqual(toDataPoint({ name: "page_view" }), {
      indexes: ["page_view"],
      blobs: ["page_view", "", "", "", "", "", "", "", "", ""],
      doubles: [0, 0, 0, 0],
    });
  });

  test("accepts the root and catch-all routes and an empty tutorial", () => {
    for (const route of ["/", "/*", "/accounts/:identifier"]) {
      assert.notEqual(toDataPoint({ name: "page_view", route }), null);
    }
    assert.notEqual(
      toDataPoint({ name: "complete_tutorial", tutorial_id: "" }),
      null,
    );
  });

  test("accepts the product events and their fields", () => {
    for (const name of [
      "new_sandbox",
      "launch_example",
      "create_script",
      "import_scripts",
      "compile_script",
      "simulate",
      "deploy_account",
      "open_project_link",
      "share_project",
      "upgrade_account",
      "change_signing_key",
      "place_swap_order",
      "fill_swap_order",
      "cancel_swap_order",
    ]) {
      assert.notEqual(toDataPoint({ name }), null);
    }
    assert.notEqual(
      toDataPoint({
        name: "change_signing_key",
        network_id: "mmck",
        outcome: "ok",
      }),
      null,
    );
    assert.notEqual(
      toDataPoint({
        name: "create_script",
        example_id: "",
        script_type: "transaction-script",
        outcome: "failed",
      }),
      null,
    );
    assert.notEqual(
      toDataPoint({
        name: "open_project_link",
        network_id: "mtst",
        script_count: 3,
        account_count: 1,
        outcome: "ok",
      }),
      null,
    );
    assert.equal(
      toDataPoint({ name: "share_project", script_count: "3" }),
      null,
    );
    for (const target of ["component", "simulated", "sandbox"]) {
      assert.notEqual(
        toDataPoint({ name: "simulate", outcome: "error", target }),
        null,
      );
    }
  });

  test("rejects anything that isn't one of our events", () => {
    for (const body of [
      null,
      "page_view",
      [],
      {},
      { name: "unknown" },
      { name: "toString" },
    ]) {
      assert.equal(toDataPoint(body), null);
    }
  });

  test("rejects unknown fields and wrong types", () => {
    for (const fields of [
      { email: "someone@example.com" },
      { toString: "x" },
      { route: "/accounts/<script>" },
      { route: "/a".repeat(51) },
      { tutorial_id: 1 },
      { wallet_connected: "true" },
      { tutorial_step: "1" },
      { tutorial_step: Number.NaN },
      { tutorial_step: Number.POSITIVE_INFINITY },
      { visit: 1 },
      { route: null },
      { outcome: "maybe" },
      { target: "x" },
      { script_type: "tx-script" },
      { example_id: "Counter Contract" },
      { count: 1 },
    ]) {
      assert.equal(toDataPoint({ name: "page_view", ...fields }), null);
    }
  });
});
