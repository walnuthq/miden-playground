import { defineConfig } from "drizzle-kit";

// Only generates migrations, which needs no database: Wrangler applies them
// (`pnpm db:migrate`).
export default defineConfig({
  out: "./drizzle",
  schema: "./db/schema.ts",
  dialect: "sqlite",
});
