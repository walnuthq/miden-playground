// The IndexedDB stores of the Simulate tab's mock clients: one per page load,
// so that two tabs never share one. A tab's client deletes its store before
// it creates it, and a shared store would be deleted under the other tab's
// live client (the SDK's Dexie closes its connection on `versionchange`
// instead of blocking the delete), whose runs then fail until a reload.
//
// Each page holds a Web Lock named after its store for as long as it lives;
// the browser frees it with the page. A store whose lock nobody holds was a
// closed or reloaded page's, and is deleted the next time a page creates its
// client. SDK-free: unit-tested on plain node, which has Web Locks.
//
// Not `MidenClientDB_…`: `clearMidenStorage()` deletes those on every
// workspace switch, under a live client.
export const SIMULATION_STORE_PREFIX = "mock_simulation_db";

export const newSimulationStoreName = () =>
  `${SIMULATION_STORE_PREFIX}_${crypto.randomUUID()}`;

const lockName = (store: string) => `playground-simulation-store:${store}`;

// Takes the store's lock, before its database exists so no other page can
// take it for abandoned. Resolves with its release once granted: the page
// never calls it (tests do).
export const holdSimulationStore = (locks: LockManager, store: string) =>
  new Promise<() => void>((resolve) => {
    void locks.request(
      lockName(store),
      () => new Promise<void>((release) => resolve(release)),
    );
  });

// Deletes the simulation stores no page holds, other than `own`. A page that
// still lives holds its lock, so its store is skipped. Resolves with the
// names deleted. The bare prefix is this store's name before it was per page.
export const deleteAbandonedSimulationStores = async ({
  locks,
  own,
  listStores,
  deleteStore,
}: {
  locks: LockManager;
  own: string;
  listStores: () => Promise<string[]>;
  deleteStore: (name: string) => Promise<void>;
}) => {
  const names = (await listStores()).filter(
    (name) => name.startsWith(SIMULATION_STORE_PREFIX) && name !== own,
  );
  const deleted: string[] = [];
  await Promise.all(
    names.map((name) =>
      // Held while the database is deleted: nothing takes it meanwhile.
      locks.request(lockName(name), { ifAvailable: true }, async (lock) => {
        if (lock) {
          await deleteStore(name);
          deleted.push(name);
        }
      }),
    ),
  );
  return deleted.sort();
};
