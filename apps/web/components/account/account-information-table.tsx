import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@workspace/ui/components/table";
import AccountAddress from "@/components/lib/account-address";
import CopyButton from "@/components/lib/copy-button";
import useAccountCodeStatus from "@/hooks/use-account-code-status";
import useAccounts from "@/hooks/use-accounts";
import type { Account } from "@/lib/types/account";
import { formatAmount } from "@/lib/utils/asset";

// The account's code commitment, and the Upgrade button when its code can be
// replaced. The hex wraps rather than pushing the button off a phone.
const CodeCommitment = ({ account }: { account: Account }) => {
  const { upgradable } = useAccountCodeStatus(account);
  const { openUpgradeAccountDialog } = useAccounts();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="min-w-0 break-all">{account.code}</span>
      <CopyButton content="Copy Code Commitment" copy={account.code} />
      {upgradable && (
        // At the row's right end on the desktop layout. Not on a phone: the
        // table is wider than the screen there (the ID doesn't break), so the
        // end of the row is off the screen.
        <Button
          size="sm"
          variant="outline"
          className="md:ml-auto"
          onClick={() => openUpgradeAccountDialog(account.id)}
        >
          Upgrade
        </Button>
      )}
    </div>
  );
};

const AccountInformationTable = ({ account }: { account: Account }) => (
  <div className="rounded-md border">
    <Table>
      <TableBody>
        <TableRow>
          <TableCell>Name</TableCell>
          <TableCell>{account.name}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell>ID</TableCell>
          <TableCell className="flex items-center gap-2">
            {account.id}
            <CopyButton content="Copy Account ID" copy={account.id} />
          </TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Address</TableCell>
          <TableCell>
            <AccountAddress
              address={account.address}
              withLink={false}
              withName={false}
              withTooltip={false}
              formatted={false}
            />
          </TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Code commitment</TableCell>
          <TableCell className="whitespace-normal">
            <CodeCommitment account={account} />
          </TableCell>
        </TableRow>
        {account.isFaucet && (
          <>
            <TableRow>
              <TableCell>Total supply</TableCell>
              <TableCell>
                {formatAmount({
                  amount: account.totalSupply,
                  decimals: account.decimals,
                })}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Max supply</TableCell>
              <TableCell>
                {formatAmount({
                  amount: account.maxSupply,
                  decimals: account.decimals,
                })}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Decimals</TableCell>
              <TableCell>{account.decimals}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Token symbol</TableCell>
              <TableCell>{account.symbol}</TableCell>
            </TableRow>
          </>
        )}
        <TableRow>
          <TableCell>Storage mode</TableCell>
          <TableCell>
            <Badge
              variant={account.isPublic ? "default" : "destructive"}
              className="capitalize"
            >
              {account.isPublic ? "Public" : "Private"}
            </Badge>
          </TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Nonce</TableCell>
          <TableCell>{account.nonce}</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </div>
);

export default AccountInformationTable;
