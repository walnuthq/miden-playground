<p align="center">
  <h1 align="center">Miden Playground</h1>
</p>
<p align="center">
  <strong><i>Learn, Build and Deploy Miden smart contracts from a browser IDE.</i></strong>
  <img width="1392" alt="Miden Playground app screenshot" src="screenshot.png">
</p>

This is the source code that runs the [Miden Playground](https://playground.miden.xyz) web application. Below you will find the docs on how to contribute to the project and get it up and running locally for further development.

Miden Playground is brought to you by [Walnut](https://www.walnut.dev).

## ⚙️ Installation

The app requires the following dependencies:

- [NodeJS](https://nodejs.org/) >= 26
- [pnpm](https://pnpm.io/) >= 12

## 👩‍💻 Local Development

For contributing to the project, you can quickly get the application running by following these steps:

Clone this repository:

```sh
git clone https://github.com/walnuthq/miden-playground.git
```

Install dependencies:

```sh
pnpm install
```

Start up the app and see it running at http://localhost:3000

```sh
pnpm dev
```

### Environment variables

Every variable is optional locally: unset ones fall back to local defaults (localhost services), or disable the feature (Para, analytics). Each app documents its variables in a committed `.env.example`, to copy to `.env.local` for local overrides:

|                   | `apps/web` (Vite SPA + Worker)             | `apps/api` (Hono on Workers)                                                                                 | `apps/status-page` (Vite, probe scripts)                     |
| ----------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Local overrides   | `.env.local`                               | `.env.local`                                                                                                 | `.env.local`                                                 |
| Local defaults    | `lib/constants.ts`                         | `LOCAL` in `cloudflare.config.ts`                                                                            | `scripts/probe.ts`, `vite.config.ts`                         |
| Production values | `.env.production`, inlined by `vite build` | `PRODUCTION` in `cloudflare.config.ts`, `WRITES_PAUSED` as a secret                                          | `env` in `deploy-status-page.yml`, Slack webhook as a secret |
| Types             | `vite-env.d.ts`                            | generated from `cloudflare.config.ts` by `pnpm typecheck`; the secret and the rate limiter's in `lib/app.ts` | `process-env.d.ts`                                           |

Keep an app's files in sync when adding a variable. `apps/web/.dev.vars` only holds the Worker's `ANALYTICS_HOSTNAME`, for `pnpm dev`; the app's `VITE_*` variables come from the `.env` files (local `.env*.local` files with the old `NEXT_PUBLIC_*` names are silently ignored, so the app falls back to its defaults). Don't add one to `apps/api`: `cf dev` ignores `.env` files there when a `.dev.vars` exists.

```sh
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env.local
cp apps/status-page/.env.example apps/status-page/.env.local
```

The API keeps its scripts in [D1](https://developers.cloudflare.com/d1/) and their compiled packages in [R2](https://developers.cloudflare.com/r2/). Locally, `cf dev` simulates both, under `apps/api/.cloudflare/state`: there is nothing to install or start. `pnpm dev` applies the pending migrations of `apps/api/drizzle` first. After pulling a new one, restart it, or apply it to the running API (see [Database migrations](#database-migrations)):

```sh
pnpm --filter miden-playground-api db:migrate:local
```

To start over with no script, stop the API and delete `apps/api/.cloudflare/state`.

Scripts are compiled by a separate service, api-compile (from
[miden-source-code-verification](https://github.com/walnuthq/miden-source-code-verification)),
which the API reaches at `API_COMPILE_URL` (`http://localhost:8080` by
default). Without it, the examples still launch (their packages are
precompiled), but compiling a script fails.

### Local node setup

When running the app locally, you can use the playground against a local node by selecting the "New Local sandbox" option, learn how to launch [miden-node](https://github.com/0xMiden/miden-node) following this guide: https://docs.miden.xyz/builder/develop/tutorials/miden_node_setup/

## 🚀 Deploying

Both apps run on [Cloudflare Workers](https://workers.cloudflare.com/) and are deployed by GitHub Actions when a PR is merged to `main`, each only when its sources change:

- [`deploy-web-cloudflare.yml`](.github/workflows/deploy-web-cloudflare.yml) builds `apps/web` with Vite and deploys the `miden-playground-web` Worker (`cf deploy`, configured in `apps/web/cloudflare.config.ts`), which serves the build as static assets, does the SPA fallback and records analytics events (`/ingest`). Its build variables are committed in `apps/web/.env.production`.
- [`deploy-api-cloudflare.yml`](.github/workflows/deploy-api-cloudflare.yml) applies the pending database migrations, then deploys the `miden-playground-api` Worker (`cf deploy --mode production`). Its variables, D1 and R2 bindings, and custom domain are in `apps/api/cloudflare.config.ts`.

Both workflows can also be run manually (_Run workflow_ in the Actions tab), and need the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets. The token needs the D1 Edit permission, for the api workflow's migrations.

The API's Worker declares its Durable Object under `exports`, and Cloudflare refuses a later deploy that goes back to Wrangler's `migrations`. To return it to Wrangler, restore `apps/api/wrangler.jsonc` with `"exports": { "RateLimiter": { "type": "durable-object", "storage": "sqlite" } }` in place of `migrations`.

### Database migrations

The api workflow applies the pending migrations (`apps/api/drizzle`, generated by [Drizzle](https://orm.drizzle.team/)) to the production D1 database with `cf d1 migrations apply` (`pnpm db:migrate`), then deploys the Worker. `cf` records what it applied in the database's `d1_migrations` table. A migration that fails is rolled back and stops the deploy.

Until the deploy finishes, and for longer if it fails, the Worker still running is the previous version, on the new schema. So each migration must keep working with the code already deployed. Adding a table, or a column that is nullable or has a default, is safe. Renaming or dropping something takes two releases: first ship code that no longer uses it, then the migration that removes it (as `packages.rust` was dropped).

After editing `apps/api/db/schema.ts`, generate a migration with `pnpm --filter miden-playground-api db:generate --name <what_it_does>`, read its SQL, apply it with `db:migrate:local`, and commit it with the schema change. SQLite changes a column by rebuilding its table: `docs/claude/database-migrations.md` says what to check then. Never change production's tables by hand: it bypasses `d1_migrations`. To undo a bad write, D1's [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) restores any minute of the last 30 days, but not the packages in R2.

To try a build of `apps/web` before merging, upload it as a preview version with the `qa` alias and test it on `https://qa-miden-playground-web.walnuthq.workers.dev`:

```sh
pnpm --filter miden-playground-web upload --preview-alias qa
```

Use that alias, not a version's own preview URL: Para's production key rejects any other origin (403 `origin not authorized`, and the app stays blank because Para's provider never initializes). The production API and registry allow that alias in CORS too, so every tutorial and example runs on it. For the same reason, a production build served locally (`pnpm preview`) is blank. To test a build locally, build it in development mode, so that it takes your BETA Para key (`VITE_PARA_API_KEY` in `.env.local`, see `.env.example`) instead of the production one in `.env.production`, and serve it on port 3000: `pnpm exec cf build --mode development && pnpm exec vite preview` in `apps/web`. Para's test accounts only exist in BETA, so the e2e Para tests skip themselves on the `qa` alias.

### Pausing writes

For a maintenance that must find the stored scripts unchanged, such as moving the database, set the API's `WRITES_PAUSED` secret to anything. Every route that creates, compiles, forks, imports or deletes a script then answers `503` with `Retry-After: 60` and a plain text message, before the rate limit, the body and the database. Reading, exporting and verifying go on. Unset or empty, nothing is paused; any other value pauses, `0` and `false` included.

It's a secret, not a variable of `cloudflare.config.ts`: setting or deleting it takes effect at once, with the code already deployed, and a deploy in between keeps it. From `apps/api`:

```sh
pnpm exec cf workers secrets update WRITES_PAUSED --worker miden-playground-api --type secret_text   # pause: type any value
pnpm exec cf workers secrets delete WRITES_PAUSED --worker miden-playground-api                      # resume: confirm
```

A write already under way when the pause starts still changes the scripts. api-compile gives up on a compile after 2 minutes (`COMPILE_TIMEOUT_MS` in its Worker), but an import compiles up to 16 scripts in turn. Locally, set `WRITES_PAUSED` in `apps/api/.env.local`.

## 📈 Status

The health of the deployed services is published at [walnuthq.github.io/miden-playground](https://walnuthq.github.io/miden-playground/), rebuilt every 30 minutes by GitHub Actions. See [`apps/status-page`](apps/status-page/README.md) for what it checks and how to configure it.

## 🤗 Contributing

Miden Playground is built and maintained by a small team, so we would definitely love your help to fix bugs, add new features and improvements. Head on to the [issues tab](https://github.com/walnuthq/miden-playground/issues) to find a list of open contributions.

Before you submit a pull request, please make sure there isn't an existing [GitHub issue](https://github.com/walnuthq/miden-playground/issues). If there isn't, create one first to discuss the best way to approach it and also get some feedback from the team.

Once you are about to submit a pull request, prefix the name with either `chore:` (small improvements and regular maintenance), `fix:` (bugs and hot fixes), or `feat:` (new features) to help us quickly look up the type of the issue from the Git history.

### Coding conventions

The project is already pre-configured with [oxlint](.oxlintrc.json) for linting, [oxfmt](.oxfmtrc.json) for formatting, and [TypeScript](tsconfig.json). Here are some useful commands you can run to ensure your changes follow the project's coding conventions:

Check for any linting or formatting issues:

```sh
pnpm lint
```

Format the code and apply safe fixes:

```sh
pnpm format
```

Check for any TypeScript issues:

```sh
pnpm typecheck
```

Every pull request to `main` runs [`checks.yml`](.github/workflows/checks.yml) (lint, typecheck and the unit tests), and branch protection requires it to pass before merging. The deploy workflows run the same checks again before they migrate or deploy.

### Tests

Unit tests (`node:test`, plain node) cover the web app's pure helpers, such as the compile diagnostics parser, the console's output cleanup, the MASM vocabulary and the manifest patch. `masm:check` reports when the MASM vocabulary is out of date with the assembler:

```sh
pnpm --filter miden-playground-web test
pnpm --filter miden-playground-web masm:check
```

The end-to-end tests (Playwright) run the tutorials, the examples and the script editor against a live Playground on testnet, with the app on port 3000 and the API on port 3001. See [`apps/web/e2e`](apps/web/e2e/README.md).

## License

[MIT](LICENSE)
