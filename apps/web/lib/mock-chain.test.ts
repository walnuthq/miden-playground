import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type {
  MockWasmWebClient,
  TransactionFilter,
} from "@miden-sdk/miden-sdk";
import {
  asMockClient,
  crashAction,
  MOCK_CHAIN_BUSY_MESSAGE,
  MOCK_RPC_URL,
  type MockChainDump,
  type MockChainLock,
  type MockChainStorage,
  importMockStore,
  mockAwareCreateClient,
  mockChainTabLock,
  onMockClientCrash,
  proveMockBlock,
  STARTUP_CRASH_MS,
  syncLockOf,
  tabRunsMockChain,
} from "./mock-chain.ts";

const bytes = (...values: number[]) => new Uint8Array(values);

// A chain the fake client refuses, as the SDK refuses another version's.
const UNREADABLE = bytes(255);

// The SDK's filter for the transactions a store keeps pending.
const UNCOMMITTED = { filter: "uncommitted" } as unknown as TransactionFilter;

const memoryStorage = (initial?: MockChainDump) => {
  let dump = initial;
  const saved: MockChainDump[] = [];
  const storage: MockChainStorage = {
    load: async () => dump,
    save: async (next) => {
      dump = next;
      saved.push(next);
    },
    clear: async () => {
      dump = undefined;
    },
  };
  return { storage, saved };
};

// A transaction the store keeps pending: the block that has it, or will (never
// for one the chain lacks), and its account's state before and after it.
type Pending = { block: number; from?: string; to?: string };
const LOST = Number.POSITIVE_INFINITY;

// A mock client as far as this module uses one: its chain is a block count.
const fakeMockClient = (
  chain?: Uint8Array,
  transport?: Uint8Array,
  pending: Record<string, Pending> = {},
) => {
  let blocks = chain?.[0] ?? 0;
  const worker = new EventTarget();
  const state = { terminated: 0, syncs: 0, discarded: [] as string[] };
  const created: (Uint8Array | null)[][] = [];
  const stored = new Map(Object.entries(pending));
  const client = {
    usesMockChain: () => true,
    worker,
    syncState: async () => {
      state.syncs += 1;
      for (const [id, { block }] of stored) {
        if (block <= blocks) {
          stored.delete(id);
        }
      }
    },
    getTransactions: async (filter: unknown) => {
      assert.equal(filter, UNCOMMITTED);
      return [...stored].map(([id, { from, to }]) => ({
        id: () => id,
        initAccountState: () => ({ toHex: () => from ?? `before ${id}` }),
        finalAccountState: () => ({ toHex: () => to ?? `after ${id}` }),
      }));
    },
    discardPendingTransaction: async (id: string) => {
      state.discarded.push(id);
      return stored.delete(id);
    },
    serializeMockChain: async () => bytes(blocks),
    serializeMockNoteTransportNode: async () => transport ?? bytes(),
    proveBlock: async () => {
      blocks += 1;
    },
    terminate: () => {
      state.terminated += 1;
    },
    getWasmWebClient: async () => ({
      proveBlock: async () => {
        blocks += 1;
      },
      createMockClient: async (
        seed: Uint8Array | null,
        nextChain: Uint8Array | null,
        nextTransport: Uint8Array | null,
      ) => {
        if (nextChain?.[0] === UNREADABLE[0]) {
          throw new Error("unreadable chain");
        }
        created.push([seed, nextChain, nextTransport]);
        blocks = nextChain?.[0] ?? 0;
      },
      serializeMockChain: async () => bytes(blocks),
      serializeMockNoteTransportNode: async () => transport ?? bytes(),
    }),
  };
  return {
    client: client as unknown as MockWasmWebClient,
    worker,
    state,
    created,
  };
};

const factory = (
  storage: MockChainStorage,
  {
    now = () => 0,
    lock = async () => () => {},
    pending,
  }: {
    now?: () => number;
    lock?: MockChainLock;
    pending?: Record<string, Pending>;
  } = {},
) => {
  const page = new EventTarget();
  const clients: ReturnType<typeof fakeMockClient>[] = [];
  const createClient = mockAwareCreateClient({
    createClient: async (rpcUrl: string | undefined, transport?: string) => ({
      rpcUrl,
      transport,
    }),
    createMockClient: async (chain, transport) => {
      const fake = fakeMockClient(chain, transport, pending);
      clients.push(fake);
      return fake.client;
    },
    uncommitted: () => UNCOMMITTED,
    underSyncLock: fakeLock(),
    storage,
    lock,
    page,
    now,
  });
  return { createClient, clients, page };
};

describe("mockAwareCreateClient", () => {
  test("another URL goes to the SDK's factory, with its arguments", async () => {
    const { storage, saved } = memoryStorage();
    const { createClient, clients } = factory(storage);
    assert.deepEqual(await createClient("testnet", "https://transport"), {
      rpcUrl: "testnet",
      transport: "https://transport",
    });
    assert.deepEqual(await createClient(undefined), {
      rpcUrl: undefined,
      transport: undefined,
    });
    assert.equal(clients.length, 0);
    assert.equal(saved.length, 0);
  });

  test("a new chain is saved at once", async () => {
    const { storage, saved } = memoryStorage();
    const { createClient } = factory(storage);
    const client = await createClient(MOCK_RPC_URL);
    assert.notEqual(await asMockClient(client), null);
    assert.deepEqual(saved, [{ chain: bytes(0), transport: bytes() }]);
  });

  test("the saved chain is given back to the client", async () => {
    const { storage, saved } = memoryStorage({
      chain: bytes(4),
      transport: bytes(9),
    });
    const { createClient } = factory(storage);
    const client = await asMockClient(await createClient(MOCK_RPC_URL));
    assert.deepEqual(await client?.serializeMockChain(), bytes(4));
    assert.deepEqual(await client?.serializeMockNoteTransportNode(), bytes(9));
    assert.equal(saved.length, 0);
  });

  test("a saved chain the client refuses fails, and stays saved", async () => {
    const { storage } = memoryStorage({ chain: bytes(4), transport: bytes() });
    const createClient = mockAwareCreateClient({
      createClient: async () => null,
      createMockClient: async () => {
        throw new Error("unexpected end of input");
      },
      uncommitted: () => UNCOMMITTED,
      underSyncLock: fakeLock(),
      storage,
    });
    await assert.rejects(
      createClient(MOCK_RPC_URL),
      /saved MockChain couldn't be loaded \(unexpected end of input\)/,
    );
    assert.deepEqual((await storage.load())?.chain, bytes(4));
  });
});

// A reload between a transaction's execution and the save of its block: the
// store keeps it pending, with its account ahead of a chain that never saw it.
describe("transactions lost by a reload", () => {
  const saved = { chain: bytes(4), transport: bytes() };

  test("one that is in no block of the saved chain is discarded", async () => {
    const { storage } = memoryStorage(saved);
    const { createClient, clients } = factory(storage, {
      pending: { lost: { block: LOST } },
    });
    await createClient(MOCK_RPC_URL);
    assert.deepEqual(clients[0]?.state.discarded, ["lost"]);
  });

  // A reload between the save of a block and the sync that reads it.
  test("one whose block was saved is kept: the sync commits it", async () => {
    const { storage, saved: saves } = memoryStorage(saved);
    const { createClient, clients } = factory(storage, {
      pending: { saved: { block: 4 } },
    });
    await createClient(MOCK_RPC_URL);
    assert.deepEqual(clients[0]?.state.discarded, []);
    assert.equal(saves.length, 0);
  });

  // A project saved after a block that couldn't be: discarded from the store
  // only, the transaction would come back with the next block.
  test("one the saved chain holds, in no block yet, gets its block", async () => {
    const { storage, saved: saves } = memoryStorage(saved);
    const { createClient, clients } = factory(storage, {
      pending: { submitted: { block: 5 }, lost: { block: LOST } },
    });
    await createClient(MOCK_RPC_URL);
    assert.deepEqual(clients[0]?.state.discarded, ["lost"]);
    assert.deepEqual(saves, [{ chain: bytes(5), transport: bytes() }]);
  });

  // The store's undo of an older one leaves what only the newer one changed.
  test("several of an account are discarded from the newest", async () => {
    const { storage } = memoryStorage(saved);
    const { createClient, clients } = factory(storage, {
      pending: {
        second: { block: LOST, from: "b", to: "c" },
        first: { block: LOST, from: "a", to: "b" },
        other: { block: LOST },
        third: { block: LOST, from: "c", to: "d" },
      },
    });
    await createClient(MOCK_RPC_URL);
    const discarded = clients[0]?.state.discarded ?? [];
    assert.deepEqual(
      discarded.filter((id) => id !== "other"),
      ["third", "second", "first"],
    );
    assert.equal(discarded.length, 4);
  });

  test("a store with none isn't synced here", async () => {
    const { storage } = memoryStorage(saved);
    const { createClient, clients } = factory(storage);
    await createClient(MOCK_RPC_URL);
    assert.deepEqual(clients[0]?.state, {
      terminated: 0,
      syncs: 0,
      discarded: [],
    });
  });

  test("a failure leaves the client to the app", async () => {
    const { storage } = memoryStorage(saved);
    const fake = fakeMockClient(saved.chain, saved.transport, {
      lost: { block: LOST },
    });
    fake.client.syncState = async () => {
      throw new Error("sync failed");
    };
    const createClient = mockAwareCreateClient({
      createClient: async () => null,
      createMockClient: async () => fake.client,
      uncommitted: () => UNCOMMITTED,
      underSyncLock: fakeLock(),
      storage,
      page: new EventTarget(),
    });
    assert.equal(await createClient(MOCK_RPC_URL), fake.client);
    assert.deepEqual(fake.state.discarded, []);
  });
});

// The tab's hold outlives a test: each starts by leaving the sandbox.
describe("one tab at a time", () => {
  const tabLock = () => {
    const state = { asked: 0, released: 0 };
    const lock: MockChainLock = async () => {
      state.asked += 1;
      return () => {
        state.released += 1;
      };
    };
    return { lock, state };
  };

  test("another tab has the sandbox: no client, and the chain is left alone", async () => {
    const { storage, saved } = memoryStorage();
    const { createClient, clients } = factory(storage, {
      lock: async () => null,
    });
    await createClient("testnet");
    await assert.rejects(
      createClient(MOCK_RPC_URL),
      new RegExp(MOCK_CHAIN_BUSY_MESSAGE),
    );
    assert.equal(clients.length, 0);
    assert.equal(saved.length, 0);
  });

  test("asked again once the other tab left", async () => {
    const { storage } = memoryStorage();
    let busy = true;
    const { createClient, clients } = factory(storage, {
      lock: async () => (busy ? null : () => {}),
    });
    await createClient("testnet");
    await assert.rejects(createClient(MOCK_RPC_URL));
    busy = false;
    await createClient(MOCK_RPC_URL);
    assert.equal(clients.length, 1);
  });

  test("held once for clients created in a row, released on leaving", async () => {
    const { storage } = memoryStorage();
    const { lock, state } = tabLock();
    const { createClient, clients } = factory(storage, { lock });
    await createClient("testnet");
    await Promise.all([createClient(MOCK_RPC_URL), createClient(MOCK_RPC_URL)]);
    await createClient(MOCK_RPC_URL);
    assert.equal(clients.length, 3);
    assert.deepEqual(state, { asked: 1, released: 0 });
    await createClient("testnet");
    // The release waits for the lock's promise.
    await Promise.resolve();
    assert.deepEqual(state, { asked: 1, released: 1 });
  });
});

describe("asMockClient", () => {
  test("only a client on a mock chain", async () => {
    assert.equal(await asMockClient(null), null);
    assert.equal(await asMockClient({}), null);
    assert.equal(await asMockClient({ usesMockChain: () => false }), null);
    const { client } = fakeMockClient();
    assert.equal(await asMockClient(client), client);
  });

  // A real network's client forwards the call to its WASM client, which
  // answers a Promise: taken for a mock client, it had its chain replaced.
  test("a client that answers with a Promise", async () => {
    assert.equal(
      await asMockClient({ usesMockChain: async () => false }),
      null,
    );
    const client = { usesMockChain: async () => true };
    assert.equal(await asMockClient(client), client);
  });
});

// On the real Web Locks, which node has: each test frees what it holds.
describe("the sandbox's lock", () => {
  const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

  test("a sandbox isn't taken from another sandbox", async () => {
    const sandbox = await mockChainTabLock();
    assert.ok(sandbox);
    assert.equal(await mockChainTabLock(), null);
    sandbox();
    await settled();
    const next = await mockChainTabLock();
    assert.ok(next);
    next();
    await settled();
  });

  test("the tab runs the MockChain while its client is the sandbox's", async () => {
    const { storage } = memoryStorage();
    const { createClient } = factory(storage);
    await createClient("testnet");
    assert.equal(tabRunsMockChain(), false);
    await createClient(MOCK_RPC_URL);
    assert.equal(tabRunsMockChain(), true);
    await createClient("testnet");
    assert.equal(tabRunsMockChain(), false);
  });
});

// A lock as the SDK's store lock: one holder at a time, in order.
const fakeLock = () => {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(run: () => Promise<T>) => {
    const result = tail.then(run);
    tail = result.catch(() => {});
    return result;
  };
};

describe("proveMockBlock", () => {
  test("saves the chain with the new block", async () => {
    const { storage, saved } = memoryStorage();
    const { client } = fakeMockClient(bytes(2));
    await proveMockBlock(client, fakeLock(), storage);
    assert.deepEqual(saved, [{ chain: bytes(3), transport: bytes() }]);
  });

  // The sync writes the block to the store: a reload before the chain is saved
  // would leave the store ahead of it, which panics the client on every load.
  test("a sync asked for during the save sees the block once it's saved", async () => {
    const { storage, saved } = memoryStorage({
      chain: bytes(2),
      transport: bytes(),
    });
    const { client } = fakeMockClient(bytes(2));
    const underSyncLock = fakeLock();
    const synced: { chain: number | undefined; saved: number | undefined }[] =
      [];
    const sync = () =>
      underSyncLock(async () => {
        const [chain] = await client.serializeMockChain();
        synced.push({ chain, saved: (await storage.load())?.chain[0] });
      });
    const before = sync();
    let during: Promise<void> | undefined;
    await proveMockBlock(client, underSyncLock, {
      ...storage,
      save: async (dump) => {
        during = sync();
        await new Promise((resolve) => setTimeout(resolve, 5));
        await storage.save(dump);
      },
    });
    await Promise.all([before, during]);
    assert.equal(saved.length, 1);
    assert.deepEqual(synced, [
      { chain: 2, saved: 2 },
      { chain: 3, saved: 3 },
    ]);
  });

  // A sync waiting for the lock holds the client's call queue: through it, the
  // block and the sync would wait for each other.
  test("nothing goes through the client's call queue", async () => {
    const { storage, saved } = memoryStorage();
    const { client } = fakeMockClient(bytes(2));
    const queued = () => new Promise<never>(() => {});
    client.proveBlock = queued;
    client.serializeMockChain = queued;
    client.serializeMockNoteTransportNode = queued;
    await proveMockBlock(client, fakeLock(), storage);
    assert.deepEqual(saved, [{ chain: bytes(3), transport: bytes() }]);
  });

  test("a failed block or save reaches the caller and releases the lock", async () => {
    const { storage } = memoryStorage();
    const underSyncLock = fakeLock();
    const { client } = fakeMockClient();
    await assert.rejects(
      proveMockBlock(client, underSyncLock, {
        ...storage,
        save: async () => {
          throw new Error("quota exceeded");
        },
      }),
      /quota exceeded/,
    );
    const wasmWebClient = {
      serializeMockChain: async () => bytes(),
      serializeMockNoteTransportNode: async () => bytes(),
      proveBlock: async () => {
        throw new Error("no block");
      },
    };
    const failing = { getWasmWebClient: async () => wasmWebClient };
    await assert.rejects(
      proveMockBlock(
        failing as unknown as MockWasmWebClient,
        underSyncLock,
        storage,
      ),
      /no block/,
    );
    assert.equal(await underSyncLock(async () => "free"), "free");
  });

  // A full disk. Left in the client's memory, the block is written to the
  // store by the next sync, and a reload loads a store ahead of its chain.
  test("a block whose chain couldn't be saved is taken back", async () => {
    const { storage } = memoryStorage({ chain: bytes(2), transport: bytes() });
    const { client, created } = fakeMockClient(bytes(2), bytes(7));
    await assert.rejects(
      proveMockBlock(client, fakeLock(), {
        ...storage,
        save: async () => {
          throw new Error("quota exceeded");
        },
      }),
      /quota exceeded/,
    );
    assert.deepEqual(await client.serializeMockChain(), bytes(2));
    assert.deepEqual(created, [[null, bytes(2), bytes(7)]]);
  });

  test("a block that can't be taken back still fails with the save's error", async () => {
    const { storage } = memoryStorage();
    const { client } = fakeMockClient(UNREADABLE);
    await assert.rejects(
      proveMockBlock(client, fakeLock(), {
        ...storage,
        save: async () => {
          throw new Error("quota exceeded");
        },
      }),
      /quota exceeded/,
    );
  });

  test("two at once prove two blocks, each saved in turn", async () => {
    const { storage, saved } = memoryStorage();
    const { client } = fakeMockClient(bytes(2));
    const underSyncLock = fakeLock();
    await Promise.all([
      proveMockBlock(client, underSyncLock, storage),
      proveMockBlock(client, underSyncLock, storage),
    ]);
    assert.deepEqual(
      saved.map(({ chain }) => chain),
      [bytes(3), bytes(4)],
    );
  });

  // The SDK's lock shares one run between concurrent calls with the same ids.
  test("two at once on the SDK's lock still prove two blocks", async () => {
    const { storage, saved } = memoryStorage();
    const { client } = fakeMockClient(bytes(2));
    const oneAtATime = fakeLock();
    const running = new Map<string, Promise<void>>();
    const dbIds = new Set<string>();
    const underSyncLock = syncLockOf((dbId, methodId, run) => {
      dbIds.add(dbId);
      const key = `${dbId}:${methodId}`;
      const shared = running.get(key) ?? oneAtATime(run);
      running.set(key, shared);
      return shared;
    }, "mock_client_db");
    await Promise.all([
      proveMockBlock(client, underSyncLock, storage),
      proveMockBlock(client, underSyncLock, storage),
    ]);
    assert.deepEqual(
      saved.map(({ chain }) => chain),
      [bytes(3), bytes(4)],
    );
    assert.deepEqual([...dbIds], ["mock_client_db"]);
  });
});

// Swaps `client`'s store and chain; what a test doesn't care about does nothing.
const swap = (
  client: Parameters<typeof importMockStore>[0]["client"],
  options: Partial<Parameters<typeof importMockStore>[0]> = {},
) =>
  importMockStore({
    client,
    importStore: async () => {},
    resetStore: async () => {},
    dump: null,
    underSyncLock: fakeLock(),
    storage: memoryStorage().storage,
    ...options,
  });

describe("importMockStore", () => {
  test("null starts a new chain", async () => {
    const { storage, saved } = memoryStorage();
    const { client, created } = fakeMockClient(bytes(5));
    await swap(client, { storage });
    assert.deepEqual(created, [[null, null, null]]);
    assert.deepEqual(saved, [{ chain: bytes(0), transport: bytes() }]);
  });

  test("a dump is loaded and saved", async () => {
    const { storage, saved } = memoryStorage();
    const { client, created } = fakeMockClient();
    await swap(client, {
      dump: { chain: bytes(7), transport: bytes(1) },
      storage,
    });
    assert.deepEqual(created, [[null, bytes(7), bytes(1)]]);
    assert.deepEqual(saved[0]?.chain, bytes(7));
  });

  // The SDK's syncs take the lock, then read the page's chain and the store: a
  // store ahead of its chain panics the client.
  const syncedDuring = async (chain: Uint8Array) => {
    const { client } = fakeMockClient(bytes(0));
    const underSyncLock = fakeLock();
    const store = { height: 0 };
    const synced: { store: number; chain: number | undefined }[] = [];
    const sync = () =>
      underSyncLock(async () => {
        const [chain] = await client.serializeMockChain();
        synced.push({ store: store.height, chain });
      });
    const before = sync();
    let during: Promise<void> | undefined;
    const result = await swap(client, {
      importStore: async () => {
        during = sync();
        store.height = 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
      },
      resetStore: async () => {
        store.height = 0;
      },
      dump: { chain, transport: bytes() },
      underSyncLock,
    }).then(
      () => "swapped",
      (error: Error) => error.message,
    );
    await Promise.all([before, during]);
    return { result, synced };
  };

  test("a sync made during the import sees the new store with its chain", async () => {
    assert.deepEqual(await syncedDuring(bytes(1)), {
      result: "swapped",
      synced: [
        { store: 0, chain: 0 },
        { store: 1, chain: 1 },
      ],
    });
  });

  test("a sync waiting on a refused chain sees an empty store and chain", async () => {
    assert.deepEqual(await syncedDuring(UNREADABLE), {
      result: "unreadable chain",
      synced: [
        { store: 0, chain: 0 },
        { store: 0, chain: 0 },
      ],
    });
  });

  test("a refused store is reset with a new chain, and the lock released", async () => {
    const { storage, saved } = memoryStorage();
    const { client } = fakeMockClient(bytes(5));
    const underSyncLock = fakeLock();
    let resets = 0;
    await assert.rejects(
      swap(client, {
        importStore: async () => {
          throw new Error("refused");
        },
        resetStore: async () => {
          resets += 1;
        },
        underSyncLock,
        storage,
      }),
      /refused/,
    );
    assert.equal(resets, 1);
    assert.deepEqual(saved, [{ chain: bytes(0), transport: bytes() }]);
    assert.equal(await underSyncLock(async () => "free"), "free");
  });

  test("a failed reset doesn't hide why the import failed", async (t) => {
    t.mock.method(console, "error", () => {});
    const { client } = fakeMockClient();
    const fail = (message: string) => async () => {
      throw new Error(message);
    };
    await assert.rejects(
      swap(client, {
        importStore: fail("refused"),
        resetStore: fail("reset failed"),
      }),
      /refused/,
    );
  });

  // A reload between the two would load the new store with the old chain. And
  // a sync waiting for the lock holds the client's call queue: read through
  // it, the chain and the sync would wait for each other.
  test("the chain is saved under the lock, not through the call queue", async () => {
    const { storage, saved } = memoryStorage();
    const { client } = fakeMockClient();
    client.serializeMockChain = () => new Promise<never>(() => {});
    let savedUnderLock = 0;
    await swap(client, {
      underSyncLock: async (run) => {
        await run();
        savedUnderLock = saved.length;
      },
      storage,
    });
    assert.equal(savedUnderLock, 1);
  });
});

describe("crashAction", () => {
  test("a first crash restarts, whenever it happens", () => {
    assert.equal(crashAction({ restarted: false, ageMs: 0 }), "restart");
    assert.equal(crashAction({ restarted: false, ageMs: 60_000 }), "restart");
  });

  test("a restart that crashes on startup gives up", () => {
    assert.equal(crashAction({ restarted: true, ageMs: 0 }), "give-up");
    assert.equal(
      crashAction({ restarted: true, ageMs: STARTUP_CRASH_MS - 1 }),
      "give-up",
    );
  });

  test("a restart that lived restarts again", () => {
    assert.equal(
      crashAction({ restarted: true, ageMs: STARTUP_CRASH_MS }),
      "restart",
    );
  });
});

describe("a crash of the mock client's worker", () => {
  test("terminates it and restarts once, then gives up", async () => {
    const { storage } = memoryStorage();
    let time = 0;
    const { createClient, clients } = factory(storage, { now: () => time });
    const actions: string[] = [];
    const unsubscribe = onMockClientCrash(({ action }) => actions.push(action));
    try {
      await createClient(MOCK_RPC_URL);
      time = 60_000;
      clients[0]?.worker.dispatchEvent(new Event("error"));
      assert.equal(clients[0]?.state.terminated, 1);
      assert.deepEqual(actions, ["restart"]);
      // Reported once per client.
      clients[0]?.worker.dispatchEvent(new Event("error"));
      assert.deepEqual(actions, ["restart"]);

      // The restart crashes a second into its life.
      await createClient(MOCK_RPC_URL);
      time += 1000;
      clients[1]?.worker.dispatchEvent(new Event("error"));
      assert.equal(clients[1]?.state.terminated, 1);
      assert.deepEqual(actions, ["restart", "give-up"]);

      // A client created after that isn't a restart.
      await createClient(MOCK_RPC_URL);
      clients[2]?.worker.dispatchEvent(new Event("error"));
      assert.deepEqual(actions, ["restart", "give-up", "restart"]);
    } finally {
      unsubscribe();
      // Leaves no restart pending for another test.
      await createClient(MOCK_RPC_URL);
    }
  });

  test("a WASM trap on the page counts, another error doesn't", async () => {
    const { storage } = memoryStorage();
    const { createClient, clients, page } = factory(storage);
    const actions: string[] = [];
    const unsubscribe = onMockClientCrash(({ action }) => actions.push(action));
    const pageError = (error: unknown) =>
      Object.assign(new Event("error"), { error });
    try {
      await createClient(MOCK_RPC_URL);
      page.dispatchEvent(pageError(new TypeError("not the client")));
      assert.deepEqual(actions, []);
      page.dispatchEvent(
        pageError(new WebAssembly.RuntimeError("unreachable")),
      );
      assert.equal(clients[0]?.state.terminated, 1);
      assert.deepEqual(actions, ["restart"]);
    } finally {
      unsubscribe();
      await createClient(MOCK_RPC_URL);
    }
  });

  test("a client the app left isn't watched", async () => {
    const { storage } = memoryStorage();
    const { createClient, clients, page } = factory(storage);
    const actions: string[] = [];
    const unsubscribe = onMockClientCrash(({ action }) => actions.push(action));
    try {
      await createClient(MOCK_RPC_URL);
      await createClient("testnet");
      clients[0]?.worker.dispatchEvent(new Event("error"));
      page.dispatchEvent(
        Object.assign(new Event("error"), {
          error: new WebAssembly.RuntimeError("unreachable"),
        }),
      );
      assert.equal(clients[0]?.state.terminated, 0);
      assert.deepEqual(actions, []);
    } finally {
      unsubscribe();
    }
  });

  test("a restart that lived restarts again", async () => {
    const { storage } = memoryStorage();
    let time = 0;
    const { createClient, clients } = factory(storage, { now: () => time });
    const actions: string[] = [];
    const unsubscribe = onMockClientCrash(({ action }) => actions.push(action));
    try {
      await createClient(MOCK_RPC_URL);
      clients[0]?.worker.dispatchEvent(new Event("error"));
      await createClient(MOCK_RPC_URL);
      time = STARTUP_CRASH_MS;
      clients[1]?.worker.dispatchEvent(new Event("error"));
      assert.deepEqual(actions, ["restart", "restart"]);
    } finally {
      unsubscribe();
      // Leaves no restart pending for another test.
      await createClient(MOCK_RPC_URL);
    }
  });
});
