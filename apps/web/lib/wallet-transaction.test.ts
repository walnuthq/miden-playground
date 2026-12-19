import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { walletFailure } from "./wallet-transaction.ts";

describe("walletFailure", () => {
  test("says the transaction wasn't sent only when Bread says so", () => {
    for (const message of [
      "Could not verify that this transaction is still within its network window, so nothing was sent and no funds moved. Please try again.",
      "The guardian or the Miden network could not be reached, so this transaction was not sent. Your funds are safe; try again in a moment.",
    ]) {
      assert.deepEqual(walletFailure(new Error(message)), {
        title: "Bread Wallet didn't send the transaction.",
        description: message,
      });
    }
  });

  test("doesn't call a transaction failed when it may have landed", () => {
    for (const message of [
      "Transaction timed out",
      "Transaction 0x1 was submitted, but the network has not confirmed it yet",
      "Transaction 0x1 was accepted by the network, but its result is not available",
    ]) {
      assert.deepEqual(walletFailure(new Error(message)), {
        title: "Bread Wallet couldn't confirm the transaction.",
        description: message,
      });
    }
  });

  test("says nothing once the site is disconnected from Bread", () => {
    assert.equal(walletFailure(new Error("NOT_GRANTED")), undefined);
  });
});
