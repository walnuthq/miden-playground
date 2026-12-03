import { MockWasmWebClient } from "@miden-sdk/miden-sdk";
import {
  deleteAbandonedSimulationStores,
  holdSimulationStore,
  newSimulationStoreName,
} from "@/lib/simulation/simulation-stores";

// The client simulations of account components run on: a mock chain in the
// browser, with an IndexedDB store of its own, apart from the networks'
// stores and from the MockChain sandbox's (`mock_client_db`). A simulated
// account is rebuilt on every compile and storage edit, and the SDK can't
// delete an account: on the app's client they would pile up in the user's
// store and saved projects. This store lives as long as the page instead. It
// needs no network: the mock chain doesn't depend on the sandbox's, which
// runs next to it on its own store.
//
// One store per page load (`mock_simulation_db_<uuid>`,
// lib/simulation/simulation-stores.ts): a second tab's client would delete a
// shared one under this tab's. The stores of closed pages are deleted when a
// page creates its client.
const storeName = newSimulationStoreName();

const deleteStore = (name: string) =>
  new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    // Blocked only by a connection of this page's discarded client, which
    // closes it: the delete then goes through.
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });

const listStores = async () =>
  typeof indexedDB.databases === "function"
    ? (await indexedDB.databases()).flatMap(({ name }) => name ?? [])
    : [];

// Holds this page's store, then deletes the abandoned ones in the background.
// Without Web Locks (an old browser) nothing is held, and nothing deleted:
// another page's store can't be told from an abandoned one.
let held: Promise<unknown> | undefined;

const holdStore = () => {
  const locks = globalThis.navigator?.locks;
  held ??= locks
    ? holdSimulationStore(locks, storeName).then(() => {
        deleteAbandonedSimulationStores({
          locks,
          own: storeName,
          listStores,
          deleteStore,
        }).catch((error) =>
          console.error("ERROR: deleteAbandonedSimulationStores", error),
        );
      })
    : Promise.resolve();
  return held;
};

let clientPromise: Promise<MockWasmWebClient> | undefined;

const stop = (client: MockWasmWebClient) => {
  try {
    client.terminate();
  } catch {
    // Already terminated.
  }
};

// A client created after one was discarded (a crash, a timeout, too many
// stagings) starts from an empty store again.
const createSimulationClient = async () => {
  await holdStore();
  await deleteStore(storeName);
  return MockWasmWebClient.createClient(
    undefined,
    undefined,
    undefined,
    undefined,
    storeName,
  );
};

// Created on first use: most visits never simulate.
export const simulationClient = () => {
  if (!clientPromise) {
    const created = createSimulationClient();
    clientPromise = created;
    created.catch(() => {
      if (clientPromise === created) {
        clientPromise = undefined;
      }
    });
  }
  return clientPromise;
};

// How long a run on the mock client may take before it's taken for hung.
// Runs are executed, never proven: they take seconds.
export const SIMULATION_TIMEOUT_MS = 60_000;

// Thrown when the mock client crashed or hung, and was discarded.
export class SimulationClientReset extends Error {}

const CRASHED =
  "The simulation's client crashed, most likely on a call to another account's procedure: a simulation reaches only the simulated foreign accounts, not the sandbox's. It was reset: the next run starts a new one.";

const timedOut = (ms: number) =>
  `The simulation didn't finish in ${ms / 1000} s. Its client was reset: the next run starts a new one.`;

// Drops the client, so the next run creates another, and stops it: a call in
// flight on its worker rejects ("WebClient terminated").
const discardClient = (client: MockWasmWebClient) => {
  clientPromise = undefined;
  stop(client);
};

// Runs `run` on the mock client. A panic inside the SDK's worker (the mock
// RPC unwraps its lookup of an account it doesn't hold: any foreign call)
// leaves a dead client. Before SDK 0.18.1 the call never settled, which held
// every later simulation in the queue until a reload; since then the SDK
// rejects it and every later one ("WebClient worker failed", kept as the
// client's `workerFailure`), often before the worker's `error` event reaches
// the listener below, and the run helpers turn that rejection into a failed
// result. So a crash of the worker, seen as its `error` event or as
// `workerFailure` once the run settled, or a run past `timeoutMs`, discards
// the client and rejects with `SimulationClientReset`.
export const withSimulationClient = async <T>(
  run: (client: MockWasmWebClient) => Promise<T>,
  timeoutMs = SIMULATION_TIMEOUT_MS,
): Promise<T> => {
  const client = await simulationClient();
  // Not in the SDK's typings: without it, only the timeout catches a crash.
  const worker = (client as unknown as { worker?: Worker }).worker;
  let onError: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fail: (message: string) => void = () => undefined;
  const failure = new Promise<never>((_, reject) => {
    fail = (message: string) => {
      discardClient(client);
      reject(new SimulationClientReset(message));
    };
    onError = () => fail(CRASHED);
    worker?.addEventListener("error", onError);
    timer = setTimeout(() => fail(timedOut(timeoutMs)), timeoutMs);
  });
  try {
    const crashed = () => {
      fail(CRASHED);
      return failure;
    };
    return await Promise.race([
      run(client).then(
        (result) => (client.workerFailure ? crashed() : result),
        (error: unknown) => {
          if (client.workerFailure) {
            return crashed();
          }
          throw error;
        },
      ),
      failure,
    ]);
  } finally {
    clearTimeout(timer);
    if (onError) {
      worker?.removeEventListener("error", onError);
    }
    if ((stagings.get(client) ?? 0) >= STAGINGS_PER_CLIENT) {
      discardClient(client);
    }
  }
};

// Each foreign account staged adds an account and a block to the mock chain,
// and the mock RPC keeps a snapshot of the chain per block: runs slow down as
// they pile up (about 370 ms a run after the first staging, 520 ms after 50,
// measured on 2026-11-16). Past this many, the client is discarded after the
// run, and the next run starts a new one, with an empty store.
export const STAGINGS_PER_CLIENT = 100;

const stagings = new WeakMap<MockWasmWebClient, number>();

export const recordStaging = (client: MockWasmWebClient) => {
  stagings.set(client, (stagings.get(client) ?? 0) + 1);
};

let queue: Promise<unknown> = Promise.resolve();

// One run at a time: the client's calls aren't atomic as a group.
export const enqueueSimulation = <T>(run: () => Promise<T>): Promise<T> => {
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
};
