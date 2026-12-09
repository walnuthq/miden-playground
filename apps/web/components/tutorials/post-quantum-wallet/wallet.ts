// What tutorial 14 (spec/post-quantum-wallet-tutorial.md, PR D) finds in the
// app state, so a resumed run finds it too: never a stored id. No SDK import:
// the unit tests run on plain node.
import type { Account } from "@/lib/types/account";
import { defaultScriptIds } from "@/lib/types/default-scripts";
import type { Script } from "@/lib/types/script";
import {
  SET_PUBLIC_KEY_PROCEDURE_ROOT,
  UPGRADE_MANAGER_ID,
} from "@/lib/utils/account-upgrades";
import { signingKeyScheme } from "@/lib/utils/signing-key";
import { SINGLE_SIG_ID } from "@/lib/utils/single-sig";

// Step 3: the build compiled is the example's, whose set_public_key has the
// known root the account page's "Change signing key" asks for.
const changesKey = ({ status, procedureExports }: Script) =>
  status === "compiled" &&
  procedureExports.some(
    ({ digest }) => digest === SET_PUBLIC_KEY_PROCEDURE_ROOT,
  );

// The script is the Authentication Component the user created in step 3:
// the one the wallet runs, else the first compiled build of the example
// (whose set_public_key has the known root), else the first. The wallet is
// the upgradable account that runs it (steps 4 to 6) or, before the
// upgrade, an upgradable ECDSA wallet on the built-in Single Sig (steps 1
// and 2).
export const postQuantumWallet = ({
  accounts,
  scripts,
}: {
  accounts: Account[];
  scripts: Script[];
}) => {
  const authScripts = scripts.filter(
    ({ id, type }) =>
      !defaultScriptIds.includes(id) && type === "authentication-component",
  );
  const upgradable = accounts.filter(({ components }) =>
    components.includes(UPGRADE_MANAGER_ID),
  );
  const running = authScripts.flatMap((script) => {
    const wallet = upgradable.find(({ components }) =>
      components.includes(script.id),
    );
    return wallet ? [{ script, wallet }] : [];
  })[0];
  const script =
    running?.script ?? authScripts.find(changesKey) ?? authScripts[0];
  const wallet =
    running?.wallet ??
    upgradable.find(
      ({ components, storage }) =>
        components.includes(SINGLE_SIG_ID) &&
        signingKeyScheme(storage) === "ecdsa",
    );
  // Step 1's hint: a Single Sig wallet created Falcon or not upgradable,
  // while there is no right one.
  const account = wallet
    ? undefined
    : accounts.find(({ components }) => components.includes(SINGLE_SIG_ID));
  const mistake = account && {
    account,
    falcon: signingKeyScheme(account.storage) !== "ecdsa",
    notUpgradable: !account.components.includes(UPGRADE_MANAGER_ID),
  };
  const scriptChangesKey = !!script && changesKey(script);
  return {
    script,
    scriptChangesKey,
    wallet,
    scheme: wallet && signingKeyScheme(wallet.storage),
    mistake,
  };
};
