# Workspace stores: a store per workspace on `MidenConfig.storeName`

Item N3 of the SDK features series (`sdk-features.md`), the only one not built.

> **Executor**: read `CLAUDE.md`, then `docs/claude/saved-projects.md`, `docs/claude/mockchain-sandbox.md`, `docs/claude/phone-layout.md`, and findings S15, R1, R4 and P1 of `spec/upstream-sdk-issues.md`. This plan has two stages. **Stage A is a spike that ends with a report and a stop.** Stage B is only an outline: it becomes a plan after the user has read the spike's report. Drift check: `git diff --stat 069219d2..HEAD -- apps/web/hooks/use-app-state.ts apps/web/components/providers/miden-provider.tsx apps/web/lib/para-client.ts apps/web/hooks/use-projects.ts`, and `@miden-sdk/react`'s version in `apps/web/package.json` (0.19.0 when planned: a newer one may have changed R1, read its CHANGELOG first). No worktree unless the user asks; push, open a PR, merge or post upstream only on the user's word; kill processes by PID.

- **Effort**: L (stage A: M)
- **Risk**: HIGH. It rewrites the workspace switch, the path with the most recovered failures in the app (`e2e/workspace-switch.spec.ts`, `projects.spec.ts`), and nothing forces it: `exportStore` and `importStore` are deprecated with no removal version.
- **Branch**: `spike/workspace-stores` for stage A (never merged), off `main`
- **Planned at**: `069219d2`, 2026-12-03
- **Status**: not planned, by decision (2026-12-03). Don't start it unasked. Finding R1 of `spec/upstream-sdk-issues.md` has what was read since about the switch's cost (it covers part of step 1 and of step 8, by reading only) and a way round through our `createClient` wrapper, untested.

## Why, and why it may not be worth it

Today a workspace switch rewrites one store under a live client: `popState` (`hooks/use-app-state.ts:431`) calls `clearMidenStorage()`, then `importStore(dump, storeName(networkId), { skipSync: true })`, then resets the Para client and syncs. A saved project is a dump in `PlaygroundProjects`. Both functions are deprecated since 0.18.1; the SDK's answer is a store per workspace, which 0.19.0 made possible for us (`MidenConfig.storeName`, our `web-sdk#670`).

What a store per workspace could give: a switch that never clears a store a client holds open (the window `workspace-switch.spec.ts` has to hold open by hand), and going back to a workspace without an import.

What it doesn't remove: a new sandbox and every tutorial still start from an imported dump (finding S8, tutorial 2's snapshot), project links and saved projects' payloads are dumps, and MockChain chains are dumped apart. So `importStore` stays in the app either way. And stores pile up: deleting one is ours to write.

What it costs: finding R1. During a `storeName` change 0.19.0's `MidenProvider` returns `loadingComponent`, given or not (`@miden-sdk/react/dist/index.mjs:952`: `if (isWorkspaceTransitionPending && committedClient !== null || isInitializing && loadingComponent) return loadingComponent`). We give none, so the whole tree under the provider unmounts, `ParaProvider` and the wallet adapter's providers included: what PR #767 fixed for network switches (`MidenClientGate`). The maintainer chose this on `#670`: the app should "stop work on the old workspace, unmount the provider, and terminate the old client before reopening or deleting that workspace's store".

## Stage A: the spike

Answer these on a throwaway branch, on the dev server, Testnet. Measure, don't read only.

1. **What a `storeName` switch does to our tree.** Add `storeName` to the config in `components/providers/miden-provider.tsx` from a piece of state you can flip from the console or a temporary button, between two names. Flip it with Para connected, then with Bread connected, then with a dialog open. Record: which providers unmount (log mounts in `ParaProvider`'s parent and `MidenFiSignerProvider`'s), whether Para redoes its setup and shows its fallback, whether Bread stays connected (`MidenFiReconnect`), whether the app shell flashes, how long the gap is. Our signer providers sit inside `RawMidenProvider`: check whether they can move above it without `PR4` (`ParaSignerProvider` above `MidenProvider` takes over the client) biting.
2. **The old client.** The provider doesn't terminate the client it replaces. After a switch, does the old one keep syncing (auto-sync every 5 s) into its store? Does `client.terminate()` from our side stop it cleanly, and what do in-flight calls do? `State.workspaceRun` already drops stale dispatches; what is new is a client that outlives its workspace.
3. **Seeding a store that isn't open.** Can `importStore(dump, "<new name>", …)` (the React hook, `index.mjs:5638`, or the SDK's `importStore(storeName, dump)` under it) write a dump into a database no client has open, before the config switches to it? If yes, a switch becomes: seed the new store, then change `storeName`. If it needs an open client on that name, say what order works.
4. **The second clients.** `lib/para-client.ts` builds a `MidenClient` with no `storeName` on purpose (it shares the provider's store), and `hooks/use-multisig.ts` with `lib/multisig-cache.ts` creates another through `createMidenClient`. Each has to open the workspace's store. Check each accepts a name and that the Para account and a Guardian multisig still load after a switch and back.
5. **MockChain.** `mockAwareCreateClient` (`lib/mock-chain.ts`) receives the provider's `createClient` arguments: does the store name reach it, and can it hand it to `MockWasmWebClient.createClient`'s fifth argument? A chain per workspace would then need a `PlaygroundMockChain` entry per store. N1 found two mock clients in one tab run side by side, each on its own store (`sdk-features.md`, N1).
6. **Deleting a store.** `indexedDB.deleteDatabase(name)` on a store whose client was terminated: does it succeed at once, or stay blocked (and for how long)? What is left in the browser after 20 switches, in megabytes (`navigator.storage.estimate()`)?
7. **Session data per store.** 0.19.0 scopes session accounts to the local store name. Does anything we rely on live there (the Para account, the local signer keys of tutorial 5, `lib/multisig-signer.ts`)?
8. **Two tabs.** Since `spec/multi-tab-store-deletion.md` the app says what it always did: one workspace per browser. A switch claims it (`lib/workspace-claim.ts`, a `localStorage` id written by `pushState`), and every other tab stops with "This workspace was replaced in another tab". The claim names a workspace, not a store, so it stays as it is here. What its plan found, to answer or to use:
   - A store per workspace fixes the store half only. The app state is one `localStorage` key and the network another, shared by every tab, and the outline below keeps the store's name in that `State`: two tabs would still fight over the active workspace. Say whether tabs on different workspaces are a goal. If they are, the state has to become per workspace or per tab too, and a replaced tab could then keep running on its own store; if they aren't, say so, and the claim's screen stays.
   - Question 6 with a second tab open on the store. The SDK's Dexie (4.4.2) closes its connection on `versionchange`, so a delete is never blocked by another tab: it goes through under that tab's live client, whose syncs then fail ("block with number 0 not found in data store"). "Once its client is terminated" covers this tab's client only. `lib/simulation/simulation-stores.ts` has the pattern: a Web Lock named after each store, held by the page that has it open, and deletion only of stores whose lock nobody holds.
   - The import clears the store itself: `forceImportStore` (`dist/st/Cargo-CHgKsZfJ.js`) empties every table and writes the dump in one transaction. MockChain switches already run on that alone, since `mock_client_db` doesn't match `clearMidenStorage`'s `MidenClientDB_` prefix. So `popState`'s `clearMidenStorage()` may be redundant for the store being replaced; what it does remove is the previous network's store, with its keys. Measure a switch without it before designing "seed a new store, then move to it".
   - The suggested name, `MidenClientDB_<networkId>_<id>`, puts every workspace's store in reach of `clearMidenStorage()`: one call left on the switch path deletes them all, other tabs' included. "Reset local data" uses our own `deleteMidenStores` (`lib/utils/store.ts`), which matches the same prefix, so the name isn't needed for the SDK's function to reach it.
9. **Upstream.** Read `0xMiden/web-sdk#670`, `#678` and any issue opened since about the transition. If nothing answers R1, draft the question for the user to post (don't post it): can a store transition keep the children mounted with `client` null, which `isReady` already reports, or expose a gate component to place below the signer providers.

### Stage A deliverable

A report, added to this file, with: the nine answers and how each was measured, a recommendation (go, go after an upstream change, or no), and for a "go" the decisions the user has to make:

- What names a workspace's store, and where the name is kept (`State`, persisted). Suggested: `MidenClientDB_<networkId>_<id>`, so `clearMidenStorage()` still resets everything on "Reset local data".
- Which workspaces keep their store after the user leaves them: only saved projects and resumable tutorials (a sandbox the user left is gone today), or more.
- Whether saved projects stay dumps in `PlaygroundProjects` (portable, already versioned, what project links use) with the store as a cache, or become stores (a database copy on Save as, which is ours to write, and a migration of every existing saved project).
- What the user sees during a switch if the tree has to unmount.
- Whether two tabs may run two workspaces (question 8), or the claim's rule stays: one workspace per browser.

Then **stop** and wait for the user. Delete nothing, merge nothing; the spike branch is kept for reference.

## Stage B: outline only

Not to be executed from this file. If the user says go, stage A's spec splits it into PRs, each behind its own e2e run. The likely shape:

1. The store name in `State` and in the provider's config, with every workspace still on `MidenClientDB_<networkId>`: no behaviour change, the plumbing only (Para client, multisig client, `storeName()` in `lib/utils/store.ts` and its readers, `deleteOutdatedMidenStores`).
2. A switch that seeds a new store and moves to it, in place of clear-then-import; the old store deleted once its client is terminated. `popState`'s fallbacks (`fallbackState`, the toasts) keep their contracts; `workspace-switch.spec.ts` is rewritten around the new window.
3. MockChain workspaces, with a chain per store.
4. Reopening a kept store without an import (saved projects, resumable tutorials), if the decisions ask for it, with the cleanup of stores nothing references.

Every one of them needs the full local e2e (not a subset), the `e2e/mobile` projects, and a Para and a Bread run of the tutorials that switch workspaces (`tutorials-qa` skill).

## STOP conditions (stage A)

- The switch can't be made without remounting the signer providers and no placement of ours avoids it: that is the expected outcome on 0.19.0. Finish the other measurements, recommend "after an upstream change", stop.
- Any step would need a write to production, a post upstream, or a change to a saved project in the user's own browser profile: ask first. Use a fresh browser profile for the spike.
