import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert";
import { Button } from "@workspace/ui/components/button";
import { Info } from "lucide-react";
import { Fragment } from "react";
import useAccountCodeStatus from "@/hooks/use-account-code-status";
import useAccounts from "@/hooks/use-accounts";
import useScripts from "@/hooks/use-scripts";
import type { Account } from "@/lib/types/account";

// Shown above the account page's tabs when the account runs an older build of
// one of its scripts (spec/account-upgrades.md): the account is behind, not
// the script. Upgrades it when it can, else says how to run the new build.
const AccountCodeNotice = ({ account }: { account: Account }) => {
  const { staleComponents, upgradable } = useAccountCodeStatus(account);
  const { openUpgradeAccountDialog } = useAccounts();
  const { scripts } = useScripts();
  const names = staleComponents.flatMap((id) =>
    scripts.filter((script) => script.id === id).map(({ name }) => name),
  );
  if (names.length === 0) {
    return null;
  }
  return (
    <Alert>
      <Info />
      <AlertTitle>
        This account runs an older build of{" "}
        {names.map((name, index) => (
          <Fragment key={name}>
            {index > 0 && ", "}
            <code>{name}</code>
          </Fragment>
        ))}
        .
      </AlertTitle>
      <AlertDescription>
        <p>
          You recompiled the script since the account was deployed or last
          upgraded.
          {!upgradable &&
            " This account can't be upgraded: deploy a new account to run the new build."}
        </p>
        {upgradable && (
          <Button
            size="sm"
            className="mt-2"
            onClick={() => openUpgradeAccountDialog(account.id)}
          >
            Upgrade account
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
};

export default AccountCodeNotice;
