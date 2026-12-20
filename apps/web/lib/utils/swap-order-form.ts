// The swap order forms' checks (spec/dex-tutorial.md, PR B): placing an order
// and filling one are refused here, before the preview, since the SDK's
// errors for them are either a builder's message or a bare assertion code.

import type { TransactionType } from "../types/transaction.ts";
import { formatToken, parseAmount } from "./asset.ts";
import { executionError } from "./execution-error.ts";
import {
  fillPayout,
  type MatchFills,
  remainderOf,
  type SwapOrder,
} from "./swap-order.ts";

// A side of an order: its faucet and token.
export type SwapToken = { faucetId: string; symbol: string; decimals: number };

// A faucet's token as the checks take it, once the app knows it (the shape of
// `FaucetToken`, hooks/use-faucet-tokens.ts).
export const swapToken = (
  faucetId: string,
  token: { status: string; symbol?: string; decimals?: number } | undefined,
): SwapToken | undefined =>
  faucetId &&
  token?.status === "ready" &&
  token.symbol !== undefined &&
  token.decimals !== undefined
    ? { faucetId, symbol: token.symbol, decimals: token.decimals }
    : undefined;

// The assertion a vault raises when it doesn't hold the asset to remove:
// a fill whose account runs short of the requested asset. The code is the
// first felt of the Blake3 hash of the kernel's assertion message (see
// lib/utils/execution-error.ts), read from the spike's failed fill on SDK
// 0.19.2 (spec/dex-tutorial.md, "Errors"): recheck it on a protocol bump.
const VAULT_SHORT_ERROR_CODE = "644413868907058392";

export const FILL_BALANCE_ERROR =
  "The account doesn't hold enough of the requested asset.";

// `{ ok: false }` without an error while a field is still empty.
type Invalid = { ok: false; error?: string };

// Base units, or the parser's message.
const readAmount = (text: string, { decimals }: SwapToken) => {
  try {
    return { amount: parseAmount(text, decimals) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
};

export const validateSwapOrder = ({
  offered,
  offeredAmount,
  balance,
  requested,
  requestedAmount,
}: {
  offered?: SwapToken;
  offeredAmount: string;
  // The account's balance of the offered asset, in base units.
  balance: string;
  requested?: SwapToken;
  requestedAmount: string;
}): { ok: true; offeredAmount: bigint; requestedAmount: bigint } | Invalid => {
  if (!offered || !requested) {
    return { ok: false };
  }
  if (offered.faucetId === requested.faucetId) {
    return {
      ok: false,
      error: "The offered and requested assets must be different.",
    };
  }
  if (offeredAmount.trim() === "" || requestedAmount.trim() === "") {
    return { ok: false };
  }
  const offeredRead = readAmount(offeredAmount, offered);
  if ("error" in offeredRead) {
    return { ok: false, error: `The offered amount: ${offeredRead.error}` };
  }
  const requestedRead = readAmount(requestedAmount, requested);
  if ("error" in requestedRead) {
    return { ok: false, error: `The requested amount: ${requestedRead.error}` };
  }
  if (offeredRead.amount === 0n) {
    return { ok: false, error: "The offered amount must be above 0." };
  }
  if (requestedRead.amount === 0n) {
    return { ok: false, error: "The requested amount must be above 0." };
  }
  if (offeredRead.amount > BigInt(balance)) {
    return {
      ok: false,
      error: `The account holds only ${formatToken(BigInt(balance), offered)}.`,
    };
  }
  return {
    ok: true,
    offeredAmount: offeredRead.amount,
    requestedAmount: requestedRead.amount,
  };
};

// What a fill of `fill` leaves of an order offering `offered` for
// `requested`, as the summaries end.
const whatStaysOpen = (
  sides: { offered: bigint; requested: bigint; fill: bigint },
  offered: SwapToken,
  requested: SwapToken,
) => {
  const remainder = remainderOf(sides);
  return remainder
    ? `${formatToken(remainder.offered, offered)} for ${formatToken(remainder.requested, requested)} stays open`
    : "the order is filled";
};

export const validateFill = ({
  order,
  offered,
  requested,
  amount,
  balance,
}: {
  order: SwapOrder;
  offered: SwapToken;
  requested: SwapToken;
  amount: string;
  // The filling account's balance of the requested asset, in base units.
  balance: string;
}): { ok: true; fill: bigint; payout: bigint; summary: string } | Invalid => {
  if (amount.trim() === "") {
    return { ok: false };
  }
  const read = readAmount(amount, requested);
  if ("error" in read) {
    return { ok: false, error: read.error };
  }
  const fill = read.amount;
  if (fill === 0n) {
    return { ok: false, error: "The amount must be above 0." };
  }
  if (fill > order.requestedAmount) {
    return {
      ok: false,
      error: `This order asks for ${formatToken(order.requestedAmount, requested)} at most.`,
    };
  }
  if (fill > BigInt(balance)) {
    return {
      ok: false,
      error: `The account holds only ${formatToken(BigInt(balance), requested)}.`,
    };
  }
  const sides = {
    offered: order.offeredAmount,
    requested: order.requestedAmount,
    fill,
  };
  const payout = fillPayout(sides);
  if (payout === 0n) {
    return { ok: false, error: "This fill is too small to receive anything." };
  }
  const rest = whatStaysOpen(sides, offered, requested);
  return {
    ok: true,
    fill,
    payout,
    summary: `You pay ${formatToken(fill, requested)} and receive ${formatToken(payout, offered)}; ${rest}.`,
  };
};

// What a match gives each creator, one line per order: what its creator
// receives (the payback of its fill) and what stays open of it. `order` offers
// `offered` and asks for `requested`; `counterpart` the other way round.
// `fills` are `matchFills(order, counterpart)`.
export const matchSummary = ({
  order,
  counterpart,
  fills,
  offered,
  requested,
  creatorName,
}: {
  order: SwapOrder;
  counterpart: SwapOrder;
  fills: MatchFills;
  offered: SwapToken;
  requested: SwapToken;
  creatorName: (accountId: string) => string;
}) => {
  const line = (
    side: SwapOrder,
    fill: bigint,
    sideOffered: SwapToken,
    sideRequested: SwapToken,
  ) => {
    const rest = whatStaysOpen(
      { offered: side.offeredAmount, requested: side.requestedAmount, fill },
      sideOffered,
      sideRequested,
    );
    return `${creatorName(side.creatorId)} receives ${formatToken(fill, sideRequested)}; ${rest}.`;
  };
  return [
    line(order, fills.fillA, offered, requested),
    line(counterpart, fills.fillB, requested, offered),
  ];
};

// How the Match orders dialog names the other order: what it offers and asks,
// and its creator ("25 GLD for 100 MDN · Wallet B"). `counterpart` offers
// `offered` and asks for `requested`.
export const counterpartLabel = ({
  counterpart,
  offered,
  requested,
  creatorName,
}: {
  counterpart: SwapOrder;
  offered: SwapToken;
  requested: SwapToken;
  creatorName: (accountId: string) => string;
}) =>
  `${formatToken(counterpart.offeredAmount, offered)} for ${formatToken(counterpart.requestedAmount, requested)} · ${creatorName(counterpart.creatorId)}`;

// The kernel's assertion that a transaction keeps every asset it touches
// ("total number of assets in the account and all involved notes must stay
// the same"): a match whose fills leave assets with no owner, or executed by
// one of the two creators. Read from the spike's failed matches on SDK 0.19.2
// (spec/dex-tutorial.md, "Errors"): recheck it on a protocol bump.
const ASSETS_UNBALANCED_ERROR_CODE = "4544980346559459778";

export const MATCH_SETTLE_ERROR =
  "These orders don't settle against each other exactly.";

// What a failed order transaction says: the kernel's bare assertion codes as
// sentences, any other error's own message.
export const swapOrderFailure = (error: unknown) => {
  const read = executionError(error);
  switch (read.assertion?.errorCode) {
    case VAULT_SHORT_ERROR_CODE:
      return FILL_BALANCE_ERROR;
    case ASSETS_UNBALANCED_ERROR_CODE:
      return MATCH_SETTLE_ERROR;
    default:
      return read.message;
  }
};

// The Create Transaction dialog's types that place or act on an order.
const SWAP_ORDER_TRANSACTIONS = new Set<TransactionType>([
  "swap",
  "fill",
  "cancel",
  "match",
]);

// How the preview's Submit describes a failure of a `transactionType`
// transaction (TransactionPreviewForm's `describeError`): an order's as its
// Preview does, since the order or the vault can change under an open
// preview; undefined for the others, which keep the form's own.
export const previewFailure = (transactionType: TransactionType) =>
  SWAP_ORDER_TRANSACTIONS.has(transactionType) ? swapOrderFailure : undefined;
