import { useMiden } from "@miden-sdk/react";
import { useEffect, useState } from "react";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import useScripts from "@/hooks/use-scripts";
import { enqueueSimulation } from "@/lib/simulation/simulation-client";
import type { Account } from "@/lib/types/account";
import {
  codeStatusRoots,
  componentMissingRoots,
  staleComponentIds,
} from "@/lib/utils/account-code-status";
import {
  SET_PUBLIC_KEY_PROCEDURE_ROOT,
  supportsAccountUpgrades,
  UPGRADE_PROCEDURE_ROOT,
} from "@/lib/utils/account-upgrades";
import { clientAccountMissingProcedures } from "@/lib/web-client";

export type AccountCodeStatus = {
  // Whether the account's code was read: until then nothing is stale and
  // nothing is upgradable.
  checked: boolean;
  // The Upgrade button shows: the code has the `upgrade` procedure, the
  // Playground can authorise a transaction on the account, and the network
  // allows upgrades. A network account only runs allowlisted scripts.
  upgradable: boolean;
  // The code has `set_public_key` (spec/post-quantum-wallet-tutorial.md, PR
  // C): the key that signs for the account can be changed. Whether the
  // Playground holds that key is asked separately (`useSigningKeyHeld`).
  signingKeyChangeable: boolean;
  // The components the account runs an older build of.
  staleComponents: string[];
  // Their roots the code lacks: their Invoke buttons are disabled.
  missingRoots: string[];
};

// Asked of every account, whichever component brings them. In
// `missingRoots` only when a component of the account exports them.
const ACCOUNT_WIDE_ROOTS = [
  UPGRADE_PROCEDURE_ROOT,
  SET_PUBLIC_KEY_PROCEDURE_ROOT,
];

// The roots each code commitment lacks, by `${code}:${roots}`: the same code
// always has the same procedures, so a sync or a storage change reads nothing
// again, and an upgrade (a new commitment) reads it afresh.
const missingByCode = new Map<string, string[]>();

// Whether the account runs its components' latest builds, and whether it can
// be upgraded, asked of its code (`hasProcedure`), never inferred from a
// stored commitment or an error's wording.
const useAccountCodeStatus = (account: Account): AccountCodeStatus => {
  const { client } = useMiden();
  const { networkId } = useNetwork();
  const { isAuthorized } = useAccounts();
  const { scripts } = useScripts();
  const componentScripts = account.components.flatMap((id) =>
    scripts.filter((script) => script.id === id),
  );
  const roots = codeStatusRoots({
    componentScripts,
    knownRoots: ACCOUNT_WIDE_ROOTS,
  });
  const key = `${account.code || account.id}:${roots.join()}`;
  const [missing, setMissing] = useState(() => missingByCode.get(key));
  useEffect(() => {
    const cached = missingByCode.get(key);
    setMissing(cached);
    if (cached || !client) {
      return;
    }
    let cancelled = false;
    // Queued with the simulations: they share the app's client.
    enqueueSimulation(async () => {
      if (cancelled) {
        return;
      }
      const missingRoots = await clientAccountMissingProcedures({
        client,
        accountId: account.id,
        roots,
      });
      if (missingRoots === undefined) {
        return;
      }
      missingByCode.set(key, missingRoots);
      if (!cancelled) {
        setMissing(missingRoots);
      }
    });
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the account's code and the roots.
  }, [client, key]);
  if (!missing) {
    return {
      checked: false,
      upgradable: false,
      signingKeyChangeable: false,
      staleComponents: [],
      missingRoots: [],
    };
  }
  const missingRoots = componentMissingRoots({
    componentScripts,
    knownRoots: ACCOUNT_WIDE_ROOTS,
    missing,
  });
  return {
    checked: true,
    upgradable:
      !missing.includes(UPGRADE_PROCEDURE_ROOT) &&
      !account.components.includes("auth-network-account") &&
      isAuthorized(account) &&
      supportsAccountUpgrades(networkId),
    signingKeyChangeable: !missing.includes(SET_PUBLIC_KEY_PROCEDURE_ROOT),
    staleComponents: staleComponentIds({ componentScripts, missingRoots }),
    missingRoots,
  };
};

export default useAccountCodeStatus;
