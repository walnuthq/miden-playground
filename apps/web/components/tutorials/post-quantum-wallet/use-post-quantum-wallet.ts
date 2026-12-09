import { useLocation } from "react-router";
import { postQuantumWallet } from "@/components/tutorials/post-quantum-wallet/wallet";
import useAccountCodeStatus from "@/hooks/use-account-code-status";
import useAccounts from "@/hooks/use-accounts";
import useScripts from "@/hooks/use-scripts";
import { defaultAccount } from "@/lib/utils/account";

// The tutorial's script and wallet, found from the app state (wallet.ts).
const usePostQuantumWallet = () => {
  const { scripts } = useScripts();
  const { accounts } = useAccounts();
  return postQuantumWallet({ accounts, scripts });
};

// Whether the wallet's page is open: steps 2 and 6 complete on a visit.
export const useOnWalletPage = () => {
  const { pathname } = useLocation();
  const { wallet } = usePostQuantumWallet();
  return !!wallet && pathname === `/accounts/${wallet.identifier}`;
};

// Whether the wallet runs the script, and whether its code has
// set_public_key (useAccountCodeStatus asks the code, never a stored
// commitment): `checked` is false until the code was read.
const useWalletCode = () => {
  const { script, wallet } = usePostQuantumWallet();
  // Hooks can't be skipped: with no wallet yet, a placeholder whose code
  // can't be read leaves the status unchecked.
  const { checked, signingKeyChangeable } = useAccountCodeStatus(
    wallet ?? defaultAccount(),
  );
  return {
    runsScript: !!script && !!wallet?.components.includes(script.id),
    checked: !!wallet && checked,
    signingKeyChangeable,
  };
};

// Step 4's check, shared by step 5: the wallet runs the script, and its code
// has set_public_key.
export const useUpgraded = () => {
  const { runsScript, checked, signingKeyChangeable } = useWalletCode();
  return runsScript && checked && signingKeyChangeable;
};

// Step 4's hint: the wallet runs a build of the script whose set_public_key
// isn't the example's (edited before the upgrade).
export const useUpgradedWithoutKeyChange = () => {
  const { runsScript, checked, signingKeyChangeable } = useWalletCode();
  return runsScript && checked && !signingKeyChangeable;
};

// Step 5's check, shared by step 6: the upgraded wallet's `scheme` slot says
// Falcon.
export const useSwitched = () => {
  const { scheme } = usePostQuantumWallet();
  return useUpgraded() && scheme === "falcon";
};

export default usePostQuantumWallet;
