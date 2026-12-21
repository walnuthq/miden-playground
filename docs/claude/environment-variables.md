# Environment variables

Vite and Wrangler conventions: `.env` and `.env.[mode]` hold committed defaults, and `.env*.local` (git-ignored) holds personal overrides. The shell wins over both. Each app documents its variables in `.env.example`, and the README has the full table.

- `apps/api`: the local defaults are the top-level `vars` of `wrangler.jsonc`; there is no committed `.env`. The database and the bucket are bindings, not variables: the top level of `wrangler.jsonc` names local ones, `env.production` the real ones, so `pnpm dev` can't reach production. `WRITES_PAUSED` is a production secret (README, "Pausing writes").
- Don't add a `.dev.vars` to `apps/api`: Wrangler ignores `.env` files when one exists. `apps/web/.dev.vars` exists on purpose, to keep the `VITE_*` files out of the Worker's local env.
