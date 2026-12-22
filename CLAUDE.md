# Area guides

Before working in one of these areas, read its file in `docs/claude/`. Their rules aren't loaded otherwise.

- Skills (`.claude/skills`, `.agents/skills`, `skills-lock.json`): `skills.md`.
- Bumping `@miden-sdk/*`: `upgrading-miden.md`, then `examples.md`, `script-templates.md`, `masm-highlighting.md`.
- Saved projects, the Projects submenu, resumable tutorials, `PlaygroundProjects`, network resets, two tabs and the workspace claim: `saved-projects.md`.
- Mainnet sandbox (`mm`), Bread Wallet, fees, network notes, built-in note scripts, note verification: `mainnet-sandbox.md`.
- MockChain sandbox (`mmck`), `lib/mock-chain.ts`, the mock client as the app's client, its saved chain: `mockchain-sandbox.md`.
- Guardian wallets (`hooks/use-multisig.ts`, `lib/multisig-*.ts`): the Guardian bullets of `upgrading-miden.md`. Bread Wallet as their signer is planned, not built: `spec/bread-guardian-signer.md`, to implement only when the user asks.
- Home-page examples, `apps/api/examples`: `examples.md`.
- Read-only procedures, the Invoke button: `read-only-procedures.md`.
- Account upgrades, the Upgrade Manager built-in, `accountBuilderFor`, the deploy dialog's Upgradable checkbox: `account-upgrades.md`.
- `apps/api/templates/*.masm`, `pnpm templates:check`, note scripts and the wallets that can consume them: `script-templates.md`.
- Script page (`/scripts/:id`): editor, console, diagnostics, tabs, shortcuts, its e2e specs, script owners (the owner token), shared links and forks: `script-editor.md`.
- The console's Simulate tab, `lib/simulation`, the mock client, `components/procedures`, storage slot values: `simulation.md`.
- Tutorial steps (`apps/web/components/tutorials`), adding a tutorial: `tutorial-copy.md`.
- Layout, responsive classes, dialogs, the app shell and its SDK-free entry, anything that renders on a phone: `phone-layout.md`.
- `packages/ui`, shadcn components, Base UI APIs (`render`, `Select`, dialogs), overlays: `ui-components.md`.
- The editor's MASM highlighting, `pnpm masm:sync`: `masm-highlighting.md`.
- `apps/web/cloudflare.config.ts`, `apps/web/vite.config.ts` and its build plugins, Vite/Para/SDK bumps, testing the built app: `vite-build.md`.
- `apps/api/db/schema.ts` (every change ships with its migration), D1 and R2 (`apps/api/db/packages.ts`, `lib/masp-store.ts`), Drizzle migrations, `drizzle-kit` bumps: `database-migrations.md`.
- `.env*` files, `.dev.vars`: `environment-variables.md`.
- `apps/api/cloudflare.config.ts`, `apps/api/wrangler.config.ts`: `environment-variables.md`, `database-migrations.md`.
- Node scripts, `process.loadEnvFile`, the root `build`/`dev`/`typecheck` scripts (`pnpm -r`), `pnpm add`/`remove`, Node and `@types/node` bumps: `node-tooling.md`.

# Rules that bite outside their area

- Tutorial steps name buttons, tabs, files and the console, and say where they sit. After renaming or moving any of them, grep `apps/web/components/tutorials`: no test catches stale copy.
- The example and sandbox specs launch an example through `apps/api`: run it on port 3001 next to the web app on 3000, or "Launch example" never navigates.
- Below 768 px the app has a phone layout. After any layout change, run the `e2e/mobile` projects (`mobile-safari`, `mobile-chrome`, `mobile-small`) and keep each page from overflowing down to 320 px.
- The app shell paints before the SDK and its WASM load, so the entry's static module graph (`main.tsx`, `routes.tsx`, `AppShell` and the `*View` modules it renders) imports nothing from `@miden-sdk/*` or `@getpara/*`, not even through an app hook: `vite build` fails otherwise. `phone-layout.md` has the rules.
- `packages/ui/src/components` holds stock shadcn components: never edit them. Layout tweaks go in `className` at the call site, global styles in `packages/ui/src/styles/globals.css`. This overrides the `shadcn` skill where it says to fix or restyle component files. Toasts use `sonner`, not the skill's `toast` component.
- Analytics events are an allowlist of names and fields in `apps/web/lib/analytics-events.ts`, shared by the app and the Worker's `/ingest`. Analytics Engine's columns are positional: append a field, never reorder or reuse one. An event never carries a script name, an id, an address or an error text. `spec/analytics-trial.md` and `spec/product-analytics-events.md` have the rest.
- The MockChain sandbox (`mmck`) has no node, prover, faucet, registry or wallet, and its client is a mock one. Outside its area this bites three ways: a new path that submits a transaction must prove a block and sync after it (`proveMockBlock`), or the transaction stays pending; an address the app shows or stores comes from `accountAddress` (`lib/web-client.ts`), not the React SDK's `normalizeAccountId`, which prints a MockChain account as a mainnet one (`mm1…`); and nothing may ask the chain for an account it doesn't hold or build an `RpcClient` there. `mockchain-sandbox.md` has the rest.
- In an e2e spec, after a switch to another network wait for the header badge to name it (`MockChain | #N`), not for a block number alone: the previous network's badge has one too, and against production the switch is slow enough for a click to land on the old page.
- Who a P2ID or P2IDE note pays is `noteTargetId(note)` (`lib/utils/note-target.ts`, SDK-free), from the `standard` field the SDK decoded when the note entered the app state. Never read a note's target from its `storage`: tutorial steps, the note page and the sync all go through the helper. A note with another script has no target (`""`), and neither has a swap order, the third standard kind (`kind: "pswap"`): read an order through `swapOrder(note)` (`lib/utils/swap-order.ts`, SDK-free), never its storage. Tutorial 8's own note keeps its hand decoding.
- A failed execution (a simulation, a preview, a consume) is read with `executionError(error)` (`lib/utils/execution-error.ts`, SDK-free): its `message` is the text to show, without miette's formatting, and `assertion.errorCode` is what to branch on, never the message's wording. The SDK gives the code only: no assertion text reaches the app (0.19.0).
- Use built-ins (`Object.groupBy`, with `lib` at `ES2024` in the api and web tsconfigs; `new Set`, `Object.fromEntries`, `crypto.randomUUID`), not `lodash` or `uuid`.

# Agent skills

## Mandatory skills

Every code change goes through the Matt Pocock skills (user, 2026-12-08):

1. `mattpocock-skills:tdd` writes the code, test first. A seam that a spec, an issue or an existing test already uses counts as agreed; confirm only a new one with the user.
2. `mattpocock-skills:code-review` against `main` runs before the PR opens; every finding is fixed or answered in the PR body.
3. `mattpocock-skills:pr` writes the PR body.

The plugin's other skills run whenever their trigger matches the task (`writing-for-agents` for `CLAUDE.md` and `docs/claude/`, `diagnosing-bugs` for a bug, `domain-modeling` for `GLOSSARY.md` and ADRs).

## Issue tracker

Issues live in GitHub Issues on `walnuthq/miden-playground`, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

## Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

## Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root, each created when `domain-modeling` first records a term or a decision. See `docs/agents/domain.md`.
