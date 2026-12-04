import { useQueries } from "@tanstack/react-query";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import { clientGetFaucetToken } from "@/lib/web-client";

// What the app knows of the token a faucet issues: from the faucet's account
// when the app holds it, else read from the node.
export type FaucetToken =
  | { status: "ready"; symbol: string; decimals: number }
  | { status: "loading" }
  // Its decimals can't be known, so its assets can't be sent by amount: a
  // private faucet, one that isn't a basic fungible faucet, or one a MockChain
  // sandbox no longer lists (its chain has no node to ask).
  | { status: "unreadable"; reason: string }
  | { status: "error" };

// The tokens of the given faucets, by faucet id.
const useFaucetTokens = (faucetIds: string[]) => {
  const { networkId } = useNetwork();
  const { faucets } = useAccounts();
  const unknownFaucetIds = [
    ...new Set(
      faucetIds.filter(
        (faucetId) => !faucets.some(({ id }) => id === faucetId),
      ),
    ),
  ];
  const fetched = useQueries({
    queries: unknownFaucetIds.map((faucetId) => ({
      queryKey: ["faucetToken", networkId, faucetId],
      queryFn: () => clientGetFaucetToken({ networkId, faucetId }),
      // A faucet's symbol and decimals never change.
      staleTime: Number.POSITIVE_INFINITY,
      // The mock chain has no node: its faucets are all the app's.
      enabled: networkId !== "mmck",
    })),
  });
  const tokens: Record<string, FaucetToken> = {};
  for (const faucetId of faucetIds) {
    const faucet = faucets.find(({ id }) => id === faucetId);
    if (faucet) {
      tokens[faucetId] = {
        status: "ready",
        symbol: faucet.symbol,
        decimals: faucet.decimals,
      };
      continue;
    }
    const query = fetched[unknownFaucetIds.indexOf(faucetId)];
    tokens[faucetId] =
      networkId === "mmck"
        ? { status: "unreadable", reason: "faucet not in this sandbox" }
        : query?.data === null
          ? { status: "unreadable", reason: "private faucet: decimals unknown" }
          : query?.data
            ? { status: "ready", ...query.data }
            : query?.isError
              ? { status: "error" }
              : { status: "loading" };
  }
  return tokens;
};

export default useFaucetTokens;
