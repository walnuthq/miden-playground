import { createMiddleware } from "hono/factory";
import type { AppEnv } from "@/lib/app";

// How long a client is told to wait. A pause lasts minutes, and nothing knows
// when it ends.
const RETRY_AFTER_SECONDS = 60;

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Refuses to change the packages while the `WRITES_PAUSED` secret is set, to
// any non-empty value (README, "Pausing writes"). It goes by method, not by a
// list of routes, so that a route added to /scripts pauses too: a `GET` there
// must never write.
export const refuseWhilePaused = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.env.WRITES_PAUSED || READ_METHODS.has(c.req.method)) {
    return next();
  }
  return c.json(
    { error: "Scripts can't be changed for a few minutes. Try again later." },
    503,
    { "Retry-After": String(RETRY_AFTER_SECONDS) },
  );
});
