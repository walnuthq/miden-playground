# The API's database moves to Cloudflare D1

Status: decided 2026-12-21. PR 1 is merged (#979); PR 2 waits for the cutover.

Decided since: a failed compile also resets the commitment, and an import stays as it was (drafts, then a compile each): only a fork lands whole or not at all.

## Goal

`apps/api` stores its packages in a managed Postgres that runs all day, reached through Hyperdrive with one `pg` connection per request. It moves to D1, Cloudflare's serverless SQLite, which has no idle compute cost and needs no connection.

The registry (`walnuthq/miden-source-code-verification`) made the same move on 2026-12-21. Its decisions are in that repo's `docs/adr/0018-the-registry-records-are-in-sqlite-and-d1.md`, its guide in `docs/claude/database-migrations.md`, and the code in PRs #195 (pause), #196 (move) and #197 (cleanup). Read the ADR before starting. This spec reuses what worked there and says where the Playground differs.

The HTTP API doesn't change, except where [Behaviour that changes](#behaviour-that-changes) says so.

## How the Playground differs from the registry

- **The API is a Worker only.** There is no Node server, no compose service and no self-hosting. So there is no `node:sqlite` file and no shared `Database` type: the code uses `drizzle-orm/d1` directly, and local development and tests use Wrangler's local D1.
- **One table, no foreign keys.** `packages` has no child table, so a table rebuild in a later migration deletes nothing by cascade.
- **The compiled package is in the row.** `packages.masp` holds the `.masp` as base64 text, beside `files`. D1 limits a whole row to 2,000,000 bytes, and the API accepts bodies up to 2 MiB. So the artifact moves out of the database, to R2 (decision 5).
- **Many more rows.** Every script a visitor opens is a row. The copy and its check may take minutes, not a second, and the freeze is as long as they are.
- **The web app writes on its own.** The editor saves and compiles without the user asking. What it shows while writes are paused must be known before the freeze.
- **No database tests exist.** `pnpm --filter miden-playground-api test` runs `node --test 'lib/**/*.test.ts'`, none of which touches a database. `db/packages.ts` gets its first tests here.

## Decisions

Settled. Don't reopen them; if one turns out not to work, stop and say so.

1. **D1 in production, Wrangler's local D1 everywhere else.** One schema, one migrations folder (`apps/api/drizzle`). Postgres support ends, with `apps/api/docker-compose.yml`.
2. **No abstraction over the store.** `getDb()` returns a `drizzle-orm/d1` database built from the request's `env.DB`. No storage interface, no second dialect, no `node:sqlite`.
3. **A short write freeze for the cutover**, with reads served throughout. No dual write.
4. **The deploy token applies the migrations**, with `wrangler d1 migrations apply`. It needs the D1 Edit permission: the user confirms that for this repository's `CLOUDFLARE_API_TOKEN` before the freeze.
5. **The compiled packages go to an R2 bucket**, as the registry's do, and `packages.masp` goes. See [The compiled package](#the-compiled-package).
6. **A paused API answers `503`** with `Retry-After: 60` and a plain text error, like the API's other errors (the web app shows the body as is), on every route that writes. Before the freeze, report to the user what the editor shows today when a save or a compile answers `503` (read `apps/web`, don't guess), so they can judge whether it needs a message.
7. **Every row is copied.** If the size query shows the database over 5 GB, or the rehearsal a copy longer than the user accepts, stop and propose a cut; don't cut on your own.
8. **Three PRs**, as the registry did: the pause, the move, the cleanup.

## Facts about D1 the design rests on

From Cloudflare's documentation and from the registry's move, December 2026:

- A row, string or blob holds at most 2,000,000 bytes; a database, 10 GB.
- A statement is at most 100 KB of SQL and 100 bound parameters. Large values are bound, never inlined.
- There are no interactive transactions. `db.batch([...])` runs its statements in order in one transaction and commits all or none.
- Foreign keys are always enforced. `PRAGMA foreign_keys = off` has no effect; `defer_foreign_keys` doesn't stop `ON DELETE CASCADE`. So a migration that rebuilds a parent table deletes its children's rows.
- In a batch, D1 answers rows by column name: a batched join whose tables share a column name (`id`, `created_at`) fails in Drizzle's mapping (`Unexpected non-whitespace character after JSON`). Outside a batch the same join works.
- `drizzle-kit` gives a `text` primary key no `NOT NULL`, whatever the schema says. Ids are never null because the code always sets them.
- Wrangler keeps a local D1 under the binding's `preview_database_id ?? database_id`. Wrangler's `getPlatformProxy` serves the local database to a Node process, and the remote one with `remote: true` on the binding and the user's own `wrangler login`. The registry's copy wrote and read production that way; no REST client was needed.
- Time Travel restores to any minute of the last 30 days. Read replication stays off: the API reads what it just wrote.
- R2 has no transaction with D1, and its binding has no server-side copy: a copy is a `get` then a `put`. A `put` on an existing key replaces the object. Wrangler simulates a bucket locally, and `getPlatformProxy` serves it (or the remote one) as it does D1.
- Don't trust the local D1 to enforce the limits above. Check each one on the scratch database during the rehearsal.

## Design

### Schema

`apps/api/db/schema.ts` moves to `drizzle-orm/sqlite-core`. Same table and column names.

| Today (Postgres)                                   | On SQLite                                                                                        |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `uuid().primaryKey().defaultRandom()`              | `text().primaryKey().$defaultFn(() => crypto.randomUUID())`                                      |
| `varchar({ length })`                              | `text()`. The length is no longer enforced by the store: check that validation already bounds it |
| `packageTypeEnum`, `packageStatusEnum`             | `text({ enum })` and a `CHECK`. The two Postgres types go                                        |
| `boolean("read_only")`                             | `integer({ mode: "boolean" })`                                                                   |
| `jsonb()` (`files`, `metadata`)                    | `text({ mode: "json" })`, with the types the code casts to today                                 |
| `jsonb().array()` (`exports`)                      | `text({ mode: "json" })` typed as `Export[]`, default `[]`                                       |
| `varchar({ length: 36 }).array()` (`dependencies`) | `text({ mode: "json" })` typed as `string[]`, default `[]`                                       |
| `timestamp().defaultNow()`                         | `integer({ mode: "timestamp_ms" }).$defaultFn(() => new Date())`                                 |

- The API already answers `createdAt` and `updatedAt` as `getTime()`, so cutting stored times to the millisecond changes nothing on the wire.
- Keep every default the code relies on (`name: ""`, the zero commitment, `status: "draft"`, `type: "account-component"`).
- Delete the six Postgres migrations and generate one initial SQLite migration (`pnpm db:generate --name initial`). The `*_baseline` rule of `docs/claude/database-migrations.md` dies with them.

### Limits

- **A `packages` row** is refused before it is written when the UTF-8 bytes of its serialised values pass 1,900,000: `413`, with a message the web app can show. Apply it wherever a row is inserted or its `files` change.
- **A failed `put`** of an artifact makes the request fail with the API's usual upstream error, and the row isn't updated.
- **`id in (…)` lists** (`getPackages`, `getDependencies`) are sent in chunks of at most 50 ids.
- **`insertPackages`** no longer sends one multi-row insert (14 columns a row passes 100 parameters at 8 rows). It sends one insert per row in a single `db.batch`, so a fork or an import still lands whole or not at all.
- **Reading full rows.** A fork reads up to `MAX_PACKAGES` full rows. Measure on the scratch D1 whether one answer may carry them; if not, read them a row at a time.

### The database handle

- `db/index.ts`: `createDb(d1: D1Database)` returns `drizzle(d1, { relations })`. `getDb()` stays, reading the request's database from Hono's context.
- `db/middleware.ts` only sets it from `c.env.DB`. No connection to open or close, no `waitUntil`.
- `pg` and `@types/pg` leave the dependencies (they come back as dev dependencies of the copy script until PR 3). `nodejs_compat` stays for `process.env`; fix the comment that says `pg` needs it.

### The compiled package

- An R2 bucket, binding `MASPS`, holds one object per compiled package at `<package id>.masp`: the artifact's bytes, not base64. `packages` has no `masp` column.
- A package with no object has no artifact, which replaces today's `masp: ""`. The API still answers `masp` as base64, or `""`. List from the code every place that reads `masp` (`GET /scripts/:id`, the export, the fork, the `verified-*` routes, `lib/utils.ts`) and read the object only there. If the row's `status` tells whether an artifact exists, skip the R2 read when it doesn't; check that in the code before relying on it.
- Two stores, no transaction, so the order is fixed, as in the registry: **the object is written before the row that describes it, and removed after the row is.** A failure in between leaves an object without its row state, never a compiled row without its object.
  - Compile: `put` the artifact, then update the row. A compile that ends with no artifact deletes the object after the row update.
  - Fork and import: copy or write the objects under the new ids, then insert the rows in one batch. If the batch fails, delete the new objects.
  - Delete: delete the row, then the object. A failed object delete is logged and leaves an orphan, which costs storage and nothing else.
- A window remains where a row and its object disagree (new artifact, old commitment) if the row update fails after the `put`. The request fails and the next compile overwrites both. Accepted; say so in the ADR.
- Two compiles of one script that finish at the same moment, from two tabs for example, can also leave the row and the object of different builds, or a compiled row without its object, until the next compile. Accepted by the user on 2026-12-21; say so in the ADR.
- One small module owns the key and the base64 conversion (`lib/masp-store.ts` or the like): three functions on the bucket, not an interface with implementations.

### Writes that span statements

Today no code path uses a transaction, and each write is one statement. Keep it so, with one exception: `insertPackages`, as above.

`claimPackage` (`update … where owner_key_hash is null returning id`) works unchanged.

### Wrangler

`apps/api/wrangler.jsonc` has a local top level and `env.production`. Bindings aren't inherited, so both declare `d1_databases` and `r2_buckets`:

- D1: binding `DB`, `migrations_dir` `drizzle`, `migrations_pattern` `drizzle/*/migration.sql`;
- top level: a fixed placeholder `database_id` of its own, so the local database is never keyed by production's id;
- `env.production`: the real id, put there at cutover step 1;
- R2: binding `MASPS`, bucket `miden-playground-masp` in `env.production`, and a different name at the top level so local work can never name the real bucket.

Remove both `hyperdrive` blocks. Regenerate `cloudflare-env.d.ts` (`pnpm cf-typegen`).

Scripts in `apps/api/package.json`:

- `db:generate`: `drizzle-kit generate` (dialect `sqlite`; it needs no database, so `drizzle.config.ts` loses `DATABASE_URL` and its env loading);
- `db:migrate`: `wrangler d1 migrations apply DB --env production --remote`;
- `db:migrate:local`: the same with `--local` and no `--env`;
- `dev`: applies the local migrations, then `wrangler dev --port 3001`. `wrangler dev` never migrates, and an unmigrated local D1 answers `500` on every route;
- `db:push` goes.

`.env` and `.env.example` lose `DATABASE_URL` and `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`.

The deploy workflow's migration step becomes `pnpm db:migrate` with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, still before the deploy.

### Errors

Nothing of a failed query reaches a client: no SQL, no bound value, no driver message. Check `lib/errors.ts` and every `catch` on a database call against what `drizzle-orm/d1` throws (`DrizzleQueryError`, and whatever a failed batch throws), with a test that provokes a real failure on local D1.

### Tests

- `db/packages.ts` is tested on Wrangler's local D1, with no network: `getPlatformProxy` with a small test-only Wrangler config (one `DB` binding, `persist: false`, `remoteBindings: false`), the migrations applied statement by statement, the table emptied before each test. It runs under `node --test`, in CI.
- Cover at least: insert and read back every column type (JSON, arrays, boolean, times); the defaults; `claimPackage` won once by two callers; `insertPackages` all-or-nothing when one row fails; the forest and deep-dependency reads with more than 50 ids; a row at the size limit and one over it; the `CHECK`s on `type` and `status`.
- The artifact store is tested on the same proxy's local bucket (add a `MASPS` binding to the test config): a round trip of bytes to base64, a missing object read as `""`, and each ordering rule of [The compiled package](#the-compiled-package) with a failing `put`, batch or delete.
- The Playwright specs keep running against `wrangler dev`: update their set-up for the local migration, and run the ones that create, compile, fork, import and delete a script.
- List in the PR every test deleted or whose expectation changed, with the reason.

## Behaviour that changes

- `413` for a package whose row wouldn't fit, where today a body up to 2 MiB is accepted.
- `503` with `Retry-After` on writing routes while writes are paused.
- Nothing else: ids, times in milliseconds, and every answer's shape stay.

## Delivery

Merging any PR that touches `apps/api` deploys the API. Never merge without the user's word for that PR.

### Before any code: does the data fit?

The user runs this on production (read-only), with `psql` and a connection string typed into `read -rs`. Give them the exact command.

```sql
begin read only;
select count(*) as packages,
       pg_size_pretty(pg_database_size(current_database())) as database,
       max(octet_length(files::text)) as largest_files,
       max(octet_length(masp)) as largest_masp,
       max(octet_length(files::text) + octet_length(exports::text)
         + coalesce(octet_length(metadata::text), 0)) as largest_row_without_masp,
       pg_size_pretty(sum(octet_length(masp))) as all_masps,
       count(*) filter (where masp <> '') as with_masp,
       count(*) filter (where octet_length(files::text) > 1500000) as files_over_1_5mb,
       min(created_at) as oldest, max(updated_at) as newest
from packages;
select status, count(*) from packages group by status;
show timezone;
select version();
rollback;
```

Stop and tell the user if `largest_row_without_masp` is over 1,500,000 bytes, or if the database is over 5 GB (decision 7).

### PR 1: pausing writes, on Postgres

- A `WRITES_PAUSED` secret (not a var of `wrangler.jsonc`, so setting or deleting it takes effect with no deploy). Any non-empty value pauses.
- Paused, every route that can write to the database answers `503` (decision 6), before the rate limit and before the body is read. List them from the code, not from this spec: at the time of writing they are `POST /scripts`, `/scripts/import`, `/scripts/fork`, `/scripts/examples/:exampleId`, `/scripts/:id/fork`, `PATCH /scripts/:id` and `DELETE /scripts/:id`, plus any read that claims an owner. Reads, and the two `verified-*` routes if they write nothing, go on.
- Tests for both states; README and `.env.example`.
- This spec file goes in this PR.

### PR 2: the move

Everything under [Design](#design), plus `apps/api/scripts/copy-from-postgres.ts`.

The registry's copy script is the model: `git show fcd0a93:apps/api-registry-cloudflare/scripts/copy-from-postgres.ts` and `…/scripts/d1.ts` in the registry repository. Keep its rules:

- Postgres is read in one `REPEATABLE READ READ ONLY` transaction; the connection string comes from `POSTGRES_URL` and is never printed.
- D1 is written with bound values, one row per statement, in batches bounded in bytes and in statements. A target that has any row is refused. Every row's size is checked before the first write.
- Ids are kept. Times become whole milliseconds with `round((extract(epoch from date_trunc('milliseconds', col)) * 1000)::numeric)::bigint`, read as UTC, which is how the Worker read them. Arrays are read as JSON text (`to_jsonb(col)::text`).
- `--check` compares the row count and a hash of every row, JSON keys sorted, and exits non-zero on any difference. It never calls `process.exit` inside the `try` that closes the database.
- `--database-id <id>` names the remote database; `--local` reads the id from `wrangler.jsonc`.

What differs here:

- Each non-empty `masp` is decoded and `put` to the bucket **before** its row is inserted, so an interrupted copy leaves objects without rows, never the reverse. Empty ones write no object. `--bucket <name>` names the remote bucket.
- The target check also refuses a bucket that holds any object.
- `--check` compares, for every row, the hash of the Postgres `masp` with the hash of the object's bytes, and reports objects with no row.
- The copy prints its progress. With many rows the check must read D1 in pages and R2 with bounded concurrency. Measure both on the rehearsal.

Open PR 2 as a draft whose description says it must not be merged before cutover step 4.

### Rehearsal

On a scratch D1 (`wrangler d1 create <name> --location <region> --update-config=false`) and a scratch bucket (`wrangler r2 bucket create <name>`), each account action approved by the user:

1. Create them and apply the migrations through a temporary Wrangler config.
2. The user runs the copy and `--check` in their own terminal, timed.
3. Run the Worker locally against them (a temporary config with `remote: true` on `DB` and `MASPS`) and compare its answers with production's for a sample of scripts, dependencies and exports, `masp` included.
4. Try the limits for real: a row at 1,900,000 bytes, a fork of `MAX_PACKAGES` large packages, 51 ids in one read.
5. Delete the scratch database and empty and delete the scratch bucket, after asking.

The copy time plus the check time is the length of the freeze. Tell the user that figure.

Done on 2026-12-21 and 22, on `miden-playground-api-scratch` and `miden-playground-masp-scratch` (WEUR):

- The copy of production (161 rows, 155 artifacts) took 421 s from the user's connection, whose upload carries 70 to 220 KB/s; `--check` took 78 s and found no difference. A first try, with 8 uploads at a time, lost its connection: the script now sends 2 at a time and retries a dropped request. The freeze is about 8.5 minutes of copy and check, plus the wait of step 2; a faster upload shortens it.
- The Worker run locally on them answered all 161 scripts and their exports exactly as production did, `masp` included.
- In a Worker deployed on them: a fork of the 16 largest real scripts took 0.7 s; 16 rows of 1.89 MB, each with a 900 KB artifact, were read in one answer (0.2 s) and forked in one batch (1.3 s). Full rows can be read at once.
- A row of 1,900,000 bytes is stored and read back; one byte more answers `413`; reads of 51 and 100 ids answer every row. D1 also stored a row of 2,100,000 bytes, past its documented 2,000,000: the API's limit stays on the documented one.

### Cutover, each step approved by the user

Before step 2: the deploy token has D1 Edit and can deploy a Worker bound to the bucket (the user confirms both); the user has seen what the editor shows on a `503`; PR 1 is deployed.

1. Create the production D1 in the region of the Postgres instance, and the bucket `miden-playground-masp`. Put the database id in PR 2 and push.
2. Set `WRITES_PAUSED`. Check a write answers `503` and a read `200`. Wait as long as the slowest write can take (derive it from the compile timeout in the code; the registry's 10 minutes came down to 4 on that reasoning).
3. Apply the migrations from the PR 2 branch; the user runs the copy, then `--check`.
4. On "No difference", merge PR 2 and wait for the deploy.
5. Compare reads against answers saved before step 2.
6. Delete `WRITES_PAUSED`. Confirm with one real flow against production: create a script, compile it, fork it, export it, delete both.

**Rollback:** until step 6, redeploy the previous Worker version; Postgres has missed nothing. After it, rows and artifacts written since exist only in D1 and R2.

### PR 3: cleanup

When the user asks (the registry's was done the same day): remove the copy script and its `pg`; this spec becomes an ADR and is deleted. The user takes a last dump and deletes the Postgres instance. With the user's word, delete the Hyperdrive config `miden-playground-api` (`27b933dd0e7c47bf9a29803a28b62b85`) and the `DATABASE_URL` repository secret. Leave every other Hyperdrive config alone.

## Documentation

With PR 2:

- **README:** the set-up (no Postgres, the local migration), the environment table, "Database migrations".
- **`docs/claude/database-migrations.md`:** the new commands; that Wrangler, not drizzle-kit, migrates; additive migrations still; the batched-join rule; that a column can't become `NOT NULL` without a rebuild; that a table rebuild would cascade if `packages` ever gets a child table.
- **`docs/claude/environment-variables.md`:** no `DATABASE_URL`, no Hyperdrive override.
- **`docs/qa/README.md`, `docs/agents/domain.md`, `CLAUDE.md`:** wherever they name Postgres, `DATABASE_URL` or docker compose.

## Done when

- `pnpm lint`, `pnpm typecheck`, the api and web suites and the Playwright specs that write pass, from a fresh clone with no Docker.
- No tracked file outside the copy script, old specs and plans mentions Postgres, Hyperdrive or `DATABASE_URL` as current.
- Production serves from D1 and R2, the check found no difference, and the Postgres instance is gone.
