// Counts one client's requests for one budget in windows of
// RATE_LIMIT_WINDOW_MS, each starting with the first request after the previous
// one ended. Everything is kept in `storage`: an idle Durable Object loses its
// memory after 10 seconds, and a count kept there would start over for a client
// that pauses.

// The part of a Durable Object's storage the counter uses.
export type RateLimitStorage = {
  kv: {
    get: <T>(key: string) => T | undefined;
    put: (key: string, value: unknown) => void;
  };
  setAlarm: (time: number) => Promise<void>;
  deleteAll: () => Promise<void>;
};

const RATE_LIMIT_WINDOW_MS = 60_000;

const WINDOW_KEY = "window";

// `endsAt` is a time in milliseconds.
type Window = { count: number; endsAt: number };

// The stored window, unless it has ended.
const openWindow = (storage: RateLimitStorage, now: number) => {
  const stored = storage.kv.get<Window>(WINDOW_KEY);
  return stored && now < stored.endsAt ? stored : undefined;
};

// `retryAfter` is the rest of the window, in seconds.
export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfter: number };

// A refused request writes nothing: a client that insists costs reads only.
export const countRequest = async ({
  storage,
  now,
  limit,
}: {
  storage: RateLimitStorage;
  now: number;
  limit: number;
}): Promise<RateLimitResult> => {
  const { count, endsAt } = openWindow(storage, now) ?? {
    count: 0,
    endsAt: now + RATE_LIMIT_WINDOW_MS,
  };
  if (count >= limit) {
    return { allowed: false, retryAfter: Math.ceil((endsAt - now) / 1000) };
  }
  storage.kv.put(WINDOW_KEY, { count: count + 1, endsAt });
  if (count === 0) {
    await storage.setAlarm(endsAt);
  }
  return { allowed: true };
};

// The alarm's work: without it, every client that ever called would leave a row
// behind. An alarm that ran early, or late enough for the next window to have
// started, waits for that window's end.
export const clearEndedWindow = async ({
  storage,
  now,
}: {
  storage: RateLimitStorage;
  now: number;
}) => {
  const open = openWindow(storage, now);
  if (open) {
    await storage.setAlarm(open.endsAt);
    return;
  }
  await storage.deleteAll();
};
