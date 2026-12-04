import { useMiden } from "@miden-sdk/react";
import { useEffect, useState } from "react";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import useScripts from "@/hooks/use-scripts";
import { enqueueSimulation } from "@/lib/simulation/simulation-client";
import type { Account } from "@/lib/types/account";
import {
  codeStatusRoots,
  staleComponentIds,
} from "@/lib/utils/account-code-status";
import {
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
  // The components the account runs an older build of.
  staleComponents: string[];
  // Their roots the code lacks: their Invoke buttons are disabled.
  missingRoots: string[];
};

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
    upgradeRoot: UPGRADE_PROCEDURE_ROOT,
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
      staleComponents: [],
      missingRoots: [],
    };
  }
  const missingRoots = missing.filter(
    (root) => root !== UPGRADE_PROCEDURE_ROOT,
  );
  return {
    checked: true,
    upgradable:
      !missing.includes(UPGRADE_PROCEDURE_ROOT) &&
      !account.components.includes("auth-network-account") &&
      isAuthorized(account) &&
      supportsAccountUpgrades(networkId),
    staleComponents: staleComponentIds({ componentScripts, missingRoots }),
    missingRoots,
  };
};

export default useAccountCodeStatus;
