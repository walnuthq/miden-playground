import type { NetworkId } from "@/lib/types/network";

// Whether the network badge says the node can't be reached. SDK-free, for its
// unit tests: `useNodeStatus` (hooks/use-node-status.ts) feeds it the outcome
// of each of the client's syncs.
//
// A failed sync alone doesn't tell: it can fail on a local error (the store).
// So it's confirmed by a status call to the node, made only then: nothing is
// polled while the syncs succeed. A sync that fails while the node answers
// shows nothing, as the badge only speaks about the node.

export type NodeStatus = "ok" | "unreachable";

export type SyncOutcome = "synced" | "failed";

// Follows one network's node, from "ok". `pingNode` rejects when the node
// doesn't answer; `onChange` is called when the status changes.
export const createNodeWatch = ({
  pingNode,
  onChange,
}: {
  pingNode: () => Promise<void>;
  onChange: (status: NodeStatus) => void;
}) => {
  let status: NodeStatus = "ok";
  // The status call in flight, if its answer still counts. One at a time, and
  // a later failed sync doesn't replace it: a call can hang for 10 s (the
  // SDK's deadline) and syncs are 5 s apart, so none would ever be heard.
  let pending: symbol | null = null;
  const update = (next: NodeStatus) => {
    if (next !== status) {
      status = next;
      onChange(next);
    }
  };
  const confirm = async () => {
    const call = Symbol("status call");
    pending = call;
    const next = await pingNode().then(
      () => "ok" as const,
      () => "unreachable" as const,
    );
    if (pending === call) {
      pending = null;
      update(next);
    }
  };
  return {
    syncEnded: (outcome: SyncOutcome) => {
      if (outcome === "synced") {
        pending = null;
        update("ok");
      } else if (pending === null) {
        confirm();
      }
    },
    stop: () => {
      pending = null;
    },
  };
};

// Whether the node is watched at all. Not on "mmck": the sandbox has no node,
// and its syncs run against the chain in the client. Not while the tab is
// hidden: nobody reads the badge. Not during a workspace switch: the client is
// being replaced, and its errors are expected.
export const nodeStatusWatched = ({
  networkId,
  visible,
  switching,
}: {
  networkId: NetworkId;
  visible: boolean;
  switching: boolean;
}) => networkId !== "mmck" && visible && !switching;
