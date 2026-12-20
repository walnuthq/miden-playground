import {
  MidenClient,
  MockWasmWebClient,
  TransactionFilter,
  WasmWebClient,
} from "@miden-sdk/miden-sdk";
import { WalletAdapterNetwork } from "@miden-sdk/miden-wallet-adapter";
import {
  DEVNET_NOTE_TRANSPORT_URL,
  DEVNET_RPC_URL,
  LOCAL_RPC_URL,
  MAINNET_NOTE_TRANSPORT_URL,
  MAINNET_RPC_URL,
  TESTNET_NOTE_TRANSPORT_URL,
  TESTNET_RPC_URL,
} from "@/lib/constants";
import { MOCK_RPC_URL, mockAwareCreateClient } from "@/lib/mock-chain";
import { underMockSyncLock } from "@/lib/mock-sync-lock";
import type { NetworkId } from "@/lib/types/network";

// Dev server only: "auto" picks the classic worker on Safari/WebKit, and in dev
// the node polyfills plugin prepends `import` statements to every module, that
// worker included, so it fails to run ("the worker script failed to run") and
// the client never starts. The build bundles the worker without them, and
// "auto" works there. `workerMode` is missing from the SDK's types.
if (import.meta.env.DEV) {
  (WasmWebClient as unknown as { workerMode: string }).workerMode = "module";
}

// The React SDK's MidenProvider takes no client: it builds its own with this
// static. Replaced so that the MockChain's sentinel URL gets a mock client
// (`lib/mock-chain.ts`); every other URL goes to the SDK's.
const sdkCreateClient = WasmWebClient.createClient.bind(WasmWebClient);
(
  WasmWebClient as unknown as {
    createClient: (
      ...args: Parameters<typeof sdkCreateClient>
    ) => Promise<WasmWebClient>;
  }
).createClient = mockAwareCreateClient({
  createClient: sdkCreateClient,
  createMockClient: (chain, transport) =>
    MockWasmWebClient.createClient(chain, transport),
  uncommitted: () => TransactionFilter.uncommitted(),
  underSyncLock: underMockSyncLock,
});

export const networks = {
  mm: "mainnet",
  mtst: "testnet",
  mdev: "devnet",
  mlcl: "local",
  mmck: MOCK_RPC_URL,
} as const;

export const provers = {
  mm: "mainnet",
  mtst: "testnet",
  mdev: "devnet",
  mlcl: "local",
  // None: the mock client then uses its own, which doesn't prove (a
  // transaction takes well under a second). With "local" the React SDK hands
  // it a local prover, and it generates a real proof.
  mmck: undefined,
} as const;

export const rpcUrls = {
  mm: MAINNET_RPC_URL,
  mtst: TESTNET_RPC_URL,
  mdev: DEVNET_RPC_URL,
  mlcl: LOCAL_RPC_URL,
  mmck: LOCAL_RPC_URL,
} as const;

// Full URLs: `MidenClient.create` takes the network's name here too, but the
// React SDK's MidenProvider hands this to the client as it is.
export const noteTransportUrls = {
  mm: MAINNET_NOTE_TRANSPORT_URL,
  mtst: TESTNET_NOTE_TRANSPORT_URL,
  mdev: DEVNET_NOTE_TRANSPORT_URL,
  mlcl: undefined,
  mmck: undefined,
} as const;

// The network whose bech32 prefix the React SDK's address helpers use
// (`normalizeAccountId`). Without it the SDK guesses from the RPC URL's text.
// Local and MockChain have no value here: a local node reads `mdev` from its
// URL, and MockChain addresses come from `accountAddress` (`lib/web-client.ts`).
export const addressNetworks = {
  mm: "mainnet",
  mtst: "testnet",
  mdev: "devnet",
  mlcl: undefined,
  mmck: undefined,
} as const;

// The network Bread Wallet connects to.
export const walletAdapterNetworks = {
  mm: WalletAdapterNetwork.Mainnet,
  mtst: WalletAdapterNetwork.Testnet,
  mdev: WalletAdapterNetwork.Devnet,
  mlcl: WalletAdapterNetwork.Localnet,
  mmck: WalletAdapterNetwork.Localnet,
} as const;

const createMidenClient = (networkId: NetworkId) =>
  MidenClient.create({
    rpcUrl: networks[networkId],
    noteTransportUrl: noteTransportUrls[networkId],
    proverUrl: provers[networkId],
  });

export default createMidenClient;
