import { useSyncState } from "@miden-sdk/react";
import { useEffect, useRef, useState } from "react";
import useDocumentVisible from "@/hooks/use-document-visible";
import useNetwork from "@/hooks/use-network";
import {
  failedSyncsAfter,
  nodeStatus,
  nodeStatusWatched,
} from "@/lib/utils/node-status";

// Whether the network's node can be reached, from the outcome of the client's
// syncs (the provider's auto-sync, every 5 s): see lib/utils/node-status.ts.
// A sync's outcome is read when it ends: the SDK clears `error` when a sync
// starts and sets it when one fails, so `error` alone flickers between two
// failures. Makes no request of its own.
const useNodeStatus = ({ switching }: { switching: boolean }) => {
  const { isSyncing, error } = useSyncState();
  const { networkId } = useNetwork();
  const visible = useDocumentVisible();
  const watched = nodeStatusWatched({ networkId, visible, switching });
  const [failedSyncs, setFailedSyncs] = useState(0);
  const wasSyncing = useRef(isSyncing);
  useEffect(() => {
    const syncEnded = wasSyncing.current && !isSyncing;
    wasSyncing.current = isSyncing;
    if (!watched) {
      // Counted afresh once watched again: a sync's failure before a switch,
      // or before the tab was hidden, isn't this node's state now.
      setFailedSyncs(0);
    } else if (syncEnded) {
      setFailedSyncs((previous) =>
        failedSyncsAfter(previous, error ? "failed" : "synced"),
      );
    }
  }, [isSyncing, error, watched]);
  return watched ? nodeStatus(failedSyncs) : "ok";
};

export default useNodeStatus;
