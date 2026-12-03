import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ASSETS_NOT_CONSERVED_CODE,
  targetErrorHint,
  targetErrorText,
  VAULT_SHORT_CODE,
} from "@/lib/simulation/error-hints";

const assertionFailed = (errorCode: string) => ({
  message: `assertion failed with error code: ${errorCode}`,
  code: "TRANSACTION_EXECUTION_FAILED",
  assertion: { errorCode },
});

describe("targetErrorHint", () => {
  test("explains the kernel's asset check by its code", () => {
    assert.match(
      targetErrorHint(assertionFailed(ASSETS_NOT_CONSERVED_CODE)) ?? "",
      /must add up to the same total/,
    );
  });

  test("explains the vault's check by its code", () => {
    assert.match(
      targetErrorHint(assertionFailed(VAULT_SHORT_CODE)) ?? "",
      /vault holds less of the asset/,
    );
  });

  test("keys on the structured code, not the message", () => {
    assert.equal(
      targetErrorHint({
        message: `assertion failed with error code: ${VAULT_SHORT_CODE}`,
      }),
      undefined,
    );
    assert.match(
      targetErrorHint({
        message: "failed",
        assertion: { errorCode: VAULT_SHORT_CODE },
      }) ?? "",
      /vault holds less/,
    );
  });

  test("explains the auth request event by the message", () => {
    assert.match(
      targetErrorHint({
        message:
          "event handler for miden::protocol::auth::request failed: no key",
      }) ?? "",
      /key isn't in the Playground/,
    );
  });

  test("nothing for another assertion", () => {
    assert.equal(targetErrorHint(assertionFailed("12")), undefined);
  });
});

describe("targetErrorText", () => {
  test("appends the hint on a line of its own", () => {
    const error = assertionFailed(VAULT_SHORT_CODE);
    const [first, second] = targetErrorText(error).split("\n");
    assert.equal(first, error.message);
    assert.match(second ?? "", /vault holds less/);
  });

  test("the message alone without a hint", () => {
    assert.equal(targetErrorText({ message: "failed" }), "failed");
  });
});
