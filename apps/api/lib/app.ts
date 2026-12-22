import { Hono } from "hono";
import type { Db } from "@/db";
import type { RateLimiter } from "@/lib/rate-limiter-object";

export type AppEnv = {
  // The types generated from cloudflare.config.ts don't know the class of the
  // rate limiter's objects, nor WRITES_PAUSED: a secret, set only during a
  // maintenance, so it's not in the config.
  Bindings: Omit<Env, "RATE_LIMITER"> & {
    RATE_LIMITER: DurableObjectNamespace<RateLimiter>;
    WRITES_PAUSED?: string;
  };
  Variables: { db: Db };
};

export const createApp = () => new Hono<AppEnv>();
