import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { ChevronsUpDown } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import useFaucetTokens, { type FaucetToken } from "@/hooks/use-faucet-tokens";
import useNetwork from "@/hooks/use-network";
import type { FungibleAsset } from "@/lib/types/asset";
import { formatAddress } from "@/lib/utils/account";
import { formatAmount } from "@/lib/utils/asset";
import { accountAddress } from "@/lib/web-client";

// Why an asset can't be picked, from its faucet's token.
const unsendableReason = (token: FaucetToken | undefined) =>
  token?.status === "unreadable"
    ? token.reason
    : token?.status === "error"
      ? "faucet couldn't be read"
      : token?.status === "loading"
        ? "reading faucet…"
        : undefined;

// The assets an account holds, to send one: each with its token's symbol and
// the account's balance. Faucets the app hasn't imported are read from the
// node; an asset whose decimals can't be known is listed but can't be picked,
// since an amount can't be turned into base units without them.
const SelectAssetDropdownMenu = ({
  value,
  onValueChange,
  assets,
  without = "",
}: {
  value: string;
  onValueChange: Dispatch<SetStateAction<string>>;
  assets: FungibleAsset[];
  // A faucet whose assets aren't offered.
  without?: string;
}) => {
  const { networkId } = useNetwork();
  const shownAssets = assets.filter(({ faucetId }) => faucetId !== without);
  const tokens = useFaucetTokens(shownAssets.map(({ faucetId }) => faucetId));
  const label = ({ faucetId, amount }: FungibleAsset) => {
    const token = tokens[faucetId];
    if (token?.status !== "ready") {
      return formatAddress(accountAddress(faucetId), networkId);
    }
    const balance = formatAmount({ amount, decimals: token.decimals });
    return `${token.symbol} · ${balance}`;
  };
  const selectedAsset = shownAssets.find(({ faucetId }) => faucetId === value);
  const selectedToken = selectedAsset ? tokens[selectedAsset.faucetId] : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            className="justify-between"
            variant="secondary"
            disabled={shownAssets.length === 0}
          />
        }
      >
        <span className="truncate">
          {selectedAsset && selectedToken?.status === "ready"
            ? selectedToken.symbol
            : shownAssets.length === 0
              ? "No assets in this account."
              : "Select asset"}
        </span>
        <ChevronsUpDown className="opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64" align="start">
        <DropdownMenuRadioGroup value={value} onValueChange={onValueChange}>
          {shownAssets.map((asset) => {
            const reason = unsendableReason(tokens[asset.faucetId]);
            return (
              <DropdownMenuRadioItem
                closeOnClick
                key={asset.faucetId}
                value={asset.faucetId}
                disabled={reason !== undefined}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{label(asset)}</span>
                  {reason && (
                    <span className="text-xs text-muted-foreground">
                      {reason}
                    </span>
                  )}
                </span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default SelectAssetDropdownMenu;
