import { useSyncState } from "@miden-sdk/react";
import { useEffect, useRef, useState } from "react";
import useDocumentVisible from "@/hooks/use-document-visible";
import useNetwork from "@/hooks/use-network";
import {
  createNodeWatch,
  type NodeStatus,
  shouldWatchNode,
} from "@/lib/utils/node-status";
import { clientPingNode } from "@/lib/web-client";

// Whether the network's node can be reached, from the outcome of the client's
// syncs (the provider's auto-sync, every 5 s) and a status call when one
// fails: see lib/utils/node-status.ts. A sync's outcome is read when it ends:
// the SDK clears `error` when a sync starts and sets it when one fails. While
// the tab is hidden the syncs are paused and the status stays as it was: one
// that ends then (the browser may have cut its request) isn't counted.
const useNodeStatus = ({ switching }: { switching: boolean }) => {
  const { isSyncing, error } = useSyncState();
  const { networkId } = useNetwork();
  const visible = useDocumentVisible();
  const watched = shouldWatchNode({ networkId, switching });
  const [status, setStatus] = useState<NodeStatus>("ok");
  const watch = useRef<ReturnType<typeof createNodeWatch>>(null);
  useEffect(() => {
    if (!watched) {
      return;
    }
    const nodeWatch = createNodeWatch({
      pingNode: () => clientPingNode(networkId),
      onChange: setStatus,
    });
    watch.current = nodeWatch;
    return () => {
      nodeWatch.stop();
      watch.current = null;
      setStatus("ok");
    };
  }, [watched, networkId]);
  const wasSyncing = useRef(isSyncing);
  useEffect(() => {
    const syncEnded = wasSyncing.current && !isSyncing;
    wasSyncing.current = isSyncing;
    if (syncEnded && visible) {
      watch.current?.syncEnded(error ? "failed" : "synced");
    }
  }, [isSyncing, error, visible]);
  return status;
};

export default useNodeStatus;
