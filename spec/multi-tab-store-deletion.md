# Plan: a workspace switch in one tab no longer breaks the others

> **Executor**: read `CLAUDE.md`, `spec/workspace-stores.md` (its rules line applies here), then `docs/claude/saved-projects.md`, `docs/claude/mockchain-sandbox.md` and `docs/claude/phone-layout.md`. Drift check: `git diff --stat b43d7cd4..HEAD -- apps/web/hooks/use-app-state.ts apps/web/components/global-context/provider.tsx apps/web/components/providers/miden-provider.tsx apps/web/lib/utils/workspace-guard.ts apps/web/lib/mock-chain.ts apps/web/e2e/mockchain-sandbox.spec.ts`. If any changed, compare "Current state" with the live code before you start. **Don't start before the user has answered the decisions at the end**: decision 1 picks the option, and the steps below are written for the recommended one.

- **Status**: DONE on `fix/multi-tab-workspace` (2026-12-03), option A with the screen. See "What shipped" at the end.
- **Effort**: S–M
- **Risk**: MED. It adds a guard to the persisted state's only writer and a claim to every workspace switch, and it changes what a second tab shows.
- **Branch**: `fix/multi-tab-workspace`, off `main`
- **Planned at**: `b43d7cd4` (`feat/simulation-store`, PR #912, merged), 2026-12-03

## Goal

When a tab switches workspaces (a new sandbox, a project, an example, a tutorial, a project link), every other open tab stops at once: it shows "This workspace was replaced in another tab" with a Reload button, runs no more syncs and writes nothing more to the persisted app state. Reloading it opens the workspace the other tab switched to. No tab is left syncing against a store that was deleted or replaced under it, and no tab overwrites another workspace's state.

## Current state

The bug, as checked on 2026-12-03 on `feat/simulation-store` and on `main`: tab A on Testnet `/accounts`, tab B starts a MockChain sandbox and creates a wallet. Tab A then fails every sync with "failed to sync state: data store error: block with number 0 not found in data store" until it reloads (4 runs out of 4).

What makes it happen, read in the code:

- `popState` (`apps/web/hooks/use-app-state.ts:431`) runs `clearMidenStorage()`, then `importWorkspaceStore`. Every switch goes through it: `resetState`, `use-examples.ts`, `use-saved-projects.ts`, `use-tutorials.ts`, `use-project-link.ts`, and, until its removal on 2026-12-27, the Rust reset queued by `NetworkBadge`. Each of them calls `pushState` first (`use-app-state.ts:389`), the one place they share before the store is touched.
- `clearMidenStorage` (`@miden-sdk/react/dist/index.mjs:5853`, 0.19.0) deletes every database whose name starts with `MidenClientDB_`, on every network. A blocked delete only warns.
- The SDK's store is Dexie 4.4.2. On `versionchange` it closes its connection ("Another connection wants to delete database … Closing db now to resume the delete request"), so the delete is never blocked by another tab.
- The app state is one `localStorage` key (`STATE_STORAGE_KEY`, written by `usePersistedReducer` in `components/global-context/provider.tsx:63`), and the network is another (`miden-playground:networkId`, `components/providers/network-provider.tsx`). Both are shared by every tab, last writer wins. The state doesn't say which network it belongs to, and `nextState` isn't persisted.
- So the app already has one workspace per browser profile. Tabs don't know it: nothing listens for a `storage` event on either key, and there is no `BroadcastChannel`.

Three facts that shape the fix:

- The store is only half of it. After tab B's switch, tab A keeps writing its own state to the shared key on every change a sync brings. If tab A writes last, a reload of either tab loads tab A's accounts on tab B's network and store. On `mmck` that asks the mock chain for accounts it doesn't hold, which crashes its client (`mockchain-sandbox.md`).
- Two tabs on the same network share one store. Tab B's import clears every table of it in one transaction (`forceImportStore`, `dist/st/Cargo-CHgKsZfJ.js:10377`), with or without the delete before it. So keeping tab A's database alive doesn't keep its accounts.
- `mock_client_db` doesn't match the `MidenClientDB_` prefix: `clearMidenStorage` never deletes it, and MockChain switches work on the import's own clear alone.

What exists to build on:

- `apps/web/lib/simulation/simulation-stores.ts` (commit `c82d4ed5`): a store per page, a Web Lock per store, deletion of stores no live page holds. It works there because a simulation store holds nothing a user keeps.
- `mockChainTabLock` (`apps/web/lib/mock-chain.ts:172`): one tab at a time on the sandbox. A tab that can't get the lock shows the `MockChainBusy` screen (`components/providers/miden-provider.tsx`), in place of the whole tree under the provider.
- `workspaceLeft` (`apps/web/lib/utils/workspace-guard.ts`): what a save checks before and after its export.
- `resetLocalData` (`miden-provider.tsx:43`) calls `deleteMidenStores` (`lib/utils/store.ts:301`), which deletes every client store and `mock_client_db`. It stays as it is.
- Two-tab e2e tests: `e2e/mockchain-sandbox.spec.ts` ("one tab at a time", line 374; "another tab simulates next to it", line 559) and `e2e/script-simulate.spec.ts:524`.

## Options

| Option                                                                          | Cost | Risk | What the user sees                                                                                                                                                                                             |
| ------------------------------------------------------------------------------- | ---- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. The tab that switches takes the workspace, the others stop** (recommended) | S–M  | MED  | The other tabs show a screen: the workspace was replaced, Reload. After the reload they run the new workspace (or, on `mmck`, the existing "open in another tab" screen).                                      |
| B. Delete only the store being replaced                                         | S    | MED  | A tab on another network keeps syncing. A tab on the same network silently loses its accounts. Either one can still overwrite the other's state, and a reload mixes one tab's accounts with the other's store. |
| C. Refuse the switch while another tab is open                                  | S–M  | LOW  | "Close the other playground tabs to switch", on every sandbox, project, example, tutorial and project link, with no way to find the tab in the way. A forgotten background tab blocks the app.                 |
| D. A store and a state per tab, or per workspace (N3)                           | L    | HIGH | Each tab keeps its own workspace. A new product model: what a new tab opens, where stores go when a tab closes, what a saved project is.                                                                       |

Why A:

- It fixes both halves, the store and the state, with one rule that matches what the storage already does: one workspace per browser.
- It doesn't touch `clearMidenStorage`, `importStore` or the order of `popState`, the path `e2e/workspace-switch.spec.ts` pins.
- B fixes only the reported case and makes the same-network one quieter, which is worse. C puts a refusal in front of the most used flows, and a project link usually opens in a new tab next to an old one. D is N3 with more in it: N3 as outlined keeps the active workspace in the one persisted `State`, so two tabs would still fight over it.

How tabs learn of a switch, for option A:

- **A `localStorage` key plus the `storage` event** (recommended). The key holds the current workspace's id. Other tabs get the event at once, and the same key can be read synchronously before each write of the state, so the guard holds even if the event is late.
- `BroadcastChannel`: the same notification, but nothing to read back before a write or on load.
- Dexie's `versionchange`: inside the SDK, with no handle for us, fired after the damage, and never fired for `mock_client_db` or for a same-network import (tables cleared, no delete).

Auto-reload in place of the screen was considered: a background tab would turn into another workspace without a word. The screen says what happened and costs one click.

### This bug and N3

Fix it now, and it survives N3. N3 would stop a switch from deleting a store another tab has open, but it leaves the shared app state as it is, so after N3 a tab would still need to learn its workspace was replaced. The claim below names a workspace, not a store: N3 can keep it unchanged. Step 8 adds a question to N3's spike so it isn't forgotten there. This bug doesn't wait for R1.

## Steps

1. **The repro spec first.** Create `apps/web/e2e/multi-tab-workspace.spec.ts` with the first test of "Verification" below, asserting today's behaviour reversed (tab A must not log the block 0 error). Run it on the unfixed code and confirm it fails. If it passes, stop: the repro isn't what this plan describes.
2. **`apps/web/lib/workspace-claim.ts`**, SDK-free (`GlobalContextProvider` is in the app shell's module graph), with unit tests next to it on a fake storage:
   - the key `miden-playground:workspace`, holding a `crypto.randomUUID()`;
   - `adoptWorkspace()`: at module load, reads the key, or mints and writes one when it's absent, and keeps it as this tab's id;
   - `claimWorkspace()`: mints a new id, writes it, keeps it as this tab's;
   - `workspaceReplaced()`: the stored id isn't this tab's. Read from storage on each call, not cached. A removed key counts as replaced;
   - `useWorkspaceReplaced()`: `useSyncExternalStore` over the `storage` event for that key (the pattern of `lib/editor-settings.ts`). Once true it stays true for the page's life;
   - storage that throws (blocked, full): the tab is never "replaced", today's behaviour.
3. **Claim at every switch.** `pushState` (`use-app-state.ts`) calls `claimWorkspace()` before it dispatches. Check with `grep -rn "PUSH_STATE\|pushState(" apps/web` that no switch reaches the reducer another way. `resetLocalData` claims too, before it deletes, so the other tabs stop instead of running on stores that are gone.
4. **Stop writing.** In `usePersistedReducer`, skip the `localStorage.setItem` when `workspaceReplaced()`. In `workspaceLeft`, return true when `workspaceReplaced()`, so a save in flight in a replaced tab doesn't write a snapshot of its state over the other tab's store. `NetworkProvider.switchNetwork` can't run in a replaced tab once step 5 is in: confirm, don't guard.
5. **Stop running, and say so.** In `MidenProvider` (`miden-provider.tsx`), when `useWorkspaceReplaced()` is true render a `WorkspaceReplaced` screen in place of `RawMidenProvider`, as `mockClientError` does: the same `Empty` layout as `MockChainBusy`, title "This workspace was replaced in another tab", a description saying another tab opened a sandbox, a project, an example or a tutorial, that the playground keeps one workspace per browser, and that reloading opens that one. One button, Reload. No "Reset local data". Unmounting the SDK's provider ends its auto-sync and the app's sync loop (`NetworkBadge`); check in the console that no sync is attempted after the screen shows, and if the old client still works in the background, call `terminate()` on it as the crash path does (`mock-chain.ts:269`).
6. **MockChain.** A tab on `mmck` holds the sandbox's lock, and every other tab is then either stopped or on the busy screen, so no other tab should be able to switch. Confirm it: with a sandbox open in one tab, try a project link and the home cards in a second. If a second tab can switch, the replaced `mmck` tab must also free the lock (export a release next to `releaseMockChain`) within `LOCK_TIMEOUT_MS`; otherwise change nothing in `mock-chain.ts`.
7. **Tests.**
   - Finish `multi-tab-workspace.spec.ts` (see "Verification").
   - `e2e/mockchain-sandbox.spec.ts`, "another tab simulates next to it": its first tab simulates on Testnet while the second starts a sandbox, and the first is now stopped by that switch. Rewrite it to what is true: start the sandbox first, open the second tab's simulation only where a second tab can still run (two tabs on one Testnet workspace, each with its own simulation store), and keep the last step (a sandbox started in the tab that simulated) in one tab. "One tab at a time" involves no switch from the second tab and should pass unchanged.
   - `e2e/script-simulate.spec.ts:524`: read whether either page switches workspaces, and adapt it the same way if so.
8. **Docs.** `docs/claude/mockchain-sandbox.md`: rewrite the end of "One tab at a time" (the sentence on shared state and on the neighbour whose syncs fail). `docs/claude/saved-projects.md`: a bullet on the claim (what writes it, what a replaced tab stops doing, that the key's name must not change without a migration thought). `spec/sdk-features/n3-workspace-stores.md`: one more question in stage A, "can a tab whose workspace was replaced keep running on its own store, and what would the app state need for that". Run `pnpm exec oxfmt` on each. No tutorial names the new screen, but grep `apps/web/components/tutorials` for "another tab" anyway.

## Verification

- `pnpm lint`, `pnpm typecheck`, `pnpm test` in `apps/web`. `vite build`, since a new module joins the shell's graph.
- `apps/web/e2e/multi-tab-workspace.spec.ts`, two pages in one context (copy `newMockChainSandbox`, `createWallet` and `networkBadge` use from `mockchain-sandbox.spec.ts`), with the web app on 3000 and the API on 3001:
  1. **Another network.** Page A opens `/accounts` and waits for the badge to read `Testnet | #N`. A console listener on A collects messages containing "block with number 0 not found". Page B (`context.newPage()`) starts a MockChain sandbox and creates "Wallet A". Assert: A shows "This workspace was replaced in another tab"; after 12 s (two auto-sync periods) A has logged no block 0 error; the persisted state still lists "Wallet A" and no Testnet faucet (read `localStorage` from B). Then close B, click Reload in A, and assert A's badge reads `MockChain | #N` and its table lists "Wallet A".
  2. **The same network.** A and B both on Testnet `/accounts`. B picks "New Testnet sandbox". Assert A shows the screen, and after Reload A's badge advances and the switcher reads "Testnet sandbox".
  3. **A tab opened after the switch isn't stopped.** After test 1's switch, a third page opened on `/accounts` shows the busy screen for `mmck` (the lock), not the replaced one; in test 2, a third page loads the new sandbox and syncs.
- Local e2e: `mockchain-sandbox.spec.ts`, `script-simulate.spec.ts`, `workspace-switch.spec.ts`, `projects.spec.ts`, `project-link.spec.ts`, and the `e2e/mobile` projects with the new screen checked down to 320 px.
- By hand: a tutorial in tab A, "New Testnet sandbox" in tab B, Reload in A, then start the tutorial again: it resumes from tab B's last save of it, or from its start if tab B wasn't on it. "Reset local data" can't be reached without a broken store: cover it in the unit tests (a removed or replaced key stops the tab).

## What it means for saved projects, tutorial snapshots and project links

- `PlaygroundProjects` and `PlaygroundMockChain` aren't touched by a switch and aren't part of this fix. A replaced tab reads them again after its reload.
- A replaced tab's unsaved work is lost, as it is today when the same tab switches ("Leaving a project doesn't save it"). The difference is that the user now sees it happen, in the tab that lost it.
- A tutorial is saved by the tab that leaves it (`leaveTutorial` exports the store). A second tab on the same tutorial is stopped by the switch, and the snapshot holds the store as the switching tab left it, which is the shared store: nothing of the stopped tab's is missing from it. Its step counter is the switching tab's.
- A save in flight in a replaced tab is dropped (step 4), like a save during a switch in one tab.
- Opening a project link claims the workspace like any switch. A link usually opens in a new tab: once the reader confirms, their older playground tabs show the screen.
- A network reset, `isRestorable` and the snapshot's client version are unchanged.

## STOP conditions

- The repro spec passes on the unfixed code (step 1).
- A replaced tab still logs sync errors after the screen shows and `terminate()` doesn't end them: report what still runs.
- The `storage` event reaches the other page too late in Playwright for the guard to hold (tab A writes its state after tab B's switch): report the timing; don't add a second channel without asking.
- Step 6 finds a tab that can switch while another holds the sandbox, and freeing the lock within `LOCK_TIMEOUT_MS` isn't reliable.
- Any step would need a change to `clearMidenStorage`'s call, to `importWorkspaceStore`, or to `deleteMidenStores`.

## Out of scope

- Two tabs on the same workspace still share one state key, last writer wins: a wallet created in one doesn't show in the other until a reload, and can be dropped from the state by the other's next write (the store keeps it). After this fix a reloaded tab joins the other's workspace, so this case is met more often. A follow-up could reload the state on a `storage` event for the state key.
- A Mainnet funding in one tab doesn't warn a switch made in another (`confirmWorkspaceSwitch` is per tab): the account and what Bread sent to it are lost with the store, as today. See decision 3.
- Removing `clearMidenStorage()` from `popState`. The import clears every table itself and MockChain switches already rely on that alone, so it may be redundant, but it also removes the previous network's store and its keys. That belongs to N3.
- A store per tab or per workspace (N3), and anything that depends on R1.
- `deleteOutdatedMidenStores` on the first load after an SDK bump, which deletes stores under tabs still running the old bundle.
- What a tab refused by the sandbox's lock loads after Retry when its own switch was queued (`nextState` isn't persisted, the network key is).

---

## What was read

- `CLAUDE.md`, `docs/claude/saved-projects.md`, `docs/claude/mockchain-sandbox.md`, `spec/sdk-features.md` (README, N1), `spec/workspace-stores.md` (then N3), and findings R1 and S15's status in `spec/upstream-sdk-issues.md`.
- `apps/web/hooks/use-app-state.ts` (from `syncState`'s end to the file's end), `components/global-context/provider.tsx`, `components/providers/miden-provider.tsx`, `network-provider.tsx`, `lib/utils/store.ts`, `lib/utils/storage.ts`, `lib/utils/workspace-guard.ts`, `lib/simulation/simulation-stores.ts`, `lib/mock-chain.ts` (the lock and the factory), `hooks/use-project-link.ts`, `components/lib/network-badge.tsx` (the `popState` effect), `PERSISTED_KEYS` in `lib/utils/state.ts`.
- `e2e/mockchain-sandbox.spec.ts` (helpers, lines 370–611), `e2e/workspace-switch.spec.ts` (first 90 lines).
- In the installed 0.19.0 packages: `clearMidenStorage`, `useImportStore` and the provider's client effect in `@miden-sdk/react/dist/index.mjs`; `forceImportStore`, `getDatabase`, the Dexie version and its `versionchange` message in `@miden-sdk/miden-sdk/dist/st/Cargo-CHgKsZfJ.js`.

## What wasn't verified

- Nothing was run: no browser, no spec, no test. The bug's repro is the one given, not redone here.
- That a `storage` event stops tab A before tab B's delete. It should: the claim is written at `pushState`, and the delete waits for at least a render, and for a client start when the network changes. Not measured.
- That unmounting `RawMidenProvider` ends every sync. Read: its effect cleanup doesn't terminate the client. Whether the worker keeps anything running wasn't checked.
- That Dexie reopens an empty database after the delete, which would explain "block with number 0 not found". Inferred from the error, not traced.
- That no second tab can switch while one holds the sandbox's lock (step 6).
- `e2e/script-simulate.spec.ts:524` and `use-saved-projects.ts`, `use-tutorials.ts`, `use-examples.ts` were found by grep, not read.
- How Chrome treats a frozen or discarded background tab's `storage` events and Web Locks.

## Decisions for the user

1. **The option.** A (the switching tab takes the workspace, the others stop and offer a reload) is recommended. It means a Testnet tab next to a MockChain tab no longer works at all after the switch, where today its Simulate tab still does. If tabs on different workspaces must keep running side by side, that is option D, and this plan becomes a spec for it.
2. **Screen or auto-reload.** The screen with a Reload button is recommended. Auto-reload is less to build and says nothing.
3. **Mainnet funding across tabs.** Should a switch in tab B warn when tab A is funding a Mainnet account (real USDCx)? Recommended as a follow-up PR: a Web Lock held during a funding, queried by `confirmWorkspaceSwitch`. Not in this plan unless you say so.
4. **Two tabs on one workspace** (out of scope above): leave it, or plan the state reload on `storage` next.
5. **The copy** of the screen (step 5), and whether it should name what replaced the workspace (it would need the claim to carry a label).

## What shipped

Option A, with the screen (decisions 1 and 2 as recommended; 3 and 4 left as follow-ups; the copy is the plan's).

- `lib/workspace-claim.ts` and its tests; the claim in `pushState` and in `resetLocalData`; the guards in `usePersistedReducer` and `workspaceLeft`; the screen in `MidenProvider`.
- Not in the plan: `pushState` and `switchNetwork` do nothing in a replaced tab. A switch that was still waiting on the API when another tab's landed (`resetState` awaits the sandbox's starter) would otherwise have written its network under the other tab's workspace and claimed it back.
- Step 5: unmounting the SDK's provider was enough. The replaced tab logged no store error over 12 s in either test, so nothing calls `terminate()`.
- Step 6: read, not run. Both the replaced screen and the busy screen stand in for the whole tree, so a second tab has nothing to switch with while one runs the sandbox. `mock-chain.ts` is unchanged.
- Step 7: "another tab simulates next to it" became "a tab that simulated starts one", in one tab. `script-simulate.spec.ts`'s two tabs share a workspace and switch nothing: unchanged. The same-network test doesn't create a wallet (Testnet has no "Create new wallet"), so it shows the reloaded tab running next to the other, not whose state won.
- The repro test failed on the unfixed code at the missing screen. The block 0 error itself wasn't read from that run's output.
