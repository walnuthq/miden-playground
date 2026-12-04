import { Button } from "@workspace/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui/components/empty";
import { Puzzle } from "lucide-react";
import AccountComponentTable from "@/components/account/account-component-table";
import useAccountCodeStatus from "@/hooks/use-account-code-status";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import useScripts from "@/hooks/use-scripts";
import type { Account } from "@/lib/types/account";
import type { Script } from "@/lib/types/script";
import { isBuiltInScript } from "@/lib/utils/account-components";

const AddCustomComponents = ({
  empty,
  type,
  accountId,
}: {
  empty: boolean;
  type: "account-component" | "authentication-component";
  accountId: string;
}) => {
  const { networkId } = useNetwork();
  const { openVerifyAccountComponentDialog } = useAccounts();
  const componentType =
    type === "account-component" ? "account" : "authentication";
  // The registry has no MockChain: nothing to verify against.
  if (networkId === "mmck") {
    return null;
  }
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Puzzle />
        </EmptyMedia>
        <EmptyTitle>
          {empty
            ? `This account has no verified custom ${componentType} components`
            : `Add more verified custom ${componentType} components`}
        </EmptyTitle>
        <EmptyDescription>
          Verify {type === "account-component" ? "account" : "authentication"}{" "}
          components by uploading their source code.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          size="sm"
          onClick={() => openVerifyAccountComponentDialog(accountId)}
        >
          Verify account component
        </Button>
      </EmptyContent>
    </Empty>
  );
};

// The account's components: the scripts `account.components` names, then
// the packages the registry verified for its code that aren't among them
// (by commitment). A registry copy replaces a script of the same name the
// account runs an older build of.
const AccountComponents = ({
  account,
  verifiedAccountComponents,
}: {
  account: Account;
  verifiedAccountComponents: Script[];
}) => {
  const { scripts } = useScripts();
  const codeStatus = useAccountCodeStatus(account);
  const accountScripts = account.components.flatMap((scriptId) =>
    scripts.filter(({ id }) => id === scriptId),
  );
  const commitments = accountScripts.map(({ commitment }) => commitment);
  const registryScripts = verifiedAccountComponents.filter(
    ({ commitment }) => !commitments.includes(commitment),
  );
  // After a recompile the workspace's script is a newer build than the
  // account runs. When the registry has a copy of the build it runs (same
  // package name), only that copy is listed: the tab shows the account's
  // code, and the notice above the tabs names the newer build. Without one
  // (MockChain, an unverified account) the workspace's script stays, marked.
  const registryNames = new Set(registryScripts.map(({ name }) => name));
  const replaced = new Set(
    accountScripts
      .filter(
        ({ id, name }) =>
          codeStatus.staleComponents.includes(id) && registryNames.has(name),
      )
      .map(({ name }) => name),
  );
  // A registry copy standing in for a workspace script needs no label;
  // one with no workspace script (an imported, verified contract) has one.
  const labelledIds = new Set(
    registryScripts
      .filter(({ name }) => !replaced.has(name))
      .map(({ id }) => id),
  );
  const componentScripts = [
    ...accountScripts.filter(({ name }) => !replaced.has(name)),
    ...registryScripts,
  ];
  const authenticationComponents = componentScripts.filter(
    ({ type }) => type === "authentication-component",
  );
  // Every account has the basic wallet component, so list it after the others,
  // with the Upgrade Manager just before it.
  const lastIds = ["upgrade-manager", "basic-wallet"];
  const accountComponents = componentScripts
    .filter(({ type }) => type === "account-component")
    .toSorted((a, b) => lastIds.indexOf(a.id) - lastIds.indexOf(b.id));
  const customAccountComponents = accountComponents.filter(
    (script) => !isBuiltInScript(script),
  );
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
            Account Components
          </h4>
          {accountComponents.map((script) => (
            <AccountComponentTable
              key={script.id}
              account={account}
              script={script}
              codeStatus={codeStatus}
              fromRegistry={labelledIds.has(script.id)}
            />
          ))}
          <AddCustomComponents
            empty={customAccountComponents.length === 0}
            type="account-component"
            accountId={account.id}
          />
        </div>
        <div className="flex flex-col gap-2">
          <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
            Authentication Components
          </h4>
          {authenticationComponents.map((script) => (
            <AccountComponentTable
              key={script.id}
              account={account}
              script={script}
              codeStatus={codeStatus}
              fromRegistry={labelledIds.has(script.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

export default AccountComponents;
