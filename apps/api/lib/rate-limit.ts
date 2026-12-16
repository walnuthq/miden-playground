import { createMiddleware } from "hono/factory";
import type { AppEnv } from "@/lib/app";

// The client's address, as Cloudflare reports it. Absent under local
// `wrangler dev` and in the e2e runs.
const clientAddress = (headers: Headers) =>
  headers.get("cf-connecting-ip") ?? undefined;

// Who a request is counted against: the client's address. Without one, nothing
// is limited.
export const rateLimitKey = clientAddress;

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

// Refuses a request with 429 once its client is over the limit declared by the
// COMPILE_RATE_LIMITER binding in wrangler.jsonc.
export const rateLimit = createMiddleware<AppEnv>(async (c, next) => {
  const key = rateLimitKey(c.req.raw.headers);
  const limiter = c.env.COMPILE_RATE_LIMITER;
  if (key === undefined || !limiter) {
    return next();
  }
  const { success } = await limiter.limit({ key });
  if (!success) {
    return c.text("Error: Too many requests. Try again in a minute.", 429, {
      "Retry-After": "60",
    });
  }
  return next();
});
