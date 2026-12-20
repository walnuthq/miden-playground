import { useLocation } from "react-router";
import {
  GLD_FAUCET,
  MDN_FAUCET,
  swapAssets,
} from "@/components/tutorials/swap-assets/orders";
import useAccounts from "@/hooks/use-accounts";
import useNotes from "@/hooks/use-notes";
import useScripts from "@/hooks/use-scripts";
import useTransactions from "@/hooks/use-transactions";
import { formatAmount, formatToken } from "@/lib/utils/asset";
import type { SwapOrder } from "@/lib/utils/swap-order";
import { counterpartLabel } from "@/lib/utils/swap-order-form";

// The tutorial's wallets and orders, found from the app state (orders.ts),
// and how to write an amount of one of its tokens ("100 MDN").
const useSwapAssets = () => {
  const { wallets, faucets } = useAccounts();
  const { transactions } = useTransactions();
  const { inputNotes } = useNotes();
  const { scripts } = useScripts();
  const found = swapAssets({ wallets, transactions, inputNotes });
  const format = ({
    faucetId,
    amount,
  }: {
    faucetId: string;
    amount: bigint;
  }) => {
    const faucet = faucets.find(({ id }) => id === faucetId);
    return faucet
      ? formatToken(amount, faucet)
      : formatAmount({ amount: amount.toString() });
  };
  // An order's two sides, written as its note page writes them.
  const sides = (order: SwapOrder) => ({
    offered: format({
      faucetId: order.offeredFaucetId,
      amount: order.offeredAmount,
    }),
    requested: format({
      faucetId: order.requestedFaucetId,
      amount: order.requestedAmount,
    }),
  });
  const token = (faucetId: string) => {
    const faucet = faucets.find(({ id }) => id === faucetId);
    return faucet && { faucetId, ...faucet };
  };
  // An order as the match dialog's "Other order" lists it.
  const orderLabel = (order: SwapOrder) => {
    const offered = token(order.offeredFaucetId);
    const requested = token(order.requestedFaucetId);
    return offered && requested
      ? counterpartLabel({
          counterpart: order,
          offered,
          requested,
          creatorName: (accountId) =>
            wallets.find(({ id }) => id === accountId)?.name ?? "",
        })
      : undefined;
  };
  return {
    ...found,
    sides,
    orderLabel,
    mdnFaucet: faucets.find(({ name }) => name === MDN_FAUCET),
    gldFaucet: faucets.find(({ name }) => name === GLD_FAUCET),
    // The built-in `pswap` script, which step 3 quotes.
    pswapScript: scripts.find(({ id }) => id === "pswap"),
    // Whether a note is in the notes list: its page shows it from then on.
    listed: (noteId: string) => inputNotes.some(({ id }) => id === noteId),
    format,
  };
};

// Whether the page of note `noteId` is open.
export const useOnNotePage = (noteId?: string) => {
  const { pathname } = useLocation();
  return !!noteId && pathname === `/notes/${noteId}`;
};

export default useSwapAssets;
