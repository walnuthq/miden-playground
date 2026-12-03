import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  cleanExecutionError,
  executionError,
} from "@/lib/utils/execution-error";

// A failed assertion as the SDK 0.19.0 client reports it.
const KERNEL_MESSAGE = [
  "failed to execute transaction: transaction execution failed: failed to execute transaction kernel program:",
  'Diagnostic { message: "assertion failed with error code: 12", labels: "[LabeledSpan { label: None }]" }',
  "NOTE: If you're looking for the fancy error reports, install miette with the `fancy` feature, or write your own and hook it up with miette::set_hook().",
  "",
].join("\n");
const CLEANED = [
  "failed to execute transaction: transaction execution failed: failed to execute transaction kernel program:",
  "assertion failed with error code: 12",
].join("\n");

const sdkError = (fields: Record<string, unknown>) =>
  Object.assign(new Error(KERNEL_MESSAGE), fields);

describe("cleanExecutionError", () => {
  test("keeps the diagnostic's message", () => {
    assert.equal(cleanExecutionError(KERNEL_MESSAGE), CLEANED);
  });
});

describe("executionError", () => {
  test("reads the code and the assertion of an error with masm", () => {
    assert.deepEqual(
      executionError(
        sdkError({
          code: "TRANSACTION_EXECUTION_FAILED",
          masm: { errorCode: "12" },
        }),
      ),
      {
        message: CLEANED,
        code: "TRANSACTION_EXECUTION_FAILED",
        assertion: { errorCode: "12" },
      },
    );
  });

  test("keeps the assertion's text when the VM gives it", () => {
    assert.deepEqual(
      executionError(
        sdkError({ masm: { errorCode: "12", assertionMessage: "too soon" } }),
      ).assertion,
      { errorCode: "12", message: "too soon" },
    );
  });

  test("an error without masm has the message only", () => {
    assert.deepEqual(executionError(new Error(KERNEL_MESSAGE)), {
      message: CLEANED,
    });
  });

  test("ignores fields of the wrong type", () => {
    assert.deepEqual(
      executionError(sdkError({ code: 3, masm: { errorCode: 12 } })),
      { message: CLEANED },
    );
  });

  test("a string is its message", () => {
    assert.deepEqual(executionError(KERNEL_MESSAGE), { message: CLEANED });
  });

  test("looks into a wrapper's cause", () => {
    const wrapper = new Error("Simulation failed", {
      cause: sdkError({
        code: "TRANSACTION_EXECUTION_FAILED",
        masm: { errorCode: "12" },
      }),
    });
    assert.deepEqual(executionError(wrapper), {
      message: "Simulation failed",
      code: "TRANSACTION_EXECUTION_FAILED",
      assertion: { errorCode: "12" },
    });
  });

  test("anything else is its string", () => {
    assert.deepEqual(executionError(undefined), { message: "undefined" });
  });
});
