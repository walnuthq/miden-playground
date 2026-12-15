# SDK features N1 to N6

Six items from the 2026-12-03 audit of what SDK 0.17 to 0.19 added that the playground didn't use (`spec/upstream-sdk-issues.md`, "New features since 0.17"), planned at `069219d2` on SDK 0.19.0. The series closed on 2026-12-04.

| Item | What                                                         | Status                                                                    |
| ---- | ------------------------------------------------------------ | ------------------------------------------------------------------------- |
| N1   | A store of its own for the Simulate tab's mock client        | Merged and deployed 2026-12-03, #912 (`fa4b7fec`)                         |
| N2   | Hints keyed on the structured execution error                | Merged and deployed 2026-12-03, #913 (`1a15d711`)                         |
| N3   | A store per workspace on `MidenConfig.storeName`             | Not planned, by decision (2026-12-03): plan kept in `workspace-stores.md` |
| N4   | P2ID and P2IDE notes decoded once, by the SDK                | Merged and deployed 2026-12-04, #916 (`b29bf65a`)                         |
| N5   | VM cycles in the transaction preview and the Simulate result | Merged and deployed 2026-12-04, #915 (`40b1aa6d`)                         |
| N6   | The network badge says when the node is unreachable          | Unblocked by SDK 0.19.1 (2026-12-15), not started: see N6                 |

None of N1, N2, N4, N5 had a prod e2e run after deploy. Where this file and `docs/claude/` disagree on how something works today, `docs/claude/` is right.

## Facts the plans relied on

Read in the installed 0.19.0 packages (`apps/web/node_modules/@miden-sdk/miden-sdk/dist/st`) on 2026-12-03.

- The app's client is a `WasmWebClient` from the React provider (`useMiden().client`), never a `MidenClient`. A feature that lives only on `MidenClient`'s resources (`client.chain.*`, `checkHealth`, `monitorHealth`) is out of reach; use the low-level twin, if there is one (R4 in `upstream-sdk-issues.md`).
- The MockChain sandbox (`mmck`) has no node: its client is a `MockWasmWebClient` from `mockAwareCreateClient` (`lib/mock-chain.ts`), on the store `mock_client_db`. Nothing may build an `RpcClient` there.
- Client stores are named `MidenClientDB_<networkId>`. Since 0.19.0 `clearMidenStorage()` deletes every database with that case-sensitive prefix and nothing else, and it runs on every workspace switch: a store a live client holds must not carry the prefix. The app's own databases are `PlaygroundProjects` and `PlaygroundMockChain`.
- Unit tests (`node --test` over `lib/**/*.test.ts` and `components/**/*.test.ts`) can't load a module that imports the SDK at run time: pure logic goes in an SDK-free file.

## N1 Simulation store

Before: the Simulate tab's mock client opened `mock_client_db`, the SDK's default and the MockChain sandbox's own store, and deleted it before each client. A Web Lock shared with the sandbox (`simulationStoreLock`) kept them apart, at the price of three refusals (`ON_MOCK_CHAIN`, `MOCK_CHAIN_IN_ANOTHER_TAB`, `TAKEN_BY_MOCK_CHAIN`) and no simulated account on `mmck` (`hasSimulatedAccounts`). The regression the lock guarded: one simulation on `mmck` deleted `mock_client_db` under the sandbox, and every later sync failed with a chain validation error (two mock chains never share a genesis).

What shipped, more than planned:

- The store is one per page, `mock_simulation_db_<uuid>`, passed as `MockWasmWebClient.createClient`'s fifth argument (`storeName`, since 0.18.1). The plan had a single `mock_simulation_db`, but two tabs simulating deleted each other's store (already true on `main` with `mock_client_db`). Each page holds a Web Lock named after its store, and stores whose lock nobody holds are deleted when a client is created (`lib/simulation/simulation-stores.ts`). That pattern is the one to reuse for any per-page or per-workspace store.
- No `MidenClientDB_` prefix, so `clearMidenStorage()` never deletes it under a live client.
- The shared lock, its three refusals and `hasSimulatedAccounts` are gone; the simulated account is offered on `mmck`. Branches that exist because the app's client has no node (foreign accounts staged from the sandbox, sandbox faucets) stayed.
- Checked: the SDK takes the name on the main thread and in the worker (the database exists after a run, on Testnet and on `mmck`); the SDK's own store lock is keyed by the name; two mock clients in one tab run side by side, and the sandbox keeps proving blocks and syncing after simulations (`mockchain-sandbox.spec.ts`).

Left as it was: the sandbox's own lock between tabs (`MOCK_CHAIN_BUSY_MESSAGE`; two tabs on one in-memory chain is another problem) and the sandbox's store name (`storeName("mmck")` stays `mock_client_db`). `docs/claude/simulation.md` and `docs/claude/mockchain-sandbox.md` have the rules.

## N2 Structured execution errors

Shipped its first half only. `executionError` (`lib/utils/execution-error.ts`, SDK-free) reads `code` and `masm` off a caught error defensively (it may be an `Error`, a string, or a wrapper with the original one level down as `cause`), and returns the cleaned message (miette's formatting stripped) plus `assertion.errorCode`. `targetErrorHint` (moved to `lib/simulation/error-hints.ts`) matches the two kernel codes on `assertion.errorCode`; the `error code: N` substring matching is gone. The auth-request hint stays on the message: it is an event, with no code.

What arrived on SDK 0.19.0, logged at each call site on the dev server (2026-12-03):

| Path                                                                                         | Client | `masm` set | `errorCode` = the message's decimal                                  | `assertionMessage` |
| -------------------------------------------------------------------------------------------- | ------ | ---------- | -------------------------------------------------------------------- | ------------------ |
| Simulate, simulated account: a procedure removing more than the vault holds                  | mock   | yes        | yes (644413868907058392)                                             | not set            |
| Simulate, simulated account: a note carrying an asset nothing receives                       | mock   | yes        | yes (4544980346559459778)                                            | not set            |
| Simulate, simulated account: the FPI note's own `assert_eq.err` (`script-simulate.spec.ts`)  | mock   | yes        | yes (5485182204724180249, 16947744092841196033, 1427547789938170595) | not set            |
| Simulate, Testnet sandbox Counter Contract: the increment note's `ERR_COUNT_NOT_INCREMENTED` | app's  | yes        | yes (16348356770825514382)                                           | not set            |
| Invoke preview on Testnet: tutorial 10's `copy_count` on a non-counter                       | app's  | yes        | yes (17754691248227077573)                                           | not set            |
| Create Note's "Preview consumption" on Testnet: tutorial 8's `ERR_P2ID_TIMELOCKED`           | app's  | yes        | yes (18213528168707478440)                                           | not set            |
| "Consume note with Test Wallet" on Testnet: tutorial 8 step 5                                | app's  | yes        | yes (18213528168707478440)                                           | not set            |

- `code` was `TRANSACTION_EXECUTION_FAILED` on every row; `file` and `span` were never set, and the diagnostic's label is an empty span at offset 0. The worker forwards `code` and `masm` intact.
- So SDK 0.19.0 sets `masm.errorCode` everywhere and never `assertionMessage`, even for a script's own `assert.err`. The tutorial copy that says a failed assertion shows as a code stays true, and nothing shows the text. Recheck after an SDK bump.
- The code is the first felt of the Blake3 hash of the message (`error_code_from_msg`, miden-core: first 8 bytes little-endian, mod p). Checked: "the count didn't go up by one" → 16348356770825514382, "P2ID note is timelocked until its timelock height" → 18213528168707478440. The VM has the code but not the text: the MAST api-compile produces doesn't carry the message, or the SDK doesn't look it up.
- Not run: a failure through the React SDK's `useExecuteProgram` (read-only Invoke). Read: it rethrows the same `Error`, so the fields survive.

Not done:

- Naming the failed assertion ourselves: hash every `assert.err` string of the script and its dependencies and show the one whose code matches. A possible next plan, not written.
- An upstream question, not filed: whether `assertionMessage` is expected for a package assembled with its source, and what it needs.
- Out of scope: jumping to `masm.file`/`span` in the editor; compile errors (`MASM_COMPILE_FAILED`), since api-compile has its own diagnostics.

## N3 Workspace stores

Not planned, by decision (2026-12-03): `importStore` stays in the app either way, and a `storeName` switch blanks the tree under `MidenProvider` (R1 in `upstream-sdk-issues.md`). The plan, a spike with a go/no-go, is in [`workspace-stores.md`](workspace-stores.md). Reopen it if upstream names a removal version for `exportStore` and `importStore`.

## N4 Standard note decoders

The audit counted six sites that decoded a P2ID target by hand (`accountIdFromPrefixSuffix(storage[1], storage[0])`); there were ten, in three shapes: app-state input notes (the note page, five tutorial files, `use-app-state`'s consumable notes on every sync), a transaction's output note (tutorial 2's step 2), and `OutputNoteSummary` in `private-note-target.ts`.

- Notes carry `standard` (`kind`, `targetId`, P2IDE's reclaim and timelock heights), filled by the SDK's `P2idNote.tryFromNote` / `P2ideNote.tryFromNote` when the note enters the state. Every reader goes through `noteTargetId` (`lib/utils/note-target.ts`, SDK-free). A note with another script has no target (`""`): several tutorial predicates used to decode any note's first two felts.
- `noteTargetId`'s fallback keeps the P2ID storage layout, and can't go just by letting old persisted states age out: a record without metadata (a note the transport delivered, `expected` until the sync finds it) can't be decoded by the SDK either, since `InputNoteRecord.toNote()` needs the metadata.
- Read and measured: `tryFromNote` borrows its note (the JS `Note` stays usable); P2ID and P2IDE refuse each other by script root; the decode is gated on the script root so no exception is thrown for other notes, and skipped when the previous note already has the result; one decode takes ≤ 0.1 ms.
- `timelock-p2id-note/step4` reads prefix first: it is the tutorial's own script, not P2ID, and keeps its hand decoding.
- Out of scope: other standard notes (SWAP, PSWAP, fee sponsorship), which the playground offers no flow for.

## N5 Cycle counts

`ExecutedTransaction.measurements()` (0.18.2) is shown in `TransactionEffects`, so the Simulate result, Create Note's "Preview consumption", and the Create Transaction and Invoke previews all get it: the total, the phases and the notes. It is item 16 of `spec/editor-console-improvements.md`.

Measured on 0.19.0, on the mock client and on Testnet:

- `totalCycles` is exactly prologue + notesProcessing + txScriptProcessing + epilogue. `authProcedure` is part of the epilogue, and each note's cycles part of notesProcessing (35 with no note).
- A counter note's whole consumption takes about 9,000 to 19,000 cycles (under 2^15), far below the 2^20 the network note fee assumes (`NETWORK_NOTE_CONSUMPTION_LOG_CYCLES = 20`, `clientNetworkNoteFee`). The constant is unchanged: the fee is set when the network account is deployed, before any note exists. An estimated fee in the Simulate result is noted under item 16, not planned.
- A read-only procedure runs as a program (`executeProgram`) and reports no measurements. On a simulated (No Auth) account the authentication cost isn't what a wallet's signature check would add.
- e2e asserts a total exists, never exact counts: they move with every protocol bump.

## N6 Node health

Goal: when the network's node can't be reached, the header badge says so instead of showing a height that quietly stops moving, and recovers on its own.

**Unblocked (2026-12-15).** SDK 0.19.1 ships the fix (`rust-sdk#2863`): in a page of the dev server, `getStatus()` answers on Testnet, Devnet and Mainnet (`Endpoint.mainnet()` exists since 0.19.1 too). Nothing is built yet: the steps under "To resume" stand. What follows is the record of the blocker.

**Blocked upstream (2026-12-03, cause found 2026-12-07).** On SDK 0.19.0, in a browser, `RpcClient.getStatus()` on a stateless client (`new RpcClient(Endpoint.testnet())`) is refused by the healthy node in ~120 ms:

> `failed to get node status: accept header validation failed: server rejected request - please check your version and network settings (client version: 0.19.0, genesis commitment: none)`

The nodes are fine: `Status` answers on Testnet, Devnet and Mainnet from the SDK's Node binding, from curl and from a plain `fetch` in a page. The request leaves out the client's `Accept: application/vnd.miden; version=…`, as its doc says, and the browser's gRPC-web transport then sends its default, `Accept: application/grpc-web+proto`, which the nodes reject (`grpc-status: 3`). No `Accept`, `*/*` or an `application/vnd.miden` one is answered. This is finding S17 in `upstream-sdk-issues.md`, with the reproduction, filed as `0xMiden/rust-sdk#2859` (2026-12-07). The fix belongs in the Rust client (`0xMiden/rust-sdk`): its wasm client for this call sets no `Accept`, and the gRPC-web transport then adds its own.

What was measured, for when this resumes:

- With the node's requests aborted (`context.route` on `rpc.testnet.miden.io`, which catches the client's web worker in Chromium and WebKit), `useSyncState().error` is set on every failed auto-sync (5 s apart): at once for an aborted request, after ~11 s (the SDK's deadline) for a hung one. The SDK clears `error` at the start of each sync (`beginSync`), so a sync's outcome is `error` when `isSyncing` falls back to false. `lastSyncTime` also moves on local state changes (`onStateChanged`): not a success signal.
- With the node unreachable, `getStatus()` rejects at once (`grpc request failed for status: … TypeError: Failed to fetch`). On a hung request it rejects after 10 s, the client's deadline (2026-12-07; the earlier note that it never settles wasn't reproduced): race it against a shorter timer only if 10 s is too long for the badge.
- `checkHealth` and `monitorHealth` are `MidenClient`'s, so out of reach (R4). `mmck` has no node: never call it there.

Decisions (user):

- 2026-12-03: no workaround. A fallback on the sync's failures alone was built and tested on the local, unpushed branch `feat/node-health-badge` (`463988fa`), but it can't tell a node outage from a local sync failure, so it doesn't ship.
- 2026-12-07, with the cause known: still wait for the SDK. The app's own `fetch` of `Status` (a 5-byte empty gRPC-web message to `/miden.node.v1.NodeService/Status`, `Accept: application/vnd.miden`) works today on the three networks, tells the two failures apart and can be aborted; it was declined, as a hand-written request that would outlive the fix.
- A failed sync while the node answers its status (a local failure) shows nothing: the badge only speaks about the node.
- The upstream report was filed on the user's word: `0xMiden/rust-sdk#2859`.
- The work lands from `feat/node-health-badge`, rebased on main and extended, as one PR. Until then the branch stays local.

To resume, now that `getStatus()` answers in the browser (recheck in a page of the dev server: `new RpcClient(Endpoint.testnet()).getStatus()`, then `Endpoint.mainnet()`): rebase the branch (its badge view, unit tests and e2e specs stand; the comment in `lib/utils/node-status.ts` names the old cause), rerun the measurements above, then build the recommended shape, one status call when a sync fails (no polling while all is well):

- `clientGetNodeStatus(networkId)` in `lib/web-client.ts` next to `wasmRpcClient` (it already maps each network to its endpoint), returning plain data; throws on `mmck`.
- A hook returning `ok | unreachable`: unreachable when a failed sync is confirmed by a failed status call, ok on the first successful sync or status; never on `mmck`, in a hidden tab, or during a workspace switch. No toast.
- `NetworkBadgeView` stays SDK-free (the shell renders it) with an optional `unreachable` prop: a problem icon in place of `CircleDot`, a `title` that says so, an accessible name. The trap: half the e2e suite waits on the badge's text (`/#\d+/`, `/MockChain\s*\|\s*#\d+/`), so the name and `#N` stay where they are. On a phone the badge has no height, so the icon is the whole signal.
- An e2e spec aborting the node's gRPC-web requests with `page.route` (the prover and the note transport are other hosts), in a mobile project too. The production CSP (report-only) shouldn't report the call: same RPC host.

## Side findings

Two fixes came out of the runs and weren't in any plan: a workspace switch in one tab now stops the other tabs (#914, `spec/multi-tab-store-deletion.md`, `docs/claude/saved-projects.md`), and a race in `resetState` (a project opened while a new sandbox's starter compiles is overwritten) is documented in `docs/claude/saved-projects.md`, not fixed.
