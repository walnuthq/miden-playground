import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { ChevronsUpDown, FlaskConical, HandCoins, Wallet } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import useAccounts from "@/hooks/use-accounts";

const SelectAccountDropdownMenu = ({
  value,
  onValueChange,
  selectWallets = false,
  selectFaucets = false,
  withoutFaucets = false,
  without = "",
  showFaucetsAsAssets = false,
  accountIds,
  checking = false,
  simulatedAccounts = [],
  sandboxDisabledReason,
  disabledAccountIds,
  disabledAccountsReason,
}: {
  value: string;
  onValueChange: Dispatch<SetStateAction<string>>;
  selectWallets?: boolean;
  selectFaucets?: boolean;
  withoutFaucets?: boolean;
  without?: string;
  showFaucetsAsAssets?: boolean;
  // Only these accounts, when given.
  accountIds?: Set<string>;
  // The list isn't known yet: disabled, saying so.
  checking?: boolean;
  // Accounts a simulation stages on its mock chain, shown in a group above
  // the sandbox's. `value` is what the dropdown sets when one is picked.
  simulatedAccounts?: { value: string; name: string }[];
  // When given, the sandbox's accounts are listed but can't be picked, and
  // the menu says why: only `simulatedAccounts` can.
  sandboxDisabledReason?: string;
  // These accounts are listed but can't be picked, and when one is shown the
  // menu says why.
  disabledAccountIds?: Set<string>;
  disabledAccountsReason?: string;
}) => {
  const everyAccount = useAccounts();
  const shown = ({ id }: { id: string }) => !accountIds || accountIds.has(id);
  const accounts = everyAccount.accounts.filter(shown);
  const wallets = everyAccount.wallets.filter(shown);
  const faucets = everyAccount.faucets.filter(shown);
  const account = accounts.find(({ id }) => id === value);
  const simulatedAccount = simulatedAccounts.find(
    (simulated) => simulated.value === value,
  );
  const shownWallets = wallets.filter(({ id }) => id !== without);
  const showWallets = selectWallets && shownWallets.length > 0;
  const shownFaucets = faucets.filter(({ id }) => id !== without);
  const showFaucets =
    selectFaucets && shownFaucets.length > 0 && !withoutFaucets;
  const faucetIds = faucets.map(({ id }) => id);
  const shownAccounts = accounts.filter(
    ({ id }) =>
      id !== without && (withoutFaucets ? !faucetIds.includes(id) : true),
  );
  const hasSimulated = simulatedAccounts.length > 0;
  const sandboxDisabled = sandboxDisabledReason !== undefined;
  const itemDisabled = (id: string) =>
    sandboxDisabled || !!disabledAccountIds?.has(id);
  const hasSandbox =
    showWallets || showFaucets ? true : shownAccounts.length > 0;
  const disabled =
    checking ||
    (selectWallets && !showWallets && !hasSimulated) ||
    (selectFaucets && !showFaucets && !hasSimulated) ||
    (accountIds !== undefined &&
      shownAccounts.length === 0 &&
      simulatedAccounts.length === 0);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            className="justify-between"
            variant="secondary"
            disabled={disabled}
          />
        }
      >
        {simulatedAccount
          ? simulatedAccount.name
          : account
            ? showFaucetsAsAssets
              ? account?.symbol
              : account.name
            : checking
              ? "Checking accounts…"
              : disabled
                ? "No accounts found."
                : `Select ${showFaucetsAsAssets ? "asset" : "account"}`}
        <ChevronsUpDown className="opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="start">
        <DropdownMenuRadioGroup value={value} onValueChange={onValueChange}>
          {hasSimulated && (
            <>
              <DropdownMenuGroup>
                <DropdownMenuLabel className="flex items-center gap-2">
                  <FlaskConical className="size-4" /> Simulated
                </DropdownMenuLabel>
                {simulatedAccounts.map((simulated) => (
                  <DropdownMenuRadioItem
                    closeOnClick
                    key={simulated.value}
                    value={simulated.value}
                  >
                    {simulated.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          )}
          {sandboxDisabled && hasSandbox && (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              {sandboxDisabledReason}
            </p>
          )}
          {!sandboxDisabled &&
            disabledAccountsReason !== undefined &&
            (showWallets || showFaucets
              ? [...shownWallets, ...shownFaucets]
              : shownAccounts
            ).some(({ id }) => disabledAccountIds?.has(id)) && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">
                {disabledAccountsReason}
              </p>
            )}
          {!showWallets && !showFaucets ? (
            shownAccounts.map((account) => (
              <DropdownMenuRadioItem
                closeOnClick
                key={account.id}
                value={account.id}
                disabled={itemDisabled(account.id)}
              >
                {account.name}
              </DropdownMenuRadioItem>
            ))
          ) : (
            <>
              {showWallets && (
                <DropdownMenuGroup>
                  {showFaucets && (
                    <DropdownMenuLabel className="flex items-center gap-2">
                      <Wallet className="size-4" /> Wallets
                    </DropdownMenuLabel>
                  )}
                  {shownWallets.map((wallet) => (
                    <DropdownMenuRadioItem
                      closeOnClick
                      key={wallet.id}
                      value={wallet.id}
                      disabled={itemDisabled(wallet.id)}
                    >
                      {wallet.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuGroup>
              )}
              {showWallets && showFaucets && <DropdownMenuSeparator />}
              {showFaucets && (
                <DropdownMenuGroup>
                  {showWallets && (
                    <DropdownMenuLabel className="flex items-center gap-2">
                      <HandCoins className="size-4" /> Faucets
                    </DropdownMenuLabel>
                  )}
                  {shownFaucets.map((faucet) => (
                    <DropdownMenuRadioItem
                      closeOnClick
                      key={faucet.name}
                      value={faucet.id}
                      disabled={itemDisabled(faucet.id)}
                    >
                      {showFaucetsAsAssets ? faucet.symbol : faucet.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuGroup>
              )}
            </>
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default SelectAccountDropdownMenu;
