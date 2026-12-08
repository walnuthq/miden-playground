import { useMiden } from "@miden-sdk/react";
import { useEffect, useSyncExternalStore } from "react";
import useGlobalContext from "@/components/global-context/hook";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import { trackWorkspaceWork } from "@/lib/utils/workspace-guard";

// The accounts a MockChain tutorial starts with, built by the Playground once
// the tutorial's workspace is open: a mock chain is created empty, and a
// tutorial's `starter` runs before the switch, without a client. Tutorial 1
// gets its MDN Faucet here.
//
// A run is keyed by `tutorialRunId` and kept outside React: every step mounts
// its own hook, and the setup has to outlive them. It's tracked as workspace
// work, so a switch or a save waits for its end (lib/utils/workspace-guard.ts):
// the store and the chain are never cut between two of its transactions.

const MDN_FAUCET = "MDN Faucet";

// The runs being set up, and those whose setup failed, until retried. A run
// that ended isn't kept: a setup interrupted by a reload, or resumed from a
// snapshot taken before its account reached the app state, runs again.
const running = new Set<string>();
const failed = new Set<string>();
const listeners = new Set<() => void>();

const setFailed = (runId: string, value: boolean) => {
  if (value) {
    failed.add(runId);
  } else {
    failed.delete(runId);
  }
  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const useTutorialSetup = () => {
  const { networkId } = useNetwork();
  const { client } = useMiden();
  const { nextState, tutorialRunId } = useGlobalContext();
  const { faucets, newFaucet } = useAccounts();
  const hasFailed = useSyncExternalStore(subscribe, () =>
    failed.has(tutorialRunId),
  );
  const faucet = faucets.find(({ name }) => name === MDN_FAUCET);
  // Not during the import that opens the workspace: the store is being
  // replaced, and the accounts are still the previous workspace's.
  const workspaceReady = nextState === null && networkId === "mmck" && !!client;
  useEffect(() => {
    // The live sets, not what this render saw: several steps' components run
    // this hook.
    if (
      !workspaceReady ||
      faucet ||
      hasFailed ||
      running.has(tutorialRunId) ||
      failed.has(tutorialRunId)
    ) {
      return;
    }
    running.add(tutorialRunId);
    // The faucet the app state has, or a new one: `newFaucet` commits it in a
    // block of its own, and that transaction isn't recorded in the app state,
    // so the Transactions page starts empty.
    trackWorkspaceWork(
      newFaucet({
        name: MDN_FAUCET,
        storageMode: "public",
        tokenSymbol: "MDN",
        decimals: 6,
        maxSupply: 100000000000000000n,
      }),
    )
      .catch((error) => {
        console.error("ERROR: tutorial setup", error);
        setFailed(tutorialRunId, true);
      })
      .finally(() => {
        running.delete(tutorialRunId);
      });
  }, [workspaceReady, faucet, hasFailed, tutorialRunId, newFaucet]);
  return {
    faucet,
    // The tutorial's accounts exist: its first step can be left.
    ready: !!faucet,
    failed: hasFailed,
    retry: () => setFailed(tutorialRunId, false),
  };
};

export default useTutorialSetup;
