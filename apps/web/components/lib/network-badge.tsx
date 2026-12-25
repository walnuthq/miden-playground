import { useSyncState } from "@miden-sdk/react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useInterval } from "usehooks-ts";
import useGlobalContext from "@/components/global-context/hook";
import { NetworkBadgeView } from "@/components/lib/network-badge-view";
import useAppState from "@/hooks/use-app-state";
import useDocumentVisible from "@/hooks/use-document-visible";
import useExamples, { EXAMPLE_DEPLOY_FAILED_TOAST } from "@/hooks/use-examples";
import useNetwork from "@/hooks/use-network";
import useNodeStatus from "@/hooks/use-node-status";
import { useImportProjectLinkAccounts } from "@/hooks/use-project-link";
import { deletedRustProjects } from "@/lib/utils/project";
import { takeWorkspaceReset } from "@/lib/utils/rust-state";
import { workspaceLeft } from "@/lib/utils/workspace-guard";

let callingPopState = false;
// The workspace run whose example account is being deployed, or failed to be:
// a failed deploy isn't tried again until the user asks (its toast's Retry), as
// each attempt asks the faucet for funds. A switch doesn't wait for it: nothing
// can cancel a deploy, it can take minutes, and it can't write to the next
// workspace anyway (see GlobalContextProvider).
let deployingWorkspaceRun: number | null = null;

// The live network badge: `NetworkBadgeView` (SDK-free, the app shell's too)
// with the client's sync state and whether the node answers, and the
// app's own sync loop.
const NetworkBadge = () => {
  const { syncHeight, isSyncing } = useSyncState();
  const { networkId } = useNetwork();
  const {
    accounts,
    syncingState,
    submittingTransaction,
    nextState,
    workspaceRun,
    tutorialProgress,
  } = useGlobalContext();
  const switching = nextState !== null;
  const { syncState, popState, pushState, freshSandboxState, sandboxStarter } =
    useAppState();
  // The persisted workspace held a Rust script (lib/utils/rust-state.ts): it
  // becomes a new sandbox on its network, store and mock chain included,
  // without a word. Its saved tutorials holding one are deleted meanwhile,
  // and their progress with them.
  useEffect(() => {
    if (!takeWorkspaceReset()) {
      return;
    }
    const resetWorkspace = async () => {
      const [starter, deleted] = await Promise.all([
        sandboxStarter(networkId),
        deletedRustProjects(),
      ]);
      pushState(
        freshSandboxState(networkId, {
          starter,
          tutorialProgress: Object.fromEntries(
            Object.entries(tutorialProgress).filter(
              ([id]) =>
                !deleted.some(
                  (project) => project.kind === "tutorial" && project.id === id,
                ),
            ),
          ),
        }),
      );
    };
    resetWorkspace().catch((error) =>
      console.error("ERROR: resetWorkspace", error),
    );
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on mount only.
  }, []);
  const { exampleId, exampleScript, loadExample } = useExamples();
  // The account deployed with the example's script.
  const exampleAccount = exampleScript
    ? accounts.find(({ components }) => components.includes(exampleScript.id))
    : undefined;
  // Not while the tab is hidden: it would keep querying the node and the note
  // transport for nobody. It ticks again within 2.5 s of the tab showing.
  const visible = useDocumentVisible();
  const useIntervalTriggered =
    visible &&
    !isSyncing &&
    !syncingState &&
    !submittingTransaction &&
    // The store is about to be replaced, and its accounts with it.
    !switching;
  useInterval(
    () => {
      // console.log("SYNCING...");
      syncState();
      // console.log("SYNCING DONE");
    },
    useIntervalTriggered ? 2500 : null,
  );
  // A transaction's notes and its account's consumable ones reach the app
  // state by a sync. The interval above starts over when a transaction ends,
  // and each time the client syncs: left to it, a note shows 2.5 to 5 s after
  // the transaction that made it, which on the MockChain, where the block is
  // proven at once, is longer than the transaction. So one sync is owed after
  // each `submittingTransaction` period (a transaction the app submits, a
  // deploy, a guardian call), and runs as soon as the loop may. On a real
  // network it comes before the block, and costs one tick's work.
  const syncOwed = useRef(false);
  useEffect(() => {
    if (submittingTransaction) {
      syncOwed.current = true;
    }
  }, [submittingTransaction]);
  useEffect(() => {
    if (useIntervalTriggered && syncOwed.current) {
      syncOwed.current = false;
      syncState();
    }
  });
  useEffect(() => {
    const callPopState = async () => {
      callingPopState = true;
      try {
        // Every outcome of an import clears the state it was queued with, so
        // this doesn't run again for the same one.
        await popState();
      } catch (error) {
        console.error("ERROR: popState", error);
      } finally {
        callingPopState = false;
      }
    };
    if (!syncingState && !callingPopState) {
      callPopState();
    }
  }, [syncingState, popState]);
  // `workspaceRun` is what this runs on: its cleanup leaves the workspace.
  useEffect(
    () => () => {
      toast.dismiss(EXAMPLE_DEPLOY_FAILED_TOAST);
    },
    [workspaceRun],
  );
  useEffect(() => {
    const callLoadExample = async () => {
      deployingWorkspaceRun = workspaceRun;
      const abandoned = () => workspaceLeft(workspaceRun);
      const deployed = await loadExample(exampleId, abandoned, () => {
        if (!abandoned()) {
          callLoadExample();
        }
      });
      if (deployed && deployingWorkspaceRun === workspaceRun) {
        deployingWorkspaceRun = null;
      }
    };
    // Not while switching: `exampleId` is the workspace being left, and a
    // deploy started now would finish in the next one.
    if (
      exampleId &&
      !exampleAccount &&
      !switching &&
      deployingWorkspaceRun !== workspaceRun
    ) {
      callLoadExample();
    }
  }, [exampleId, exampleAccount, switching, workspaceRun, loadExample]);
  useImportProjectLinkAccounts();
  const nodeStatus = useNodeStatus({ switching });
  return (
    <NetworkBadgeView
      networkId={networkId}
      syncHeight={syncHeight}
      syncing={isSyncing}
      unreachable={nodeStatus === "unreachable"}
    />
  );
};

export default NetworkBadge;
