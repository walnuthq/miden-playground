import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import AccountCodeNotice from "@/components/account/account-code-notice";
import AccountComponents from "@/components/account/account-components";
import AccountInformation from "@/components/account/account-information";
import AccountMultisig from "@/components/account/account-multisig";
import CreateTransactionDropdownMenu from "@/components/account/create-transaction-dropdown-menu";
import InvokeProcedureArgumentsDialog from "@/components/account/invoke-procedure-arguments-dialog";
import VerifyAccountComponentDialog from "@/components/account/verify-account-component-dialog";
import UpgradeAccountDialog from "@/components/accounts/upgrade-account-dialog";
import CreateTransactionDialog from "@/components/transactions/create-transaction-dialog";
import useAccounts from "@/hooks/use-accounts";
import useMultisig from "@/hooks/use-multisig";
import useNetwork from "@/hooks/use-network";
import useTutorials from "@/hooks/use-tutorials";
import { midenFaucetAddress } from "@/lib/constants";
import type { Script } from "@/lib/types/script";

const Account = ({
  identifier,
  verifiedAccountComponents,
}: {
  identifier: string;
  verifiedAccountComponents: Script[];
}) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const { networkId } = useNetwork();
  const { accounts, isConnectedWallet } = useAccounts();
  const { isTutorial } = useTutorials();
  const { isMultisigSigner } = useMultisig();
  const account = accounts.find((account) => account.identifier === identifier);
  if (!account) {
    return null;
  }
  const showCreateTransactionButton =
    account.address === midenFaucetAddress(networkId)
      ? false
      : isTutorial ||
        networkId === "mmck" ||
        isConnectedWallet(account) ||
        account.components.includes("auth-no-auth") ||
        account.components.includes("auth-network-account") ||
        isMultisigSigner(account);
  return (
    <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
      <AccountCodeNotice account={account} />
      <Tabs
        value={searchParams.get("tab") ?? "information"}
        onValueChange={(value) =>
          navigate(
            value === "information"
              ? pathname
              : `${pathname}?${new URLSearchParams({ tab: value })}`,
          )
        }
      >
        {/* Wraps on the narrowest phones: a guardian wallet's three tabs and
            the transaction button don't fit 320 px on one line. */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="information">Information</TabsTrigger>
            {account.multisig && (
              <TabsTrigger value="guardian">Guardian</TabsTrigger>
            )}
            <TabsTrigger value="components">Components</TabsTrigger>
          </TabsList>
          {showCreateTransactionButton && (
            <CreateTransactionDropdownMenu account={account} />
          )}
        </div>
        <TabsContent value="information">
          <AccountInformation account={account} />
        </TabsContent>
        {account.multisig && (
          <TabsContent value="guardian">
            <AccountMultisig account={account} />
          </TabsContent>
        )}
        <TabsContent value="components">
          <AccountComponents
            account={account}
            verifiedAccountComponents={verifiedAccountComponents}
          />
        </TabsContent>
      </Tabs>
      <CreateTransactionDialog />
      <InvokeProcedureArgumentsDialog />
      <VerifyAccountComponentDialog />
      <UpgradeAccountDialog />
    </div>
  );
};

export default Account;
