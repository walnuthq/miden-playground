import type { NetworkId } from "@/lib/types/network";

// Whether the network badge says the node can't be reached. SDK-free, for its
// unit tests: `useNodeStatus` (hooks/use-node-status.ts) feeds it the outcome
// of each of the client's syncs.
//
// The signal is the sync's own failure: `RpcClient.getStatus()` would tell a
// node outage from a local one, but on SDK 0.19.0 the Testnet node refuses it
// ("accept header validation failed", no genesis commitment). So a sync that
// fails for another reason (the store) reads as unreachable too, and the
// badge's wording doesn't claim more than "can't sync".

export type NodeStatus = "ok" | "unreachable";

export type SyncOutcome = "synced" | "failed";

// One failed sync is a blip (a Testnet deploy, a dropped request): the badge
// changes after two in a row, ~5 to 10 s at the provider's auto-sync interval.
export const FAILED_SYNCS_TO_UNREACHABLE = 2;

// Failed syncs in a row, after one more outcome: the first success resets it.
export const failedSyncsAfter = (failedSyncs: number, outcome: SyncOutcome) =>
  outcome === "failed" ? failedSyncs + 1 : 0;

// Whether failed syncs count at all. Not on "mmck": the sandbox has no node,
// and its syncs run against the chain in the client. Not while the tab is
// hidden: the auto-sync is paused. Not during a workspace switch: the client
// is being replaced, and its errors are expected.
export const nodeStatusWatched = ({
  networkId,
  visible,
  switching,
}: {
  networkId: NetworkId;
  visible: boolean;
  switching: boolean;
}) => networkId !== "mmck" && visible && !switching;

export const nodeStatus = (failedSyncs: number): NodeStatus =>
  failedSyncs >= FAILED_SYNCS_TO_UNREACHABLE ? "unreachable" : "ok";
