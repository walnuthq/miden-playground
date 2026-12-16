import { createMiddleware } from "hono/factory";
import type { AppEnv } from "@/lib/app";
import type { RateLimitResult } from "@/lib/rate-limit-counter";

// The client's address, as Cloudflare reports it. `wrangler dev` sets it too,
// to the loopback address, unless the request already has one.
const clientAddress = (headers: Headers) =>
  headers.get("cf-connecting-ip") ?? undefined;

// The /64 an IPv6 address belongs to: its first four groups, with the zeros
// `::` stands for and without leading ones.
const ipv6Network = (address: string) => {
  const [head = "", tail] = address.split("::");
  const groups = (part: string) => (part === "" ? [] : part.split(":"));
  const start = groups(head);
  const end = groups(tail ?? "");
  const zeros = Array<string>(8 - start.length - end.length).fill("0");
  const network = [...start, ...zeros, ...end]
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16));
  return `${network.join(":")}::/64`;
};

// Who a request is counted against: an IPv4 client's address, an IPv6 one's
// /64, since a single IPv6 client usually has a whole /64 to pick addresses
// from. Without an address, nothing is limited.
export const rateLimitKey = (headers: Headers) => {
  const address = clientAddress(headers);
  return address?.includes(":") ? ipv6Network(address) : address;
};

// The header that passes the client's address on to a Worker of the same zone
// (api-registry). Cloudflare turns it into that Worker's `cf-connecting-ip`;
// without it, the call arrives with an address every Worker shares, and all of
// the Playground's users look like one client.
export const clientAddressHeaders = (
  headers: Headers,
): Record<string, string> => {
  const address = clientAddress(headers);
  return address === undefined ? {} : { "x-real-ip": address };
};

// Requests per client and one-minute window, by budget. A whole
// tutorial sends 1 to 4 and a busy user about 12 a minute, so `requests` leaves
// room for several users behind one address; api-compile builds one package at
// a time, in about 0.75 s, so it also keeps one client from filling its queue.
// An import is one request but compiles up to MAX_PACKAGES packages: it has a
// budget of its own.
const RATE_LIMITS = { requests: 60, imports: 5 };

type RateLimitBudget = keyof typeof RATE_LIMITS;

// How long a request waits for its counter, which normally answers in
// milliseconds.
const COUNTER_TIMEOUT_MS = 2_000;

const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number) => {
  const { promise: timedOut, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(
    () => reject(new Error(`No answer after ${timeoutMs} ms.`)),
    timeoutMs,
  );
  try {
    return await Promise.race([promise, timedOut]);
  } finally {
    clearTimeout(timer);
  }
};

// Asks the client's counter for the budget (lib/rate-limiter-object.ts) about
// one more request. A counter that fails or hangs, or an address that can't be
// read, must not take the API down with it: the request goes through.
const countClientRequest = async (
  limiter: AppEnv["Bindings"]["RATE_LIMITER"],
  headers: Headers,
  budget: RateLimitBudget,
): Promise<RateLimitResult> => {
  try {
    const key = rateLimitKey(headers);
    if (key === undefined) {
      return { allowed: true };
    }
    const counter = limiter.getByName(`${budget} ${key}`);
    return await withTimeout<RateLimitResult>(
      counter.hit(RATE_LIMITS[budget]),
      COUNTER_TIMEOUT_MS,
    );
  } catch (error) {
    console.error("The rate limit counter failed:", error);
    return { allowed: true };
  }
};

const createRateLimit = (budget: RateLimitBudget) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const result = await countClientRequest(
      c.env.RATE_LIMITER,
      c.req.raw.headers,
      budget,
    );
    if (!result.allowed) {
      return c.text("Error: Too many requests. Try again in a minute.", 429, {
        "Retry-After": String(result.retryAfter),
      });
    }
    return next();
  });

// Refuses a request with 429 once its client is over the budget, until the end
// of its window. All the routes behind `rateLimit` share one budget.
export const rateLimit = createRateLimit("requests");
export const importRateLimit = createRateLimit("imports");
