import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import AccountAddress from "@/components/lib/account-address";
import useAccounts from "@/hooks/use-accounts";
import useFaucetTokens from "@/hooks/use-faucet-tokens";
import type { FungibleAsset } from "@/lib/types/asset";
import { formatAmount } from "@/lib/utils/asset";
import { accountAddress } from "@/lib/web-client";

// What a table shows for a faucet the app doesn't know.
export type FaucetLabel = { name: string; symbol: string; decimals: number };

const FungibleAssetsTable = ({
  fungibleAssets,
  withAccountAddress = true,
  faucetLabels,
}: {
  fungibleAssets: FungibleAsset[];
  withAccountAddress?: boolean;
  // Describes faucets the app doesn't know, by id: the mock client's faucet
  // of a simulation.
  faucetLabels?: Record<string, FaucetLabel>;
}) => {
  const { faucets } = useAccounts();
  // Faucets neither the app nor a label knows: read from the node.
  const tokens = useFaucetTokens(
    fungibleAssets
      .map(({ faucetId }) => faucetId)
      .filter((faucetId) => !faucetLabels?.[faucetId]),
  );
  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Type</TableHead>
            <TableHead>Faucet ID</TableHead>
            <TableHead>Token Symbol</TableHead>
            <TableHead>Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {fungibleAssets.map((fungibleAsset) => {
            const faucet = faucets.find(
              ({ id }) => id === fungibleAsset.faucetId,
            );
            const label = faucet
              ? undefined
              : faucetLabels?.[fungibleAsset.faucetId];
            const token = tokens[fungibleAsset.faucetId];
            const readToken =
              !faucet && token?.status === "ready" ? token : undefined;
            // The node couldn't tell the decimals: the amount in base units.
            const inBaseUnits =
              !faucet &&
              !label &&
              (token?.status === "unreadable" || token?.status === "error");
            return (
              <TableRow key={fungibleAsset.faucetId}>
                <TableCell>Fungible Asset</TableCell>
                <TableCell>
                  {label ? (
                    label.name
                  ) : faucet ? (
                    <AccountAddress
                      address={faucet.address}
                      withCopyButton={withAccountAddress}
                      withTooltip={withAccountAddress}
                      withLink={withAccountAddress}
                    />
                  ) : (
                    // A faucet the app doesn't hold has no account page: its
                    // address, to copy (and import it).
                    <AccountAddress
                      account={{
                        name: "",
                        address: accountAddress(fungibleAsset.faucetId),
                      }}
                      withCopyButton={withAccountAddress}
                      withTooltip={withAccountAddress}
                      withLink={false}
                    />
                  )}
                </TableCell>
                <TableCell>
                  {faucet?.symbol ?? label?.symbol ?? readToken?.symbol}
                </TableCell>
                <TableCell
                  className={cn({
                    "text-green-500": fungibleAsset.amount.startsWith("+"),
                    "text-red-500": fungibleAsset.amount.startsWith("-"),
                  })}
                >
                  {formatAmount({
                    amount: fungibleAsset.amount,
                    decimals: inBaseUnits
                      ? 0
                      : (faucet?.decimals ??
                        label?.decimals ??
                        readToken?.decimals),
                    signDisplay: fungibleAsset.amount.startsWith("+")
                      ? "exceptZero"
                      : "auto",
                  })}
                  {inBaseUnits && (
                    <span className="text-muted-foreground"> base units</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};

export default FungibleAssetsTable;
