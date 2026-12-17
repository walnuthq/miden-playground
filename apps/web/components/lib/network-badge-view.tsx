import { Badge } from "@workspace/ui/components/badge";
import { Spinner } from "@workspace/ui/components/spinner";
import { CircleDot, TriangleAlert } from "lucide-react";
import { type NetworkId, networks } from "@/lib/types/network";

const variants = {
  mm: "default",
  mtst: "outline",
  mdev: "secondary",
  mlcl: "destructive",
  mmck: "default",
} as const;

// The icon's text for screen readers when the node can't be reached: on a
// phone the badge has no height, and the icon is the whole signal.
export const NODE_UNREACHABLE_LABEL = "Can't reach the node";

// The network and its sync height, with a spinner while syncing. The app shell
// shows it without a height before the SDK loads and while the Miden client
// initializes: this module stays SDK-free (NetworkBadge, the container, uses
// the client's hooks).
//
// `unreachable`: the node doesn't answer (useNodeStatus). The name and height
// stay where they are (the e2e specs wait on `#N`), the icon and the title
// change, and the spinner gives way to the icon: a sync that hangs would hide
// it for 10 s at a time.
export const NetworkBadgeView = ({
  networkId,
  syncHeight,
  syncing,
  unreachable = false,
}: {
  networkId: NetworkId;
  syncHeight?: number;
  syncing: boolean;
  unreachable?: boolean;
}) => {
  const network = networks[networkId];
  const title = unreachable
    ? // No height (0) before the first sync, when the node was already down.
      `Can't reach ${network}'s node.${syncHeight ? ` Last synced block: #${syncHeight}.` : ""}`
    : syncHeight === undefined
      ? `Syncing ${network}`
      : `${network} | #${syncHeight}`;
  return (
    <Badge variant={variants[networkId]} className="h-8" title={title}>
      {/* The block height doesn't fit a phone's header. */}
      <span>
        {network}
        {syncHeight !== undefined && (
          <span className="hidden sm:inline"> |</span>
        )}
      </span>
      {syncHeight !== undefined && (
        <pre className="hidden sm:block">#{syncHeight}</pre>
      )}
      {unreachable ? (
        <>
          <TriangleAlert aria-hidden />
          <span className="sr-only">{NODE_UNREACHABLE_LABEL}</span>
        </>
      ) : syncing ? (
        <Spinner />
      ) : (
        <CircleDot />
      )}
    </Badge>
  );
};
