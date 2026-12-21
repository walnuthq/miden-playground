import { Hono } from "hono";
import type { Db } from "@/db";

export type AppEnv = {
  // WRITES_PAUSED is a secret, set only during a maintenance, so it's not in
  // wrangler.jsonc nor in the types generated from it.
  Bindings: Env & { WRITES_PAUSED?: string };
  Variables: { db: Db };
};

export const createApp = () => new Hono<AppEnv>();
