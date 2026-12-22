import { drizzle } from "drizzle-orm/d1";
import { getContext } from "hono/context-storage";
import { relations } from "@/db/relations";

export const createDb = (d1: D1Database) => drizzle(d1, { relations });

export type Db = ReturnType<typeof createDb>;

// The request's database, which db/middleware.ts sets.
export const getDb = () => getContext<{ Variables: { db: Db } }>().var.db;
