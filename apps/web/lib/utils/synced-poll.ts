// Looks for something a sync with the node brings in: syncs, looks, waits, and
// again until a look finds it or `timeoutMs` has passed, counted by the clock
// (a sync against a node that hangs takes 10 s). Undefined when time is up.
// `sync` mustn't reject: the React SDK's doesn't.
export const syncedPoll = async <T>({
  sync,
  look,
  intervalMs,
  timeoutMs,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: {
  sync: () => Promise<unknown>;
  look: () => Promise<T | undefined>;
  intervalMs: number;
  timeoutMs: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<unknown>;
}): Promise<T | undefined> => {
  const deadline = now() + timeoutMs;
  for (;;) {
    await sync();
    const found = await look();
    if (found !== undefined) {
      return found;
    }
    const left = deadline - now();
    if (left <= 0) {
      return undefined;
    }
    await sleep(Math.min(intervalMs, left));
  }
};
