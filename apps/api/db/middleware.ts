import { createMiddleware } from "hono/factory";
import { createDb } from "@/db";
import type { AppEnv } from "@/lib/app";

// Gives the request its database (read with getDb).
export const dbMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  c.set("db", createDb(c.env.DB));
  await next();
});
