import { formatAssetAmount, parseAssetAmount } from "@miden-sdk/react";
import { FUNGIBLE_FAUCET_DEFAULT_DECIMALS } from "@/lib/constants";

// Unused at the moment.
// export type FungibleAsset = { faucetId: string; amount: string };

export const formatAmount = ({
  amount,
  decimals = FUNGIBLE_FAUCET_DEFAULT_DECIMALS,
  signDisplay = "auto",
}: {
  amount: string;
  decimals?: number;
  signDisplay?: "auto" | "always" | "never" | "exceptZero";
}) =>
  new Intl.NumberFormat("en-US", {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
    signDisplay,
  }).format(
    // The decimal string as it is: a number would round large amounts.
    formatAssetAmount(BigInt(amount), decimals) as Intl.StringNumericLiteral,
  );

export const parseAmount = (
  amount: string,
  decimals = FUNGIBLE_FAUCET_DEFAULT_DECIMALS,
) => parseAssetAmount(amount, decimals);

// An amount in base units, with its token's symbol.
export const formatToken = (
  amount: bigint,
  { symbol, decimals }: { symbol: string; decimals: number },
) => `${formatAmount({ amount: amount.toString(), decimals })} ${symbol}`;
