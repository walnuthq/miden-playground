import useAccountCodeStatus from "@/hooks/use-account-code-status";
import useAccounts from "@/hooks/use-accounts";
import useScripts from "@/hooks/use-scripts";
import { defaultScriptIds } from "@/lib/types/default-scripts";
import { defaultAccount, getMapItem } from "@/lib/utils/account";
import { UPGRADE_MANAGER_ID } from "@/lib/utils/account-upgrades";
import { scriptSource } from "@/lib/utils/script-files";
import { wordHexToText } from "@/lib/utils/storage-slots";
import { incrementValue } from "@/lib/utils/tutorial-code";

// The counter's storage slot and key, as counter-account.masm declares them
// (`word("counter_account::count_map")`, `[1, 0, 0, 0]`): the tutorial's edit
// leaves them alone, and an upgrade must keep them.
export const COUNTER_SLOT_NAME = "counter_account::count_map";
const COUNT_KEY =
  "0x0100000000000000000000000000000000000000000000000000000000000000";

// What the user builds along the tutorial, found from the app state so a
// resumed run finds it too: the script created in step 1 (its id is the
// API's UUID, its name theirs), the upgradable account deployed with it in
// step 2, and an account deployed with it but without the Upgrade Manager
// (the checkbox left unchecked), which the deploy step points out.
const useUpgradableCounter = () => {
  const { scripts } = useScripts();
  const { accounts } = useAccounts();
  const script = scripts.find(
    ({ id, type }) =>
      !defaultScriptIds.includes(id) && type === "account-component",
  );
  const withScript = script
    ? accounts.filter(({ components }) => components.includes(script.id))
    : [];
  const counter = withScript.find(({ components }) =>
    components.includes(UPGRADE_MANAGER_ID),
  );
  const notUpgradable = withScript.find(
    ({ components }) => !components.includes(UPGRADE_MANAGER_ID),
  );
  const count = counter
    ? Number(
        wordHexToText(
          getMapItem(
            counter.storage.find(({ name }) => name === COUNTER_SLOT_NAME),
            COUNT_KEY,
          ),
        ),
      )
    : 0;
  // The increment of the script's latest build; NaN while it can't be read.
  const increment = script ? incrementValue(scriptSource(script)) : Number.NaN;
  return { script, counter, notUpgradable, count, increment };
};

// Whether the counter runs the script's latest build, asked of its code
// (useAccountCodeStatus): `checked` is false until the code was read.
export const useCounterCodeStatus = () => {
  const { counter } = useUpgradableCounter();
  // Hooks can't be skipped: with no counter yet, a placeholder whose code
  // can't be read leaves the status unchecked.
  const status = useAccountCodeStatus(counter ?? defaultAccount());
  return counter ? status : { ...status, checked: false };
};

// Step 6's check, shared by step 7: the script's new build (a greater
// increment, compiled) is the one the counter runs.
export const useUpgraded = () => {
  const { script, increment } = useUpgradableCounter();
  const { checked, staleComponents } = useCounterCodeStatus();
  return (
    script?.status === "compiled" &&
    increment > 1 &&
    checked &&
    !staleComponents.includes(script.id)
  );
};

export default useUpgradableCounter;
