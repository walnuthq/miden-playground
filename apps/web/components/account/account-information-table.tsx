import { useMiden } from "@miden-sdk/react";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@workspace/ui/components/table";
import { useEffect, useState } from "react";
import ChangeSigningKeyDialog from "@/components/account/change-signing-key-dialog";
import AccountAddress from "@/components/lib/account-address";
import CopyButton from "@/components/lib/copy-button";
import useAccountCodeStatus from "@/hooks/use-account-code-status";
import useAccounts from "@/hooks/use-accounts";
import { keyHeld } from "@/hooks/use-keyless-accounts";
import { enqueueSimulation } from "@/lib/simulation/simulation-client";
import type { Account } from "@/lib/types/account";
import { formatAmount } from "@/lib/utils/asset";
import { signingKeyScheme } from "@/lib/utils/signing-key";
import { signatureSchemes } from "@/lib/utils/single-sig";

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
        // At the row's right end, also once it wraps under the commitment.
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          onClick={() => openUpgradeAccountDialog(account.id)}
        >
          Upgrade
        </Button>
      )}
    </div>
  );
};

// Whether the client's keystore holds a key of the account: undefined until
// the store answers, or when it can't. Queued with the simulations: they share
// the app's client.
const useKeyHeld = (accountId: string) => {
  const { client } = useMiden();
  const [held, setHeld] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    setHeld(undefined);
    if (!client) {
      return;
    }
    let cancelled = false;
    enqueueSimulation(async () => {
      if (cancelled) {
        return;
      }
      const result = await keyHeld(client, accountId);
      if (!cancelled) {
        setHeld(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client, accountId]);
  return held;
};

// The scheme of the key that signs for a Single Sig account, and the Change
// signing key button when its code has `set_public_key`, the Playground holds
// its key and can authorise a transaction on it (a network account has no
// key).
// The dialog is the caller's, outside the table, whose cells would clip it.
const SignatureSchemeRow = ({
  account,
  onChangeKey,
}: {
  account: Account;
  onChangeKey: () => void;
}) => {
  const scheme = signingKeyScheme(account.storage);
  const { signingKeyChangeable } = useAccountCodeStatus(account);
  const { isAuthorized } = useAccounts();
  const held = useKeyHeld(account.id);
  if (!scheme) {
    return null;
  }
  const changeable =
    signingKeyChangeable && held === true && isAuthorized(account);
  return (
    <TableRow>
      <TableCell>Signature scheme</TableCell>
      <TableCell className="whitespace-normal">
        <div className="flex flex-wrap items-center gap-2">
          <span>{signatureSchemes[scheme]}</span>
          {changeable && (
            <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              onClick={onChangeKey}
            >
              Change signing key
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
};

const AccountInformationTable = ({ account }: { account: Account }) => {
  const [changingKey, setChangingKey] = useState(false);
  return (
    <>
      <div className="rounded-md border">
        <Table>
          <TableBody>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>{account.name}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>ID</TableCell>
              {/* Wraps: the ID is wider than a phone, and the table would scroll
              sideways, taking the rows' ends (the Upgrade button) off screen. */}
              <TableCell className="whitespace-normal">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 break-all">{account.id}</span>
                  <CopyButton content="Copy Account ID" copy={account.id} />
                </div>
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Address</TableCell>
              <TableCell className="break-all whitespace-normal">
                <AccountAddress
                  address={account.address}
                  withLink={false}
                  withName={false}
                  withTooltip={false}
                  formatted={false}
                  wrap
                />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Code commitment</TableCell>
              <TableCell className="whitespace-normal">
                <CodeCommitment account={account} />
              </TableCell>
            </TableRow>
            <SignatureSchemeRow
              account={account}
              onChangeKey={() => setChangingKey(true)}
            />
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
      <ChangeSigningKeyDialog
        account={account}
        open={changingKey}
        onClose={() => setChangingKey(false)}
      />
    </>
  );
};

export default AccountInformationTable;
