# The API keeps its scripts in D1 and their compiled packages in R2

The API's scripts moved on 2026-12-22 from a managed Postgres, which ran all day and was reached through Hyperdrive, to D1, Cloudflare's serverless SQLite, which has no idle cost and needs no connection. A compiled package (`.masp`) can pass D1's 2,000,000 bytes a row, so packages left the row for the R2 bucket `miden-playground-masp` (binding `MASPS`), one object per package at `<id>.masp`. The registry (`walnuthq/miden-source-code-verification`, its ADR 0018) made the same move the day before.

## Decisions

- **D1 in production, Wrangler's local D1 and R2 everywhere else**, tests included. The API is only a Worker, so there is no storage interface, no second SQL dialect and no `node:sqlite`: the code uses `drizzle-orm/d1` directly.
- **The object is written before the row that describes it, and removed after the row is**, in `db/packages.ts` only, since D1 and R2 share no transaction. A compile puts the package, then updates the row. A failed compile updates the row (`error`, the zero commitment), then deletes the object. A delete removes the row, then the object; a failed object delete is logged and leaves an orphan, which costs only storage.
- **A fork lands whole or not at all**: its objects are copied first, its rows inserted in one `db.batch`, and its new objects deleted if anything fails. A fork of a script whose package is gone meanwhile fails with `502` rather than storing a compiled copy without one. An import stays as it was: drafts inserted, then compiled one by one.
- **Only a `compiled` row has a package to read** (`packageMasp`); any other answers `masp: ""` without asking R2.
- **A row is refused past 1,900,000 bytes** of serialised values, with `413`, before anything is written. D1 stored a row of 2,100,000 bytes when tried, but its documented limit is the one the API keeps to.
- **Ids from requests are lowercased** (`storedId`): Postgres's `uuid` ignored case, SQLite's text doesn't. Times are whole milliseconds, as the API already answered them.
- **The deploy token applies the migrations** (`wrangler d1 migrations apply`, D1 Edit) before each deploy.
- **`WRITES_PAUSED` stays**: the pause built for the move answers `503` on every route that writes, for any later maintenance that must find the scripts unchanged (README, "Pausing writes").

## Accepted

- If a compile's row update fails after its `put`, the row describes the new object (old commitment, new package) until the next compile. The request fails.
- Accepted by the owner on 2026-12-21: two compiles of one script that finish at the same moment, from two tabs for example, can leave the row and the object of different builds, or a compiled row without its object, until the next compile. A failed compile racing a successful one can also delete the other's object.
- Local scripts in a developer's old Postgres weren't carried over: everyone started from an empty local D1.

## The move

Writes were paused for 17.5 minutes (00:17:29 to 00:34:56 UTC). A one-off script copied every row and object from Postgres (161 scripts, 155 packages), objects before rows, then compared both sides by hash: no difference. After the deploy, the 161 scripts and their exports answered exactly as they had on Postgres. The rehearsal on a scratch database and bucket showed that a fork of 16 rows at the size limit, each with a 900 KB package, is read in one answer and inserted in one batch, inside a Worker. The copy script was removed after the move; it is in the history at `apps/api/scripts/copy-from-postgres.ts`, before this ADR's commit.
