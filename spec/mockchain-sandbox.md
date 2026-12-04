# MockChain sandbox (`mmck`) on an in-browser mock chain

Status: shipped. The spike was done on 2026-11-19 on `spike/mockchain-sandbox`
(SDK 0.17.10); PRs A to E followed and the sandbox has been on in production
since 2026-11-20. F isn't decided. `docs/claude/mockchain-sandbox.md` describes
what was built and is the reference from here on.

## What shipped

| PR  | Number | Merged     | Content                                                                                                                                                       |
| --- | ------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | #857   | 2026-11-19 | The mock client as the app's client, its default store, the chain kept across reloads, crash recovery                                                         |
| B   | #858   | 2026-11-19 | Block after each submit, account commit instead of funding, sync loop, notes, no verification, Import account hidden, the counter packages, the e2e spec      |
| C   | #859   | 2026-11-19 | Saved projects carry their chain (`Project.mockChain`), `popState`'s fallback, reset paths, one tab at a time (a Web Lock)                                    |
| D   | #860   | 2026-11-19 | The Simulate tab without a second mock client: no simulated account on `mmck`                                                                                 |
| E   | #861   | 2026-11-20 | Home card and switcher entry in every build, `mmck1…` addresses, Verify buttons, Guardian entries and the Network Account auth component hidden, a phone test |
| -   | #862   | 2026-11-20 | The e2e helper waits for the badge to read `MockChain \| #N`: against production it took Testnet's block number for the sandbox's and clicked too early       |

Where the build differs from the spike's plan:

- One tab at a time is enforced by a Web Lock: each tab holds its own chain in
  memory over one store, which would corrupt it.
- D took the first option (no simulated account on `mmck`), not the
  sandbox's own client.
- Addresses: the app builds them itself on `mmck` (`accountAddress`,
  `NetworkId.custom("mmck")`), since the React SDK picks the prefix from the
  RPC URL and can't be told it.
- The home grid kept two columns: the third card sits alone on its row.

Later: the Simulate tab's mock client got a store of its own, one per page
(`mock_simulation_db_<uuid>`, the `storeName` SDK 0.18.1 added; #912,
`spec/sdk-features.md, N1`). D's limits are lifted: the
simulated account is offered on `mmck`, and the shared Web Lock and its three
refusals are gone. The sandbox's own lock between tabs stays.

Still open after E:

- `clientGetLatestBlockNum` and `clientGetNotesById` (`lib/web-client.ts`)
  still build an `RpcClient` for `localhost` on `mmck`. Nothing calls them
  there today (tutorial 3's mint button does, and tutorials don't run on
  `mmck`).
- A sandbox faucet's asset in a note and `clientGetAccounts` were listed by
  the spike as ways to ask the chain for an account it doesn't hold. Neither
  was reproduced or ruled out; a crash restarts the client with a toast.
- A network account, a private send through the note transport and a foreign
  call from the account page were never tried on `mmck`. Network Account is
  hidden in the deploy dialog on the assumption that nothing consumes its
  notes there.
- The built app was tested on port 3100, where the API's CORS refuses it: the
  counter deploy and the Simulate tests ran against the dev build and
  production only.
- The upstream gaps below aren't filed. Whether 0.18 or later changes any of
  them isn't checked (0.18.1's `storeName` covers gap 2 for clients that pass
  it).
- F (tutorials 1 and 2 on `mmck`), below.

## Spike findings worth keeping

Tested by hand with agent-browser on the dev build; SDK 0.17.10, Rust sources
read in `web-sdk` v0.17.8 and `miden-client` 0.17.5.

- **The React SDK takes no client.** `MidenProvider` builds its own with
  `WasmWebClient.createClient`, `MidenConfig` has no client field, and the
  store's `setClient` isn't exported. `MockWasmWebClient extends
  WasmWebClient`, so the app gives `mmck` a sentinel RPC URL (`"mock"`) and
  replaces that static to return a mock client. `MidenClient.createMock()`
  doesn't help: the provider wants the low-level client.
- **No prover on `mmck`.** With `"local"` the mock client generates a real
  proof: creating a wallet was still on "Creating…" after 30 s. Without one,
  a transaction takes well under a second.
- **Nothing produces blocks.** A block must be proven after every submitted
  transaction, then a sync; the React SDK's `useTransaction` syncs before the
  block exists.
- **No faucet and no fees.** Accounts with an empty vault transact, so an
  empty transaction commits a new account (nonce 1) instead of funding it.
- **The store's genesis must be the chain's.** The default store seeded
  testnet's genesis header and protocol config: the first sync failed with
  "has 3 signatures but the validator set has 2 keys". Two mock chains never
  share a genesis (each has its own validator key), so two clients can't share
  a store either.
- **The mock store's name was fixed in Rust** (`mock_client_db`,
  `web-sdk/crates/web-client/src/mock.rs:54`; the JS `MOCK_STORE_NAME` only
  keys the lock). The Simulate tab deleted it before creating its own client:
  one Invoke on `mmck` logged "Another connection wants to delete database
  'mock_client_db'", and every sync after failed with "chain validation error
  … verify against the validator key". Hence D, and later #912.
- **The chain isn't in the store.** It lives in the WASM client on the main
  thread, copied to the worker on every sync and submit, and `exportStore()`
  leaves it out. After a reload with a new, empty chain the app hung on
  "Syncing MockChain" with nothing in the console. Saving
  `serializeMockChain()` and `serializeMockNoteTransportNode()` after every
  block and handing them back to `createClient` fixed reloads; projects carry
  the chain next to the store. Replacing the chain of a live client uses an
  internal (`createMockClient` on the wrapper), needed because a new sandbox
  on the same network doesn't re-create the client. The dump was 21 KB at
  block 4.
- **An unknown account panics the worker.** `MockRpcApi` unwraps
  `committed_account(...)` (`miden-client` `test_utils/mock.rs:748`), and the
  worker call never settles until a reload. Import account is hidden on
  `mmck` for this reason.
- `clearMidenStorage()` doesn't delete `mock_client_db` (no "miden" in the
  name).
- The deploy posts to `/verified-account-components/mmck`, which the API
  refuses (400): verification is skipped on `mmck`. Compiling needs the API
  as on any network.

## Upstream gaps worth filing

1. `@miden-sdk/react`: `MidenProvider` can't take a client or a factory. A `createClient` option in `MidenConfig` would replace the patched static.
2. `createMockClient`: a store name parameter (`mock.rs:54`). Since 0.18.1 the SDK has `storeName`.
3. `MockRpcApi` panics on an account it doesn't hold (`mock.rs:748`, `committed_account(...).unwrap()`), and the worker call never settles. An error would do.
4. No public way to load or reset the chain of a live mock client, and `exportStore`/`importStore` leave the chain out. A store and chain that disagree hang initialization with no error.
5. Typings: `usesMockChain`, `proveBlock` and `serializeMockChain` aren't on the `WasmWebClient` the React SDK returns.
6. Bech32 prefix from the RPC URL: already in `spec/upstream-sdk-issues.md`; the mock chain is one more case.

## F: tutorials 1 and 2 on `mmck` (not decided)

Optional, its own decision, estimated at about 400 lines: tutorials 1 and 2 on
`mmck`, with their state built at start and tutorial 2's fee steps rewritten.

No tutorial runs unchanged on `mmck`. Tutorials 1 and 2 start from a store
snapshot taken on testnet (`components/tutorials/*/store.ts`), with a faucet
deployed there: imported on a mock chain it fails as the default store did
(genesis mismatch). What the spike found for each, read only (none was run):

| Tutorial                        | On `mmck`    | What stops it                                                                                                                                         |
| ------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Create and fund a wallet      | With changes | Testnet snapshot; needs the MDN faucet created at start (about a second) or a mock store and chain snapshot, regenerated on SDK bumps                 |
| 2 Transfer assets               | With changes | Same, and steps 3 to 5 teach the fee note from the testnet faucet (`use-wallet-b.ts`, `step4.tsx:42`): no fees on the mock chain, so the copy changes |
| 3, 4, 5, 8, 9, 11               | No           | `requiresWallet`: Bread, Para and Guardian sign for real networks                                                                                     |
| 6 Interact with the counter     | No           | Imports an account deployed on testnet; an unknown account panics the mock RPC                                                                        |
| 7 Deploy a counter              | Likely       | Same flow as the counter deploy the spike ran; verification must be skipped                                                                           |
| 10 Foreign procedure invocation | Maybe        | Both accounts would be local and committed; not tried                                                                                                 |
| 12 Contract verification        | No           | The registry has no `mmck`                                                                                                                            |

`MockChainAlert` and `startBlockNum`'s `mmck` branch already existed then
(`tutorial-step.tsx`, `hooks/use-tutorials.ts`). The tutorials have been
rewritten in MASM since (#886 to #892, and tutorial 5 on a local signer):
recheck the table before picking F up.
