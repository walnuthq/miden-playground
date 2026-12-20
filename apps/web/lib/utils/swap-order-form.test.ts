import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  counterpartLabel,
  FILL_BALANCE_ERROR,
  matchSummary,
  previewFailure,
  swapOrderFailure,
  swapToken,
  validateFill,
  validateSwapOrder,
} from "./swap-order-form.ts";
import type { SwapOrder } from "./swap-order.ts";

const ALICE = "0x1a2b3c4d5e6f70811a2b3c4d5e6f70";
const MDN = "0xa1a2b3c4d5e6f70a1a2b3c4d5e6f70";
const GLD = "0xb1a2b3c4d5e6f70b1a2b3c4d5e6f70";

const mdn = { faucetId: MDN, symbol: "MDN", decimals: 6 };
const gld = { faucetId: GLD, symbol: "GLD", decimals: 6 };
const tka = { faucetId: MDN, symbol: "TKA", decimals: 0 };
const tkb = { faucetId: GLD, symbol: "TKB", decimals: 0 };

// The worked example of spec/dex-tutorial.md: 100 for 25, in 6-decimal
// tokens (base units).
const order = (offered: bigint, requested: bigint): SwapOrder => ({
  creatorId: ALICE,
  offeredFaucetId: MDN,
  offeredAmount: offered,
  requestedFaucetId: GLD,
  requestedAmount: requested,
  orderId: "12345678901234567890",
  depth: 0,
  paybackType: "public",
});

describe("validateSwapOrder", () => {
  const place = (
    fields: Partial<Parameters<typeof validateSwapOrder>[0]> = {},
  ) =>
    validateSwapOrder({
      offered: mdn,
      offeredAmount: "100",
      balance: "1000000000",
      requested: gld,
      requestedAmount: "25",
      ...fields,
    });

  test("turns both amounts into base units with their own decimals", () => {
    assert.deepEqual(place(), {
      ok: true,
      offeredAmount: 100_000_000n,
      requestedAmount: 25_000_000n,
    });
  });

  test("takes fractional amounts", () => {
    assert.deepEqual(
      place({ offeredAmount: "10.5", requestedAmount: "0.000001" }),
      { ok: true, offeredAmount: 10_500_000n, requestedAmount: 1n },
    );
  });

  test("refuses the same faucet on both sides", () => {
    assert.deepEqual(place({ requested: mdn }), {
      ok: false,
      error: "The offered and requested assets must be different.",
    });
  });

  test("refuses an amount of 0 on either side", () => {
    assert.deepEqual(place({ offeredAmount: "0" }), {
      ok: false,
      error: "The offered amount must be above 0.",
    });
    assert.deepEqual(place({ requestedAmount: "0.0" }), {
      ok: false,
      error: "The requested amount must be above 0.",
    });
  });

  test("refuses more than the account holds", () => {
    assert.deepEqual(place({ offeredAmount: "1000.000001" }), {
      ok: false,
      error: "The account holds only 1,000 MDN.",
    });
  });

  test("refuses more decimals than the token has", () => {
    assert.deepEqual(place({ requested: tkb, requestedAmount: "2.5" }), {
      ok: false,
      error: "The requested amount: Amount must be a whole number",
    });
  });

  test("waits for both sides before saying anything", () => {
    assert.deepEqual(place({ requested: undefined }), { ok: false });
    assert.deepEqual(place({ offeredAmount: "" }), { ok: false });
  });
});

describe("validateFill", () => {
  const fill = (
    amount: string,
    fields: Partial<Parameters<typeof validateFill>[0]> = {},
  ) =>
    validateFill({
      order: order(100_000_000n, 25_000_000n),
      offered: mdn,
      requested: gld,
      amount,
      balance: "1000000000",
      ...fields,
    });

  test("a part fill pays in proportion and leaves a remainder open", () => {
    assert.deepEqual(fill("10"), {
      ok: true,
      fill: 10_000_000n,
      payout: 40_000_000n,
      summary:
        "You pay 10 GLD and receive 40 MDN; 60 MDN for 15 GLD stays open.",
    });
  });

  test("a fractional fill with 6 decimals", () => {
    assert.deepEqual(fill("10.5"), {
      ok: true,
      fill: 10_500_000n,
      payout: 42_000_000n,
      summary:
        "You pay 10.5 GLD and receive 42 MDN; 58 MDN for 14.5 GLD stays open.",
    });
  });

  test("the payout is floored in base units, for the creator", () => {
    // 7 against 100 for 30: 23.3333333… MDN, floored at the 6th decimal.
    const result = fill("7", { order: order(100_000_000n, 30_000_000n) });
    assert.deepEqual(result, {
      ok: true,
      fill: 7_000_000n,
      payout: 23_333_333n,
      summary:
        "You pay 7 GLD and receive 23.333333 MDN; 76.666667 MDN for 23 GLD stays open.",
    });
    // Whole tokens: the spike's 7 of 30 on 100 pays 23 and leaves 77 for 23.
    const whole = fill("7", {
      order: order(100n, 30n),
      offered: tka,
      requested: tkb,
      balance: "1000",
    });
    assert.ok(whole.ok);
    assert.equal(
      whole.summary,
      "You pay 7 TKB and receive 23 TKA; 77 TKA for 23 TKB stays open.",
    );
  });

  test("a full fill closes the order", () => {
    assert.deepEqual(fill("25"), {
      ok: true,
      fill: 25_000_000n,
      payout: 100_000_000n,
      summary: "You pay 25 GLD and receive 100 MDN; the order is filled.",
    });
  });

  test("refuses more than the order asks for", () => {
    assert.deepEqual(fill("25.000001"), {
      ok: false,
      error: "This order asks for 25 GLD at most.",
    });
  });

  test("refuses more than the account holds", () => {
    assert.deepEqual(fill("10", { balance: "9999999" }), {
      ok: false,
      error: "The account holds only 9.999999 GLD.",
    });
  });

  test("refuses 0 and a fill that pays nothing", () => {
    assert.deepEqual(fill("0"), {
      ok: false,
      error: "The amount must be above 0.",
    });
    // 1 base unit of GLD against 1 MDN for 25 GLD pays floor(1/25) = 0.
    assert.deepEqual(
      fill("0.000001", { order: order(1_000_000n, 25_000_000n) }),
      {
        ok: false,
        error: "This fill is too small to receive anything.",
      },
    );
  });

  test("refuses text that isn't an amount", () => {
    assert.deepEqual(fill("1.2.3"), {
      ok: false,
      error: "Amount has too many decimal points",
    });
  });

  test("says nothing while the field is empty", () => {
    assert.deepEqual(fill(""), { ok: false });
  });
});

describe("matchSummary", () => {
  const BOB = "0x2a2b3c4d5e6f70812a2b3c4d5e6f70";
  const unit = 1_000_000n;
  const alice = order(100n * unit, 25n * unit);
  const bobOrder = (offered: bigint, requested: bigint): SwapOrder => ({
    ...alice,
    creatorId: BOB,
    offeredFaucetId: GLD,
    offeredAmount: offered,
    requestedFaucetId: MDN,
    requestedAmount: requested,
  });
  const summary = (counterpart: SwapOrder, fillA: bigint, fillB: bigint) =>
    matchSummary({
      order: alice,
      counterpart,
      fills: { fillA, fillB },
      offered: mdn,
      requested: gld,
      creatorName: (id) => (id === ALICE ? "Wallet A" : "Wallet B"),
    });

  test("equal orders: each creator receives what they asked for", () => {
    assert.deepEqual(
      summary(bobOrder(25n * unit, 100n * unit), 25n * unit, 100n * unit),
      [
        "Wallet A receives 25 GLD; the order is filled.",
        "Wallet B receives 100 MDN; the order is filled.",
      ],
    );
  });

  test("a smaller order leaves the larger one open", () => {
    assert.deepEqual(
      summary(bobOrder(10n * unit, 40n * unit), 10n * unit, 40n * unit),
      [
        "Wallet A receives 10 GLD; 60 MDN for 15 GLD stays open.",
        "Wallet B receives 40 MDN; the order is filled.",
      ],
    );
  });
});

describe("counterpartLabel", () => {
  test("what the other order offers and asks, and its creator", () => {
    assert.equal(
      counterpartLabel({
        counterpart: {
          ...order(1_000_000n, 4_000_000n),
          offeredFaucetId: GLD,
          requestedFaucetId: MDN,
          offeredAmount: 25_500_000n,
          requestedAmount: 102_000_000n,
        },
        offered: gld,
        requested: mdn,
        creatorName: () => "Wallet B",
      }),
      "25.5 GLD for 102 MDN · Wallet B",
    );
  });
});

describe("swapOrderFailure", () => {
  test("names the missing asset when the vault runs short", () => {
    const error = Object.assign(new Error("transaction execution failed"), {
      code: "TRANSACTION_EXECUTION_FAILED",
      masm: { errorCode: "644413868907058392" },
    });
    assert.equal(swapOrderFailure(error), FILL_BALANCE_ERROR);
    assert.equal(
      FILL_BALANCE_ERROR,
      "The account doesn't hold enough of the requested asset.",
    );
  });

  test("says a match doesn't settle when the assets don't balance", () => {
    const error = Object.assign(new Error("transaction execution failed"), {
      code: "TRANSACTION_EXECUTION_FAILED",
      masm: { errorCode: "4544980346559459778" },
    });
    assert.equal(
      swapOrderFailure(error),
      "These orders don't settle against each other exactly.",
    );
  });

  test("keeps any other error's message", () => {
    assert.equal(
      swapOrderFailure(new Error("Fill amount must be greater than 0")),
      "Fill amount must be greater than 0",
    );
  });
});

describe("previewFailure", () => {
  const vaultShort = Object.assign(new Error("transaction execution failed"), {
    code: "TRANSACTION_EXECUTION_FAILED",
    masm: { errorCode: "644413868907058392" },
  });

  test("a swap order's submit says what its preview would", () => {
    // The dialog isn't modal: the order or the vault can change under an
    // open preview, and the submit executes the transaction again.
    for (const type of ["swap", "fill", "cancel", "match"] as const) {
      assert.equal(previewFailure(type)?.(vaultShort), FILL_BALANCE_ERROR);
    }
  });

  test("any other transaction keeps the preview form's own description", () => {
    assert.equal(previewFailure("send"), undefined);
    assert.equal(previewFailure("consume"), undefined);
  });
});

describe("swapToken", () => {
  test("a faucet's token once it's read", () => {
    assert.deepEqual(
      swapToken(GLD, { status: "ready", symbol: "GLD", decimals: 6 }),
      gld,
    );
  });

  test("nothing before a faucet is picked or while its token loads", () => {
    assert.equal(
      swapToken("", { status: "ready", symbol: "GLD", decimals: 6 }),
      undefined,
    );
    assert.equal(swapToken(GLD, { status: "loading" }), undefined);
    assert.equal(swapToken(GLD, undefined), undefined);
  });
});
