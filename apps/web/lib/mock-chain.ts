// The MockChain sandbox ("mmck"): the app's client is a mock client, whose
// chain runs in the browser (spec/mockchain-sandbox.md). This module imports
// nothing from the SDK at run time: `lib/miden-client.ts` installs the factory.
import type {
  MockWasmWebClient,
  TransactionFilter,
  TransactionRecord,
} from "@miden-sdk/miden-sdk";

// What `networks.mmck` gives MidenProvider as its `rpcUrl`. The React SDK
// can't take a client: it always calls `WasmWebClient.createClient(rpcUrl, …)`,
// and passes a value it doesn't know through. That static is replaced
// (`mockAwareCreateClient`) to build a mock client for this one.
export const MOCK_RPC_URL = "mock";

// The chain and its note transport node, as the client serializes them. They
// live in the client's memory, not in its IndexedDB store (`mock_client_db`),
// and `exportStore()` leaves them out.
export type MockChainDump = { chain: Uint8Array; transport: Uint8Array };

export type MockChainStorage = {
  load: () => Promise<MockChainDump | undefined>;
  save: (dump: MockChainDump) => Promise<unknown>;
  clear: () => Promise<unknown>;
};

// Not a client store, so never named `MidenClientDB_…`: `clearMidenStorage()`,
// which runs before every store import, deletes those (any database with
// "miden" in its name before SDK 0.19.0, hence this one's name).
const DB_NAME = "PlaygroundMockChain";
const STORE = "chain";
const KEY = "current";

const withStore = async <T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
) => {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
};

// Where the chain is kept across reloads, next to the client's store.
export const mockChainStorage: MockChainStorage = {
  load: () =>
    withStore<MockChainDump | undefined>("readonly", (store) => store.get(KEY)),
  save: (dump) => withStore("readwrite", (store) => store.put(dump, KEY)),
  clear: () => withStore("readwrite", (store) => store.delete(KEY)),
};

export const deleteMockChain = async () => {
  if (typeof indexedDB === "undefined") {
    return;
  }
  await mockChainStorage.clear();
};

// The mock client's members the SDK's typings leave out.
type MockClient = MockWasmWebClient & {
  usesMockChain?: () => boolean | Promise<boolean>;
  worker?: Worker | null;
  // The wasm client under the JS wrapper.
  getWasmWebClient: () => Promise<
    Serializable & {
      proveBlock: () => Promise<unknown>;
      createMockClient: (
        seed: Uint8Array | null,
        chain: Uint8Array | null,
        transport: Uint8Array | null,
      ) => Promise<unknown>;
    }
  >;
};

// The client as a mock client, or null when it runs on a real network.
// Awaited: the mock client's wrapper answers a boolean, but every other client
// forwards the call to its WASM client, which answers a Promise (truthy even
// for `false`).
export const asMockClient = async (
  client: unknown,
): Promise<MockWasmWebClient | null> =>
  (await (client as MockClient | null)?.usesMockChain?.()) === true
    ? (client as MockWasmWebClient)
    : null;

type Serializable = Pick<
  MockWasmWebClient,
  "serializeMockChain" | "serializeMockNoteTransportNode"
>;

export const dumpMockChain = async (
  client: Serializable,
): Promise<MockChainDump> => ({
  chain: await client.serializeMockChain(),
  transport: await client.serializeMockNoteTransportNode(),
});

export const saveMockChain = async (
  client: Serializable,
  storage: MockChainStorage = mockChainStorage,
) => storage.save(await dumpMockChain(client));

// Replaces the wasm client's chain in place, with a new one when `dump` is
// null. `createMockClient` is an internal of the SDK, which its own worker
// calls on every sync.
const replaceChain = (
  wasmWebClient: Awaited<ReturnType<MockClient["getWasmWebClient"]>>,
  dump: MockChainDump | null,
) =>
  wasmWebClient.createMockClient(
    null,
    dump?.chain ?? null,
    dump?.transport ?? null,
  );

// Runs `run` while it holds the lock the SDK's syncs take.
export type UnderSyncLock = (run: () => Promise<void>) => Promise<void>;

// The SDK's `withSyncLock` on the store named `dbId`. Each run gets an id of
// its own: the SDK makes concurrent calls with the same one share a single run,
// so one of two blocks would never be proven.
export const syncLockOf =
  (
    withSyncLock: (
      dbId: string,
      methodId: string,
      run: () => Promise<void>,
    ) => Promise<void>,
    dbId: string,
  ): UnderSyncLock =>
  (run) =>
    withSyncLock(dbId, `playground:${crypto.randomUUID()}`, run);

// Puts the submitted transactions in a block (nothing else produces one) and
// keeps the chain for the next page load. The caller syncs.
//
// Both under the lock the SDK's syncs take, so each sees the chain before the
// block, or once it's saved. One in between writes the block to the store, and
// a reload before the save then loads a store ahead of its chain, which panics
// the client on every load (`ForestOutOfBounds`).
//
// As in `importMockStore`, nothing under the lock may go through the client's
// call queue: the wasm client is called directly. The proof and the dumps don't
// borrow it, so they can run beside a call that does. Nor may anything under it
// take the React SDK's `runExclusive`, whose holder may be waiting for a sync.
// The lock isn't reentrant: the caller must not hold it.
//
// A chain that can't be saved (a full disk) must not keep its block either: the
// next sync would write it to the store. Putting the chain back does borrow the
// client: beside a call that borrows it too, it can fail, and is then logged.
export const proveMockBlock = async (
  client: MockWasmWebClient,
  underSyncLock: UnderSyncLock,
  storage: MockChainStorage = mockChainStorage,
) =>
  underSyncLock(async () => {
    const wasmWebClient = await (client as MockClient).getWasmWebClient();
    const before = await dumpMockChain(wasmWebClient);
    await wasmWebClient.proveBlock();
    try {
      await saveMockChain(wasmWebClient, storage);
    } catch (error) {
      // The block is taken back before a sync can write it to the store: the
      // client gets the chain it had, where the block's transactions wait
      // for the next one. The caller gets the save's error either way.
      await replaceChain(wasmWebClient, before).catch((restoreError) =>
        console.error("ERROR: proveMockBlock restore", restoreError),
      );
      throw error;
    }
  });

// Imports a store under the live client and replaces its chain in place, with
// the one the store was synced with, or a new one when `dump` is null, which
// writes its genesis to the store.
//
// `underSyncLock` holds the lock the SDK's syncs take, so each runs before the
// swap or after it: one in between reads a store ahead of its chain, which
// panics the client (`ForestOutOfBounds`). For the same reason a failed import
// leaves an empty store and a new chain (`resetStore`) before it releases the
// lock, whatever the caller does next.
//
// Nothing under the lock may go through the client's call queue, which a sync
// waiting for the lock holds: the chain is read from the wasm client. It's
// saved there too, right after the store: a reload between the two would load
// the new store with the old chain. The two are separate databases, so that
// window is short, not closed.
export const importMockStore = async ({
  client,
  importStore,
  resetStore,
  dump,
  underSyncLock,
  storage = mockChainStorage,
}: {
  client: MockWasmWebClient;
  importStore: () => Promise<unknown>;
  resetStore: () => Promise<unknown>;
  dump: MockChainDump | null;
  underSyncLock: UnderSyncLock;
  storage?: MockChainStorage;
}) => {
  const wasmWebClient = await (client as MockClient).getWasmWebClient();
  const startChain = async (chain: MockChainDump | null) => {
    await replaceChain(wasmWebClient, chain);
    await saveMockChain(wasmWebClient, storage);
  };
  await underSyncLock(async () => {
    try {
      await importStore();
      await startChain(dump);
    } catch (error) {
      try {
        await resetStore();
        await startChain(null);
      } catch (resetError) {
        console.error("ERROR: importMockStore reset", resetError);
      }
      throw error;
    }
  });
};

// One tab at a time runs the MockChain sandbox: the chain is in the memory of
// the tab's client, over a store every tab shares (`mock_client_db`). A second
// tab would load the same saved chain, and the first block either proves puts
// the shared store ahead of the other's chain, whose syncs then fail.
// Resolves with what releases the sandbox, or null when another tab has it.
export type MockChainLock = () => Promise<(() => void) | null>;

const LOCK_NAME = "playground-mock-chain";
// A reload asks while the page it replaces may still hold the lock.
const LOCK_TIMEOUT_MS = 1000;

export const MOCK_CHAIN_BUSY_MESSAGE =
  "the MockChain sandbox is open in another tab";

// Asks for the Web Lock, which the browser releases with the tab. Resolves
// with its release once it's granted, or null when it isn't.
const holdLock = (locks: LockManager, options: LockOptions) =>
  new Promise<(() => void) | null>((resolve) => {
    locks
      .request(LOCK_NAME, options, (lock) => {
        if (!lock) {
          resolve(null);
          return;
        }
        // Held until the returned promise settles.
        return new Promise<void>((release) => resolve(release));
      })
      .catch(() => resolve(null));
  });

// The sandbox's hold is exclusive, between sandboxes only: the Simulate tab's
// mock client has a store of its own (`mock_simulation_db`) and takes no lock.
// Without the API (an old browser) nothing is checked.
export const mockChainTabLock: MockChainLock = async () => {
  const locks = globalThis.navigator?.locks;
  if (!locks) {
    return () => {};
  }
  return (
    (await holdLock(locks, { ifAvailable: true })) ??
    holdLock(locks, { signal: AbortSignal.timeout(LOCK_TIMEOUT_MS) })
  );
};

// The tab's hold on the sandbox while its client is a mock client. One for
// the tab, not one per client: React's StrictMode and a restart create
// clients in a row.
let held: ReturnType<MockChainLock> | undefined;

const releaseMockChain = () => {
  held?.then((release) => release?.());
  held = undefined;
};

// Whether this tab's client is the sandbox's mock client (`mock_client_db` is
// then its store): its addresses read `mmck1…` (`accountAddress`).
export const tabRunsMockChain = () => held !== undefined;

// A mock client younger than this when its worker crashes crashed on startup.
export const STARTUP_CRASH_MS = 5000;

// What to do when the mock client's worker crashed: start another client on
// the saved chain, unless the crashed one was itself a restart that didn't
// survive its startup. Then the store, the chain or the app state is what
// crashes it, and restarting would loop.
export const crashAction = ({
  restarted,
  ageMs,
}: {
  restarted: boolean;
  ageMs: number;
}) => (restarted && ageMs < STARTUP_CRASH_MS ? "give-up" : "restart");

export type MockClientCrash = { action: ReturnType<typeof crashAction> };

const crashListeners = new Set<(crash: MockClientCrash) => void>();

// Called when the app's mock client crashed (see `mockAwareCreateClient`).
// Returns the unsubscribe.
export const onMockClientCrash = (
  listener: (crash: MockClientCrash) => void,
) => {
  crashListeners.add(listener);
  return () => {
    crashListeners.delete(listener);
  };
};

// Whether the next mock client replaces one that crashed.
let restarting = false;

// Stops watching the mock client the app last ran on.
let unwatch: (() => void) | undefined;

// A panic in the client's WASM on the page's thread: the page gets it as an
// uncaught trap ("RuntimeError: unreachable").
const isWasmTrap = (event: Event) =>
  (event as ErrorEvent).error instanceof WebAssembly.RuntimeError;

// Stops a mock client that crashed and tells the listeners. The mock RPC
// panics on an account its chain doesn't hold (`committed_account(…)
// .unwrap()`, miden-client 0.17.5 `test_utils/mock.rs:748`): in the client's
// worker for a call that runs there (a sync, a transaction), on the page's
// thread for the others (`importAccountById`). Before SDK 0.18.1 it never
// settled the call, nor any after it; since then it rejects a worker's ("WebClient
// worker failed"). `terminate()` rejects whatever still waits ("WebClient
// terminated").
// `client.worker` isn't in the SDK's typings.
const watchForCrash = (
  client: MockWasmWebClient,
  page: EventTarget,
  now: () => number,
  restarted: boolean,
) => {
  const worker = (client as MockClient).worker;
  const createdAt = now();
  const onWorkerError = () => crashed();
  const onPageError = (event: Event) => {
    if (isWasmTrap(event)) {
      crashed();
    }
  };
  const stop = () => {
    worker?.removeEventListener("error", onWorkerError);
    page.removeEventListener("error", onPageError);
  };
  const crashed = () => {
    stop();
    unwatch = undefined;
    try {
      client.terminate();
    } catch {
      // Already terminated.
    }
    const action = crashAction({ restarted, ageMs: now() - createdAt });
    restarting = action === "restart";
    for (const listener of crashListeners) {
      listener({ action });
    }
  };
  worker?.addEventListener("error", onWorkerError);
  page.addEventListener("error", onPageError);
  return stop;
};

// Newest first within an account: each record before the one whose final state
// it started from.
const newestFirst = (records: TransactionRecord[]) => {
  const left = [...records];
  const sorted: TransactionRecord[] = [];
  while (left.length > 0) {
    const newest = left.findIndex((record) =>
      left.every(
        (other) =>
          other === record ||
          other.initAccountState().toHex() !==
            record.finalAccountState().toHex(),
      ),
    );
    sorted.push(...left.splice(Math.max(newest, 0), 1));
  }
  return sorted;
};

// Discards the transactions a page load cut between their execution and the
// save of their block. The saved chain never saw them, and the store keeps
// them pending, with their accounts ahead of the chain: left there, such an
// account's next transaction panics the client (`cannot transition to any of
// the remaining states`). A discard gives the account its state back, and its
// input notes theirs.
//
// A store without a pending transaction is left alone. With one, a sync first:
// a block saved but not yet read commits its transactions. Then a block, for
// one the saved chain holds in no block (a project saved after a save that
// failed): discarded from the store only, it would come back with the next
// block. Not the block before the sync: on a store already ahead of its chain,
// it would hide the crash behind a chain the store never matches.
//
// What is still pending then isn't on the chain, since nothing else uses the
// client yet. The newest goes first: the store's undo of an older transaction
// leaves what only a newer one changed.
const discardLostTransactions = async (
  client: MockWasmWebClient,
  uncommitted: () => TransactionFilter,
  underSyncLock: UnderSyncLock,
  storage: MockChainStorage,
) => {
  // A wasm object is consumed by the call it's passed to: a filter per call.
  const pending = () => client.getTransactions(uncommitted());
  if ((await pending()).length === 0) {
    return;
  }
  await client.syncState();
  if ((await pending()).length === 0) {
    return;
  }
  await proveMockBlock(client, underSyncLock, storage);
  await client.syncState();
  const lost = newestFirst(await pending());
  for (const record of lost) {
    await client.discardPendingTransaction(record.id());
  }
  if (lost.length > 0) {
    console.warn(
      `MockChain: discarded ${lost.length} transaction(s) cut by a page load before their block was saved.`,
    );
  }
};

// `WasmWebClient.createClient` with a mock client for `MOCK_RPC_URL`: on the
// chain saved by the last page load, or on a new one, saved at once.
// `uncommitted` builds the SDK's filter for the pending transactions.
export const mockAwareCreateClient =
  <Args extends unknown[], Client>({
    createClient,
    createMockClient,
    uncommitted,
    underSyncLock,
    storage = mockChainStorage,
    lock = mockChainTabLock,
    page = globalThis,
    now = Date.now,
  }: {
    createClient: (
      rpcUrl: string | undefined,
      ...rest: Args
    ) => Promise<Client>;
    createMockClient: (
      chain?: Uint8Array,
      transport?: Uint8Array,
    ) => Promise<MockWasmWebClient>;
    uncommitted: () => TransactionFilter;
    underSyncLock: UnderSyncLock;
    storage?: MockChainStorage;
    lock?: MockChainLock;
    // Where an uncaught error of the page is reported.
    page?: EventTarget;
    now?: () => number;
  }) =>
  async (
    rpcUrl: string | undefined,
    ...rest: Args
  ): Promise<Client | MockWasmWebClient> => {
    // The SDK's provider creates a client per network switch and never stops
    // the one it replaces: a crash is the mock client's only while it's the
    // app's client.
    unwatch?.();
    unwatch = undefined;
    if (rpcUrl !== MOCK_RPC_URL) {
      releaseMockChain();
      return createClient(rpcUrl, ...rest);
    }
    const restarted = restarting;
    restarting = false;
    held ??= lock();
    if (!(await held)) {
      held = undefined;
      throw new Error(MOCK_CHAIN_BUSY_MESSAGE);
    }
    const dump = await storage.load();
    let client: MockWasmWebClient;
    try {
      client = await createMockClient(dump?.chain, dump?.transport);
    } catch (error) {
      if (!dump) {
        throw error;
      }
      // Most likely written by another SDK version. A new chain wouldn't do:
      // the store and the app state are ahead of it.
      throw new Error(
        `the saved MockChain couldn't be loaded (${error instanceof Error ? error.message : String(error)})`,
      );
    }
    if (!dump) {
      await saveMockChain(client, storage);
    }
    unwatch = watchForCrash(client, page, now, restarted);
    // Not fatal: only the accounts of those transactions can't be used.
    await discardLostTransactions(
      client,
      uncommitted,
      underSyncLock,
      storage,
    ).catch((error) => console.error("ERROR: discardLostTransactions", error));
    return client;
  };
