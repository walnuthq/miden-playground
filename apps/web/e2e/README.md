# End-to-end tests

Playwright tests for the tutorials, the examples, the script editor (`script-*.spec.ts`: header, Explorer, diagnostics, console layout, shortcuts, MASM highlighting, editor settings), a tutorial's panel next to the script page (`tutorial-layout.spec.ts`: the compact Explorer at 1280 px, the panel's saved width), sharing (`share-and-fork.spec.ts`: a second browser context opens a script's link read-only, is refused by the API, then forks it), the network badge when the node is unreachable (`node-health.spec.ts`: the node's requests are aborted with `context.route`), guardian wallets (`guardian-wallet.spec.ts`: deploys one in a Testnet sandbox, copies its signer key, deletes it and restores it from Miden Guardian with the key; it needs `VITE_GUARDIAN_ENDPOINT_URL`) and the phone layout (`mobile/`). They run against a live Playground. Those that need a real network run on testnet, where transactions are proven and submitted for real: expect minutes per test. The others start on the MockChain and take seconds ([Where a test starts](#where-a-test-starts)). Spec files run in parallel on 8 workers, and so do the tests of `mockchain-sandbox.spec.ts`: about 8 minutes for the suite, all four projects, on a 12-core Mac with a good connection. A slow connection adds minutes, and so do tests that time out and retry. Testnet's prover and RPC time out now and then: a failed step is retried in place ([Failures and retries](#failures-and-retries)), then a failing test gets one retry, and one that passes on it is reported as flaky. The run stops at the fifth test that failed on its retry too (`--max-failures=0` runs everything), and before the first one when the Playground doesn't answer; when testnet's node doesn't, it only warns. See `playwright.config.ts` for why 8, and what specs can share.

## Prerequisites

1. Install Playwright's browsers once: `pnpm exec playwright install chromium webkit` (WebKit for the iPhone project).
2. Start the Playground (`pnpm dev` in `apps/web`, port 3000), unless you set `PLAYWRIGHT_BASE_URL`.
3. For the specs that create scripts on the API, start `apps/api` too (`pnpm dev` in `apps/api`, port 3001), which migrates its local database as it starts. The examples, tutorials 6, 9 and 10, which start with the counter example's packages (`apps/api/examples`; 10 with the count-reader template too), tutorials 7, 8, 11, 12, 13 and 14 and the script editor specs assemble MASM sources on the API, so they also need the compile service.
4. For the specs that use Bread Wallet, install it from the repo root with `pnpm bread-wallet`. It downloads the version pinned in `.bread-wallet/version` to `.bread-wallet/extension` (gitignored). Each run warns when it's missing or outdated. `pnpm bread-wallet latest` upgrades to the newest [wallet release](https://github.com/0xMiden/wallet/releases) and pins it: commit `.bread-wallet/version` once the Bread specs pass, the opt-in `bread-send.spec.ts` included (`E2E_BREAD_SEND=1`, see below).

## Environment variables

| Variable                              | Required | Description                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BREAD_EXTENSION_DIR`                 | No       | Absolute path to an unpacked Bread Wallet extension, instead of `.bread-wallet/extension`.                                                                                                                                                                                                                                                                         |
| `BREAD_PROFILE_DIR`, `BREAD_PASSWORD` | No       | Run on a copy of a Chromium profile where Bread is already onboarded (e.g. a funded wallet) instead of onboarding a new wallet per test. The profile must come from Playwright's Chromium. Its cached service worker is dropped before each launch: after a Bread update, Chromium would go on running the old version ("Failed to fetch", "Balance unavailable"). |
| `BREAD_PROFILE_IN_PLACE`              | No       | `1`: run on the `BREAD_PROFILE_DIR` profile itself, not a copy. Needed for a wallet on a real chain (Mainnet), whose state must persist across runs. Tests sharing it can't run in parallel: add `--workers=1`.                                                                                                                                                    |
| `E2E_BREAD_SEND`                      | No       | `1`: also run `bread-send.spec.ts`, skipped otherwise. It tests Bread's own Send screens, which `pnpm qa-wallet fund` clicks through: run it after a Bread Wallet bump and before a QA wallet top-up.                                                                                                                                                              |
| `PARA_EMAIL`                          | No       | Para test account for tutorial 4 (default `playground-e2e@test.getpara.com`).                                                                                                                                                                                                                                                                                      |
| `PLAYWRIGHT_BASE_URL`                 | No       | Deployment to test (default `http://localhost:3000`).                                                                                                                                                                                                                                                                                                              |

**Specs using Bread Wallet are skipped, not failed, when Bread Wallet isn't installed.** A run that reports `skipped` didn't test anything. These specs are tutorials 3, 4, 8, 9 and 11, the Miden Bank example, `wallet-failure.spec.ts`, `bread-funding.spec.ts`, `bread-connect.spec.ts` and `bread-send.spec.ts`. That last one is opt-in: every run reports it as skipped unless `E2E_BREAD_SEND=1`.

Para test accounts only exist in Para's BETA environment (local dev), so tutorial 4 is also skipped against production.

## Running

```sh
pnpm bread-wallet                              # from the repo root
cd apps/web
pnpm test:e2e                                  # all specs
pnpm test:e2e:quick                            # only the tests that start on the MockChain
pnpm test:e2e e2e/example-miden-bank.spec.ts   # one spec
pnpm test:e2e --project=chromium               # desktop specs only
pnpm test:e2e --project=mobile-safari          # phone specs on WebKit (iPhone 14)
```

## The quick run

`pnpm test:e2e:quick` runs every test that starts on the MockChain, and no other, on the four projects. It takes the same arguments as `pnpm test:e2e` (`--project`, a file name, `--workers`), and passes with testnet unreachable. It takes about 5 minutes, against 8 for the full run. Run it while working on the script editor, a menu, a dialog, or a tutorial that runs on the MockChain.

A test is in it because of where it takes `test` from ([Where a test starts](#where-a-test-starts)), so there is nothing to tag. In a quick run, the `test` of `base-test.ts` and `bread.ts` declares nothing (`quick.ts`): their tests aren't listed as skipped, and no Bread Wallet browser starts. `quick-run.spec.ts`, in the `chromium` project of both runs, compares their lists, and fails if the quick one has another test or lacks one. It reads each test's start in its spec's imports, so a spec imports its `test` from one of the three files rather than extending one.

It doesn't cover:

- the tutorials and examples that run on testnet, and deploys there;
- Bread Wallet, and signing with Para;
- the first visit, which opens a Testnet sandbox, the node's health, and the header of a tutorial that needs a wallet;
- most of saved projects (`projects`), opening a project's link (`project-link`), and two tabs on one workspace (`multi-tab-workspace`). It has a MockChain sandbox's projects, and most of `workspace-switch`;
- the state left by an earlier version, but for `legacy-components` and `retired-built-ins`.

The full run is still needed before merging a change to any of these, to what every transaction goes through, to the app's start, or to the version of the SDK or Bread Wallet.

It isn't offline. It needs the web app and the API, local or those of `PLAYWRIGHT_BASE_URL`: scripts compile on the API, and a new MockChain sandbox gets its counter packages from it. The editor comes from a CDN: the first tests of a run to open it download it, and the run's copy serves the others (`cdn-cache.ts`), so an outage that starts later fails none. One test (`para-start.spec.ts`) waits for Para to answer.

## Where a test starts

A first visit opens a Testnet sandbox, and the app isn't usable until the testnet node has answered. So a spec picks its start by where it takes `test` from, never from `@playwright/test` (`para-start.spec.ts` fails if one does, see [Para](#para)):

- `./mock-chain-start`: the app starts on the MockChain, on an empty sandbox. For every test that needs no real network once the page is loaded: the editor, menus and dialogs, saved projects, and the tutorials that run on the MockChain. It passes with testnet down.
- `./base-test`: the app starts as for a first visit, on Testnet. For a test that uses a real network (a tutorial, an example or a deploy there, the faucet, the registry), and for one about the first visit, the default sandbox, the node's health or a state an earlier version left on Testnet (`node-health`, `mobile-shell`, `rust-state-reset`). A state of an earlier version that no network reads (`legacy-components`, `retired-built-ins`) starts on the MockChain.
- `./bread`: the same start, in a browser of its own with Bread Wallet installed and onboarded. Each test creates its own wallet, on a copy of a profile that the first one of the run set to Testnet.

A test that only needs an account to work with deploys it on the MockChain: `counterWorkspace(page, { submit: MOCK_SUBMIT })`, or `deployCounter` in a sandbox from `newMockChainSandbox` when it needs the increment note too. A testnet deploy is a faucet note, a remote proof and a commit, each of which can time out. When the test must stay on Testnet, `importAccount` (`example.ts`) gets it a public account for one read from the node, and `startExample` an example without waiting for its account.

In a file with two starts, the one that isn't plain `test` is named after its start: `mockChainTest`, or `testnetTest`.

In a test that starts on the MockChain:

- Every request to `*.miden.io` is refused, and fails the test at its end: it belongs on the other start, or has found a bug. If the test leaves for a real network on purpose, as the end of tutorial 15 does, do it with `realNetworks.leaveForTestnet`, which waits for the app to ask Testnet's node. The requests are still refused and the app then fails to start, so do it last.
- The start has no counter packages and no USDCx Faucet row. `newMockChainSandbox` (`mock-chain.ts`) makes a sandbox with the packages.
- The network is set once per browser context, so a switch the test makes survives its next page load. A context the test opens itself (`browser.newContext()`) starts on the MockChain too, and refuses Para, but not the real networks until it's given to `blockRealNetworks`.
- The MockChain runs in one tab at a time: a test that needs two working tabs of one browser needs Testnet.

The first visit must stay covered: `node-health.spec.ts` and `mobile/mobile-node-health.spec.ts` open the app with empty storage and wait for Testnet's badge, in the `chromium`, `mobile-safari` and `mobile-small` projects. Switching from Testnet to the MockChain is covered by `multi-tab-workspace.spec.ts` (a sandbox), `resume-tutorial.spec.ts` (a tutorial left for an example) and `mockchain-sandbox.spec.ts` ("a tab that simulated starts one") on desktop, and by `mobile/mobile-tutorial.spec.ts` ("a first visit on Testnet starts a MockChain tutorial") on phones, WebKit included.

## Para

Para's provider is mounted for the whole app and loads its portal, its worker and its session on every page, over 100 requests each time. Only tutorial 4 signs in with it, so a test is kept from reaching it unless it opts in: `base-test.ts`, which `mock-chain-start.ts` and `bread.ts` extend, refuses Para's API and portal (`api.` and `app.getpara.com`, and their `beta.` twins that local dev uses) in the test's browser context and in those it opens with `browser.newContext()`. The app starts without them. `logBrowserErrors` leaves out these refusals, and the `ParaApiError: Unknown error` that Para's SDK logs because of them; in a test that uses Para it logs both.

- A test that needs Para says so: `test.use({ usesPara: true })`. Tutorial 4 does, and so does "the app starts with Para reachable" (`para-start.spec.ts`), which catches a Para start that breaks the page, and the test next to it that Para's errors are then logged. "the app starts before Para has answered" holds Para's answers back, on Testnet: the page must be usable meanwhile, and the Para Wallet picked in tutorial 4 opens once they arrive.
- The rest of `getpara.com` isn't refused: `miden-guardian.beta.getpara.com` is a Miden Guardian that Bread Wallet can pick for a new wallet.
- Refuse Para, don't stub it: its SDK takes an empty answer for an invalid API key, an error of its own that a refusal doesn't raise.

## The API's rate limit

The API allows a client 60 requests a minute, by its address. `base-test.ts` gives each browser context an address of its own on the local API (`api-client.ts`), so tests don't share one budget. What a test sends without the page (`page.request`), or from a `page.route` of its own, still counts against the machine's address. A deployed API counts the machine's real address: all the tests together are one client there.

## Failures and retries

A failed attempt costs what testnet took to fail, not the whole timeout, and the failed step alone is done again. `settled.ts` has the helpers; use them in a new spec rather than a long `toBeHidden` or `toBeVisible`:

- `settled(page, what, done)` waits for `done` and fails at once if the app shows an error toast, whatever its text, but for two that don't say the step failed: a private note that wasn't delivered, and "Bread Wallet couldn't confirm the transaction.", whose transaction may have landed ("Bread Wallet didn't send the transaction." fails it). `nextStep` and `openLink` (`tutorial.ts`) wait this way.
- `act(page, what, action, done)` runs an action, waits with `settled` and, when the app says it failed, tries again, twice at most. Each retry is logged as `[retry 1/2] …` and recorded as a `retry` annotation of the test, so look for it in the output or the HTML or JSON report of a run that passed. `submitDialog(dialog, button)` is `act` for a dialog, which closes when its action succeeds. `launchExample`, `counterWorkspace` and `submitPreview` (`example.ts`) are built on them.
- `previewed(dialog, shown)` (`example.ts`) waits for a preview whose failure shows in the dialog rather than in a toast.
- `openWhenReady(page, url, ready)`, and `openSynced(page, url)` (`projects-menu.ts`) for the network badge, open a page, give the client `CLIENT_READY_TIMEOUT` (60 s) to start, then reload the page once (logged as `[reload] …`, with a `reload` annotation) before giving up. A load that doesn't end within the config's `navigationTimeout` (60 s; a request nobody answers holds the `load` event) is tried once more the same way (`page-load.spec.ts`). That timeout also ends a spec's own `goto` or `reload`, in every browser context, rather than the test's 10 minutes.

What is never retried in place:

- **A bare timeout**: the transaction may have landed, and a second one would double it.
- **A failure after the transaction was sent to the node** (`SubmitProvenTx`): the app shows the same error when only the answer, or the sync that follows, was lost. Deploys are the exception (`repeatable: true`), as each makes a new account.
- **What a wallet approves** (Bread, Para), guardian proposals and the faucet's Mint buttons: each attempt is a new request, and the first may have landed. They fail at once. The Miden Bank spec is the exception: it creates its note again when the app reports that Bread sent nothing (`act`'s `retryIf`). Bread proves and submits after its approval, and the app shows an error toast when that fails (`wallet-failure.spec.ts`): wait with `settled` on the same page, since a page load loses the toast.
- **Bread's funding** (`bread.fund`): asking the faucet again could fund the wallet twice. It fails as soon as Bread shows the faucet's refusal, 90 s after a token request that got no answer or a 5xx, or when Bread stops waiting for the note; `bread.ts` has the stages and their times, and `bread-funding.spec.ts` covers a refusal. It takes about 30 s, so where the steps that need no wallet take more than a few seconds, start it without awaiting it (`const funded = bread.fund()`), do those steps, and `await funded` just before `bread.connect`. That `await` reports a failure, even one from long before: a spec without it never hears of one.
- **The MockChain** (`MOCK_SUBMIT`) and compiles: nothing there depends on testnet, so a failure isn't transient.

A test that provokes a failure on purpose does it with its own waits, not these helpers. `step-retry.spec.ts` covers the retry itself, by aborting requests to the prover and the node.

## Moving between pages

A page load starts the Miden client again, which takes 4 to 7 s in a full run. Once the app is open, follow the sidebar's links: `goToPage` (`projects-menu.ts`), or `openAccount` for a MockChain account's page (`mock-chain.ts`). Use `page.goto` or `page.reload` when the load is part of what the test checks.

On a phone toasts show over the header and the top of the page, and a click there waits for them to go. `goToPage` and `toggleSidebar` let clicks through them, until the next page load. `mobile/`'s `navigateWithSidebar` doesn't, on purpose: it checks the button as a user finds it.

## Mobile

The specs in `mobile/` run in `mobile-safari` (iPhone 14, WebKit, 390 px wide). On Chromium each runs once: eight of them (`mobile-sandbox`, `mobile-header`, `mobile-node-health`, `mobile-tutorial-script`, `mobile-upgrade-tutorial`, `mobile-post-quantum-tutorial`, `mobile-swap-orders` and `mobile-swap-tutorial`) in `mobile-small` (Galaxy S9+, 320 px), for the narrowest phones, and the others in `mobile-chrome` (Pixel 7, 412 px). The list is `NARROWEST_PHONE_SPECS` in `playwright.config.ts`: a spec added to it leaves `mobile-chrome`. The `chromium` project, at 1440×900, skips them. They check:

- that pages don't overflow the screen's width (a phone would zoom the whole page out);
- that controls a wider layout pushes off-screen stay on it: the header's buttons, the tables' row menus, the procedures' Invoke buttons;
- the sidebar, which closes after navigating;
- the script editor's files menu and its collapsed console;
- the tutorial's bottom panel, which reopens by itself when a step is done;
- the app shell shown while the Miden client starts;
- the read-only code editor, and the tutorial buttons that add the code a step asks for (tutorials 7, 8 and 12, in `mobile-tutorial-code.spec.ts`).

`mobile-sandbox.spec.ts` deploys a counter from a MockChain sandbox's packages, so it needs `apps/api`, and compiles a script, so it needs the compile service too, as do the three tutorials of `mobile-tutorial-code.spec.ts`. Headless WebKit starts the client in a couple of seconds against a local server, but takes about 30 s against production, where it downloads the WASM.

## MockChain

The MockChain runs in the browser: no node, prover or faucet, and a block per submitted transaction. Its specs run against production too.

- `mockchain-sandbox.spec.ts` runs on a MockChain sandbox. It creates two wallets and a faucet, mints, consumes and sends, reloads, deploys a counter from the sandbox's `counter-account` package (which needs `apps/api`) and increments it, then covers the Simulate tab, saved projects, upgrades and the one-tab rule there, a transaction cut by a reload, and a block whose chain can't be saved.
- Tutorials 1 (`tutorial-1-create-and-fund-wallet.spec.ts`, and `mobile/mobile-tutorial.spec.ts`), 2 (`tutorial-2-transfer-assets-between-wallets.spec.ts`), 7 (`tutorial-7-deploy-a-counter-contract.spec.ts`, and its phone test in `mobile/mobile-tutorial-code.spec.ts`) 13 (`tutorial-13-upgrade-a-contract.spec.ts`, and `mobile/mobile-upgrade-tutorial.spec.ts`) 14 (`tutorial-14-post-quantum-wallet.spec.ts`, and `mobile/mobile-post-quantum-tutorial.spec.ts`) and 15 (`tutorial-15-swap-assets.spec.ts`, and `mobile/mobile-swap-tutorial.spec.ts`) run on the MockChain: tutorials 1, 2 and 15 reach no service, the other three only compile (`apps/api`). One phone test of tutorial 1 starts on Testnet, for the switch from it, so it needs Testnet's node. Tutorials 13, 14 and 15's specs leave for tutorials 1 and 2 (each a MockChain of its own) and resume (`leaveAndResume`, `e2e/mock-chain.ts`): the chain comes back with the saved state, and tutorial 14's wallet keys with the store: the ECDSA key then signs the key change, the Falcon key a second one; tutorial 15's open orders (a remainder after step 4, two orders after step 7) are still open, and the next sync lists them (the state saved on leaving can predate it).
- `tutorial-setup.spec.ts` covers the accounts a MockChain tutorial is given when it opens (tutorial 1's MDN Faucet; tutorial 2's faucet, Wallet A and Wallet B), and `tutorial-15-setup.spec.ts` tutorial 15's (two faucets and Wallets A, B and C), in a file of its own so that two workers share them (`e2e/tutorial-setup.ts` has what they share): each holds the setup at one of its chain saves, with a write transaction kept open on `PlaygroundMockChain`, then reloads once a sync waits for that save (`expectSyncHeldBack`, which asks for the sync by hiding and showing the tab, not by waiting up to 5 s for the client's next one; tutorial 2: at each of its four blocks; tutorial 15: at each of the five that tutorial 2 doesn't have), or leaves for another tutorial and comes back. Each ends with one of each account and a chain that still takes the tutorial's transactions.
- `swap-orders.spec.ts` (and `mobile/mobile-swap-orders.spec.ts`, for the phone layout) places, fills and cancels swap orders (PSWAP notes) on the sandbox the test starts on, with two faucets and three wallets (`openSwapAccounts`, `e2e/swap-orders.ts`: the first test of a run creates them through the UI and saves them in the output folder, the others start from that). One fill is made with the tab hidden, which stops the app's sync: the order's actions must go before its note reads consumed.
- `swap-match.spec.ts` matches two orders through a third wallet ("Match orders"), the same way, in a file of its own so that two workers share the four swap tests. Two cancels are made with the tab hidden: an order consumed a moment ago must leave "Match orders" and its dialog's list before its note reads consumed. The phone test of the match dialog is in `mobile/mobile-swap-orders.spec.ts`.
- No Testnet workspace creates wallets or faucets from the menu, so nothing covers a wallet creation whose prover fails, nor a send of an asset whose faucet was deleted on Testnet (the token read from the node): `send-held-assets.spec.ts` keeps its MockChain test.
- `mock-chain.ts` has what they share: `MOCK_TIMEOUT` (30 s, what a transaction or a deploy gets there, against `TRANSACTION_TIMEOUT`'s 3 min on testnet), `MOCK_CHAIN_STORE`, `MOCK_ACCOUNT_URL` (`mmck1…` addresses), `createWallet`, `expectMockChainBadge`, which waits for the header badge to read `MockChain | #N`, `newMockChainSandbox`, `MOCK_SUBMIT`, the options that make the submit helpers fail at once there, `syncDuringImports`, which runs the SDK's auto-sync during a store import, `watchTicks` and `holdTicks`, which stop the page's intervals of a second or more (the app's sync loop, the SDK's auto-sync) to check that something shows without waiting for one (on Testnet too: tutorial 10's deploy finds its funding note with them held), and `holdNextChainSave` and `failChainSaves`, which hold or fail the saves of the chain. After a switch to the MockChain (a new sandbox, a tutorial that runs there), wait for the badge before touching the page: until then it's still the previous network's. From another MockChain workspace the badge doesn't change: `expectNewMockChainSandbox` waits for a new sandbox, `startTutorial` for a tutorial.

## Mainnet

`mainnet-network-counter.spec.ts` runs on Miden Partner Mainnet with real funds. It's skipped unless `MAINNET_E2E=1` is set with an in-place Bread profile, so `pnpm test:e2e` never runs it. It creates a Mainnet sandbox and connects Bread. Then it deploys a network counter (the sandbox's `counter-account` script as its component, with `increment-note` allowed), funded with 0.001 USDCX from Bread, and increments it with a network note sent from Bread. It checks that the counter's balance didn't drop, which shows the note's fee sponsorship paid for the network transaction. Each run costs the wallet about 0.0015 USDCX.

```sh
MAINNET_E2E=1 BREAD_PROFILE_IN_PLACE=1 \
BREAD_PROFILE_DIR="$PWD/../../.bread-wallet/profiles/mainnet" \
BREAD_PASSWORD="$(cat ../../.bread-wallet/profiles/mainnet.password)" \
pnpm test:e2e e2e/mainnet-network-counter.spec.ts --workers=1
```

The profile is a Bread wallet onboarded on Mainnet with an invite code, from Playwright's Chromium (gitignored, like the rest of `.bread-wallet/`). The spec stops before spending anything when the wallet has less than 0.002 USDCX. To top it up, run `BREAD_INVITE_CODE=<code> pnpm qa-wallet fund`, after `E2E_BREAD_SEND=1 pnpm test:e2e e2e/bread-send.spec.ts` has passed. It onboards a throwaway Bread wallet with the invite code, waits for its 0.01 USDCX funding, sends it all to the QA wallet (about 0.0096 arrives), then deletes the throwaway profile. If it fails midway, the profile is kept in `.bread-wallet/profiles/burner-*`: check the QA wallet's balance first, as the payment may have gone out, then resume with `pnpm qa-wallet fund --burner <dir>`. `pnpm qa-wallet balance` prints the QA wallet's balance. `bread-send.spec.ts` runs `fund`'s send steps between two new Testnet wallets, so a Bread redesign that breaks them fails it. It only runs with `E2E_BREAD_SEND=1`, and never when `BREAD_PROFILE_DIR` is set, as it sends the wallet's whole balance.

`mainnet-switch-warning.spec.ts` runs the same way, on the same wallet, and spends nothing: it never approves Bread's request.

On failure, a screenshot and a trace are saved in `test-results/`, and a video of the retry. The trace has the page's DOM at each action, the network and the console, but no film strip: recording one for every test took a third of the run's CPU. For one, run the test with `--trace on`. Open the trace with `pnpm exec playwright show-trace test-results/<test>/trace.zip`.
