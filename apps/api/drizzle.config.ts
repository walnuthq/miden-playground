import { defineConfig } from "drizzle-kit";

// Only generates migrations, which needs no database: `cf` applies them
// (`pnpm db:migrate`).
export default defineConfig({
  out: "./drizzle",
  schema: "./db/schema.ts",
  dialect: "sqlite",
});
