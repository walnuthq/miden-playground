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

// Step 4's check, shared by step 5: the wallet runs the script, and its code
// has set_public_key (useAccountCodeStatus asks the code, never a stored
// commitment).
export const useUpgraded = () => {
  const { script, wallet } = usePostQuantumWallet();
  // Hooks can't be skipped: with no wallet yet, a placeholder whose code
  // can't be read leaves the status unchecked.
  const { checked, signingKeyChangeable } = useAccountCodeStatus(
    wallet ?? defaultAccount(),
  );
  return (
    !!script &&
    !!wallet?.components.includes(script.id) &&
    checked &&
    signingKeyChangeable
  );
};

// Step 5's check, shared by step 6: the upgraded wallet's `scheme` slot says
// Falcon.
export const useSwitched = () => {
  const { scheme } = usePostQuantumWallet();
  return useUpgraded() && scheme === "falcon";
};

export default usePostQuantumWallet;
