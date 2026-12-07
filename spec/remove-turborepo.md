# Remove Turborepo

Status: implemented on `chore/remove-turborepo` (2026-12-07, from `main` at 955bc1dd), not merged.

## Goal

Drop `turbo` and `turbo.json`, and run the three root scripts that used it (`build`, `dev`, `typecheck`) with plain pnpm. One PR, on a new branch in the main checkout (no git worktree). No new dependency. The PR is not merged as part of this plan: merging deploys to production and happens only on explicit request.

The decision is made. Vite+ was considered and rejected for now. Don't reopen either.

## Current state

Checked on pnpm 12.26.0, Node 26.14.0, turbo 2.11.13, wrangler 4.171.0.

### What Turborepo does here

- Root `package.json`: `"build": "turbo build"`, `"dev": "turbo dev"`, `"typecheck": "turbo typecheck"`, and `"turbo": "2.11.13"` in `devDependencies`. No other script, workflow or tool calls `turbo`.
- Packages with those scripts: `apps/web` (`miden-playground-web`), `apps/api` (`miden-playground-api`), `apps/status-page` (`status-page`). `packages/ui` only has `lint` and `format`, and `packages/typescript-config` has no scripts.
- `turbo run <task> --dry=json` shows `<NONEXISTENT>` for every `@workspace/ui` and `@workspace/typescript-config` task, so `dependsOn: ["^build"]` and `["^typecheck"]` order nothing. The three apps don't depend on each other.
- Env mode is `strict`. A task sees the variables in its `env` and `passThroughEnv` lists, plus a built-in set. Printed from a task in a scratch workspace, the built-in set let through `CI`, `GITHUB_TOKEN`, `NODE_OPTIONS`, `FORCE_COLOR`, `PATH`, `HOME`, `SHELL`, `LANG`, `TERM`, `TMPDIR` and `USER`, and dropped `NODE_ENV`, `DATABASE_URL`, `CLOUDFLARE_API_TOKEN`, `WRANGLER_LOG` and an unlisted `VITE_X`.
- The `dev` and `typecheck` tasks have no env list, so under `turbo dev` a shell `DATABASE_URL` or `NODE_ENV` never reaches `vite` or `wrangler dev`.
- `miden-playground-web#test:e2e` and `status-page#notify` in `turbo.json` are dead entries: no root script runs them through turbo. E2E runs as `pnpm test:e2e` in `apps/web`, and `notify` as `pnpm --filter status-page notify`.
- `"ui": "tui"` gives the dev TUI in a terminal. Without a TTY (an agent, CI) turbo already prints prefixed lines.

### Every `turbo` hit

`grep -rIn -i turbo .` without `node_modules`, `.git`, `.turbo` and `dist`. No hit in `.github`, `.claude/skills`, `.agents/skills`, `spec/`, `docs/qa`, `scripts/`, `apps/web/e2e` or `.vscode`.

| File                                                                | Hit                                                               | What happens                                                                   |
| ------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `turbo.json`                                                        | the whole file                                                    | Deleted                                                                        |
| `package.json` (lines 6, 7, 9, 18)                                  | three scripts, the devDependency                                  | Scripts replaced, dependency removed                                           |
| `pnpm-lock.yaml`                                                    | root importer entry, `turbo@2.11.13`, six `@turbo/*` packages     | Rewritten by pnpm, deletions only                                              |
| `.gitignore` (lines 14–15)                                          | `# Turbo`, `.turbo`                                               | Both lines removed                                                             |
| `CLAUDE.md` (line 23)                                               | `turbo.json` in the node-tooling index line                       | Reworded                                                                       |
| `README.md` (line 52)                                               | the `Turbo` row of the env table                                  | Row removed                                                                    |
| `docs/claude/node-tooling.md` (line 7)                              | the `<package>#<task>` rule                                       | Replaced by a root-scripts rule                                                |
| `docs/claude/simulation.md` (line 37)                               | `` `pnpm dev` (turbo) ``                                          | Reworded                                                                       |
| `apps/web/vite-env.d.ts` (line 5), `apps/web/.env.example` (line 6) | "the `miden-playground-web#build` env list in turbo.json"         | Comment shortened                                                              |
| `apps/status-page/process-env.d.ts` (line 2), `.env.example` (7–8)  | "the `status-page#*` env lists in turbo.json"                     | Comment shortened                                                              |
| `apps/status-page/README.md` (lines 276–277)                        | "`status-page#build` is marked `"cache": false` in `turbo.json`…" | Paragraph removed                                                              |
| `packages/ui/tsconfig.lint.json` (line 6)                           | `"include": ["src", "turbo"]`                                     | `"turbo"` dropped: a leftover of the shadcn template, the folder doesn't exist |
| `AGENTS.md` (root, git-ignored, 10 lines)                           | the block turbo writes when it sees an agent                      | Local file deleted. Not in the PR. The `AGENTS.md` line in `.gitignore` stays  |
| `.turbo/` (root and four packages, git-ignored)                     | local cache and logs                                              | Deleted locally. Not in the PR                                                 |
| `plans/005`, `plans/007`, `plans/023`, `plans/README.md`            | historical mentions in shipped plans                              | Left as they are                                                               |
| `apps/api/cloudflare-env.d.ts`                                      | `Whisper_Large_V3_Turbo`                                          | Unrelated, ignored                                                             |

### CI

No workflow calls `turbo` by name, restores `.turbo`, or has `turbo.json` in a path filter. Three workflows reach turbo through the root script, always with a cold cache:

- `checks.yml`, `deploy-web-cloudflare.yml`, `deploy-api-cloudflare.yml`: the `Typecheck` step runs `pnpm typecheck`.

Everything else already bypasses it: `pnpm lint`, `pnpm --filter … test`, `pnpm run deploy` and `pnpm db:migrate` with `working-directory`, `pnpm --filter status-page build` and `notify`, `pnpm --filter miden-playground-web masm:check`.

## Changes, file by file

### `package.json`

```json
"build": "pnpm -r run build",
"dev": "pnpm -r --parallel run dev",
"typecheck": "pnpm -r run typecheck",
```

Remove `"turbo": "2.11.13"` from `devDependencies` with pnpm (see "Removing the dependency"), not by hand.

Why these flags, from runs on pnpm 12.26.0:

- `pnpm -r run <script>` from the root skips the root package (`Scope: 5 of 6 workspace projects`) and the packages without the script, so it runs the three apps and can't recurse into itself.
- Independent packages run at the same time: the default `--workspace-concurrency` is 4 and there are three apps. No concurrency flag is needed. `--workspace-concurrency=1` runs them one by one and drops the prefixes. `Infinity` is not accepted on this version (`invalid digit found in string`).
- Failure: the first failing package stops the run. pnpm sends SIGTERM to the scripts still running and exits 1 (`ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL`). `--no-bail` would let the others finish and still exit 1. Keep the default, which is what turbo did.
- Output without a TTY (CI, an agent): one line per output line, prefixed `apps/web typecheck: …`, interleaved. In a terminal, the default reporter draws one box per package, collapses long output while it runs, and prints the failing package's output in full at the end. `--stream` forces prefixed lines in a terminal too. It isn't needed for `build` and `typecheck`.
- `--parallel` for `dev`: it ignores concurrency and topology and streams prefixed lines, which is what long-running servers need. `apps/status-page`'s `dev` starts with its probe and the others don't wait for it.
- Ctrl-C: the terminal signals the whole process group. Tested by sending SIGINT to the group of `pnpm -r --parallel run dev` with three servers: each server got SIGINT, pnpm exited within 60 ms, and no process or port was left.
- Killing only pnpm's PID (`kill <pid>`, SIGINT or SIGTERM) leaves the servers running: pnpm exits without forwarding the signal. turbo did forward SIGTERM to its tasks. So a background `pnpm dev` is stopped by port: `kill $(lsof -ti tcp:3000 -sTCP:LISTEN) $(lsof -ti tcp:3001 -sTCP:LISTEN)`, and the status page's Vite port (5173 by default) the same way.

Those dev checks ran on a scratch workspace with stand-in servers, because ports 3000 and 3001 were held by dev servers already running on the machine. The verification section repeats them on the real apps.

### `turbo.json`

Delete.

### `.gitignore`

Remove the `# Turbo` comment and the `.turbo` line.

### `CLAUDE.md` (index line 23)

```md
- Node scripts, `process.loadEnvFile`, the root `build`/`dev`/`typecheck` scripts (`pnpm -r`), `pnpm add`/`remove`, Node and `@types/node` bumps: `node-tooling.md`.
```

### `docs/claude/node-tooling.md`

Replace the `turbo.json` bullet with:

```md
- The root `build`, `dev` and `typecheck` scripts are `pnpm -r run <script>`: they run that script in every package that has one (`apps/web`, `apps/api`, `apps/status-page`), at the same time, with the whole shell environment and no cache. A new package joins by defining the script. Stop a background `pnpm dev` by port (`lsof -ti tcp:3000`, `tcp:3001`), not by pnpm's PID: pnpm exits without stopping the servers it started.
```

### `docs/claude/simulation.md` (line 37)

Only the last sentence of the bullet changes. Wrangler, not turbo, is what keeps the shell's value out: a shell `API_COMPILE_URL` didn't reach a plain `wrangler dev` either (the API's `GET /` still answered `http://localhost:8080`).

Old: ``the shell's variable doesn't reach it through `pnpm dev` (turbo) or over `.env.local`.``

New: ``the shell's variable doesn't reach it: `wrangler dev` takes `vars` from `wrangler.jsonc` and the `.env` files, not from the shell.``

### `docs/claude/environment-variables.md`

Nothing in it is wrong after the change. Extend one sentence of the `apps/api` bullet, because the root script no longer filters:

Old: ``A remote `DATABASE_URL` exported in the shell (e.g. for a drizzle-kit command) also redirects a `wrangler dev` started from that shell.``

New: ``A remote `DATABASE_URL` exported in the shell (e.g. for a drizzle-kit command) also redirects a `wrangler dev` started from that shell, the root `pnpm dev` included: start it with `env -u DATABASE_URL pnpm dev` when in doubt.``

### `README.md`

Remove the `Turbo` row from the environment variables table (line 52). The sentence under it, "Keep an app's files in sync when adding a variable", stays.

### `apps/web/vite-env.d.ts`

```ts
// Build-time variables, inlined by `vite build`: see .env.example.
// Keep in sync with .env.example and .env.production.
```

### `apps/web/.env.example`

```sh
# Keep in sync with .env.production and vite-env.d.ts.
```

### `apps/status-page/process-env.d.ts`

```ts
// Read from .env.local locally (scripts/load-env.ts): see .env.example.
// Keep in sync with .env.example.
```

### `apps/status-page/.env.example`

```sh
# Keep in sync with process-env.d.ts.
```

### `apps/status-page/README.md`

Remove the two-line paragraph that starts "`status-page#build` is marked `"cache": false`". Nothing caches a build any more.

### `packages/ui/tsconfig.lint.json`

`"include": ["src"]`.

### Removing the dependency

`docs/claude/node-tooling.md` has the rule: after `pnpm remove`, pnpm can prune a package directory the lockfile still needs.

1. Edit the three scripts first, so nothing calls `turbo` once it's gone.
2. From the root: `pnpm remove turbo` (add `-w` if pnpm asks for it at the workspace root).
3. `git diff --stat pnpm-lock.yaml`, then read the diff: deletions only, the `turbo` importer entry, `turbo@2.11.13` and the six `@turbo/*` packages. Any added or changed version means pnpm re-resolved something: restore the lockfile (`git checkout pnpm-lock.yaml`), remove the `turbo` line from `package.json` by hand and run `pnpm install` instead. Don't touch `minimumReleaseAge` settings.
4. `pnpm install --frozen-lockfile --force`, then the verification below. A build that "failed to resolve" a package at this point is the pruning problem, and this command is the fix.
5. The area guide's clean check (frozen install and build in a temporary `git worktree`) is not part of this plan: worktrees are used only on request. The PR's `Lint, typecheck and test` check does a clean frozen install on the new lockfile.
6. Delete the local leftovers: `rm -rf .turbo apps/*/.turbo packages/*/.turbo`, and the root `AGENTS.md` after checking it holds nothing but the `turborepo-agent-rules` block (it is git-ignored and turbo wrote it).

## Behaviour changes

### Environment

With plain pnpm every shell variable reaches every script. Per list in `turbo.json`:

- `miden-playground-web#build` (`env`: `NODE_ENV`, seven `VITE_*`): no change for these, they already came through. The app reads no other variable (`import.meta.env.VITE_*` matches the list, `vite.config.ts` reads none). An unlisted `VITE_*` in the shell now reaches `vite build`, but nothing reads it, so it isn't inlined. Production builds never went through turbo: the deploy workflow runs `pnpm run deploy` in `apps/web`.
- `miden-playground-api#build` (`passThroughEnv`: `NODE_ENV`, `WEB_URL`, `API_COMPILE_URL`, `API_REGISTRY_URL`, `DATABASE_URL`): no change for these. `CLOUDFLARE_*` and `WRANGLER_*` variables now reach `wrangler deploy --dry-run`, which uploads nothing. The build's vars come from `env.production` in `wrangler.jsonc` either way.
- `status-page#build` (`env`: `WEB_URL`, `API_URL`, `STATUS_PAGE_URL`, `STATUS_PAGE_BASE`, `GITHUB_REPOSITORY`): no change. These are all the variables the probe and `vite.config.ts` read.
- `status-page#notify`, `miden-playground-web#test:e2e`: never ran through turbo, no change.
- `dev` (no list): this is the real change.
  - A shell `DATABASE_URL` now reaches `wrangler dev` through the root `pnpm dev` and points the local API at that database. Checked on a plain `wrangler dev` with a bogus shell value: a database-backed route answered 500 instead of 404. Under `turbo dev` it was dropped. The local e2e recipe `env -u DATABASE_URL pnpm dev` was written for `apps/api`, where turbo never applied. It is now also the way to start the root script safely.
  - A shell `NODE_ENV` now reaches `vite` and `wrangler dev` (the API's `GET /` echoed the shell's value).
  - A shell `WEB_URL`, `API_COMPILE_URL` or `API_REGISTRY_URL` still doesn't reach `wrangler dev`, unless `CLOUDFLARE_INCLUDE_PROCESS_ENV=true` is set.
  - A shell `WEB_URL` or `API_URL` now reaches the status page's probe in `pnpm dev`, which is what its README already describes for a direct run.
  - A shell `VITE_*` now overrides the `.env` files in `vite` dev, as it already did for `pnpm dev` in `apps/web`.

Doc notes that become wrong: the README `Turbo` row, the four "keep in sync with turbo.json" comments, the status page README's cache paragraph, the `<package>#<task>` rule, and "(turbo)" in `simulation.md`. None becomes unnecessary beyond those: the `DATABASE_URL` warning in `environment-variables.md` gets wider, not narrower.

### Everything else

- No cache: an unchanged `pnpm build` or `pnpm typecheck` runs again in full (see timings).
- No dev TUI: `pnpm dev` prints interleaved lines prefixed `apps/web dev:`, `apps/api dev:`, `apps/status-page dev:`.
- A background `pnpm dev` must be stopped by port (see above).
- `apps/status-page` stays in root `dev` and `build`, probe included, as today.
- CI: the `Typecheck` step of three workflows prints pnpm's prefixed lines instead of turbo's summary. Same commands, same exit code on failure, nothing cached before or after.
- turbo no longer rewrites the root `AGENTS.md` on each agent run.

## Measured timings

Apple M3 Pro, 12 cores, wall time, dev servers running on 3000 and 3001 (the status page probe found both up). "Cold" for turbo is `--force`.

| Command          | turbo, cold | turbo, warm | plain pnpm (`pnpm -r run …`) |
| ---------------- | ----------- | ----------- | ---------------------------- |
| `pnpm typecheck` | 2.1 s       | 0.5 s       | 1.3 s and 1.5 s (two runs)   |
| `pnpm build`     | 42.2 s      | 2.6 s       | 40.9 s                       |

- The warm turbo build still ran the status page (`cache: false`, about 2 s). The other two apps were restored from the cache.
- The cost of losing the cache: about 40 s for a `pnpm build` with no change, and about 1 s for a `pnpm typecheck`. A build after any edit to `apps/web` costs the same as today, since the web build is the 40 s.
- Both builds printed the same 260 `dist/` files with the same hashed names.

## Verification

Before starting, check the ports: `lsof -nP -iTCP:3000 -iTCP:3001 -sTCP:LISTEN`. If servers the agent didn't start hold them, ask before stopping anything. Don't edit `apps/web` or stash while an e2e run is going.

1. `pnpm lint` (after `pnpm exec oxfmt` on every edited `.md` file).
2. `pnpm typecheck`: three `Done` lines, exit 0. Then break a type in one app, confirm exit 1 and the error in the output, and undo it.
3. `pnpm build`: exit 0, `apps/web/dist`, `apps/api/dist` and `apps/status-page/dist` written.
4. `pnpm --filter miden-playground-api test` and `pnpm --filter miden-playground-web test`.
5. `grep -rIn -i turbo . --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist`: only the `plans/` hits, this spec and `cloudflare-env.d.ts` are left. `ls node_modules/.bin/turbo` fails.
6. `env -u DATABASE_URL pnpm dev` in the background, with the Docker services up (`api-postgres-1`, api-compile). Then:
   - `curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/` answers 200, and `curl -s http://localhost:3001/` answers JSON with `"NODE_ENV":"development"`.
   - The log has lines from all three packages.
   - In `apps/web`: `pnpm test:e2e e2e/example-counter-contract.spec.ts --project=chromium`. It launches the counter example through the API and needs no wallet. This is the proof that both servers work under the new script. Don't run the full suite.
   - Stop the servers by port, then check that 3000, 3001 and the status page's port are free and no `vite` or `wrangler` process of this run is left.
7. Ctrl-C in a real terminal can't be done by an agent. Send SIGINT to the process group of a `pnpm dev` started in its own group (Node `spawn` with `detached: true`, then `process.kill(-pid, "SIGINT")`) and check the same three ports are free. Say in the PR that the interactive Ctrl-C is left for a person to try.
8. The built app, as `docs/claude/vite-build.md` describes: in `apps/web`, `vite build --mode development && wrangler dev --port 3000` (the dev servers stopped, the API still needed on 3001: `env -u DATABASE_URL pnpm dev` in `apps/api`), then the same single spec against it. This PR touches no Vite, Para or SDK version, so one spec is enough here.

Report what ran and what didn't in the PR body. No Claude attribution in commits or the PR.

## Rollback

`git revert` of the PR's commit, then `pnpm install --frozen-lockfile`. That restores `turbo.json`, the scripts, the dependency and the lockfile entries. turbo rebuilds `.turbo` and the root `AGENTS.md` by itself on its next run. Nothing is deployed differently either way: no deploy uses the root `build`, and the deployed apps don't change.

## Open decisions

1. Should root `dev` and `build` keep running `apps/status-page` and its network probe? The plan keeps today's behaviour. Dropping it would be `pnpm -r --filter '!status-page' run dev` (and the same for `build`), with `pnpm --filter status-page dev` for the status page. It would make `pnpm dev` start two servers, not three, and keep the probe out of a local build.
2. `packages/ui/tsconfig.lint.json` is referenced by nothing in the repo. The plan only drops `"turbo"` from its `include`. Deleting the file is a separate cleanup, not done here.
