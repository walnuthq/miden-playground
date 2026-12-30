# Upstream issues and improvements found while integrating the Miden packages

A running log of every workaround the playground carries because of one of the Miden packages, and of the API gaps that made the integration harder than it should be, so they can be filed upstream. Started on 2026-11-11 (`e98a171`, SDK 0.17.8) and re-read at each bump up to 0.19.2; the last full pass was on 2026-12-03 at `069219d2`. Findings fixed upstream are cut down to what was fixed, where, and what we still keep; open ones are in full.

| Package                               | Installed | Repository                                                 |
| ------------------------------------- | --------- | ---------------------------------------------------------- |
| `@miden-sdk/miden-sdk`                | 0.19.2    | `0xMiden/web-sdk` (`crates/web-client`)                    |
| `@miden-sdk/react`                    | 0.19.2    | `0xMiden/web-sdk`                                          |
| `@miden-sdk/miden-wallet-adapter`     | 0.19.2    | `0xMiden/web-sdk` (`packages/adapter/*`)                   |
| `@miden-sdk/para`                     | 0.19.2    | `0xMiden/web-sdk` (`packages/para/core`)                   |
| `@miden-sdk/para-react`               | 0.19.2    | `0xMiden/web-sdk` (`packages/para/react`)                  |
| `@miden-sdk/vite-plugin`              | 0.19.2    | `0xMiden/web-sdk`                                          |
| `@openzeppelin/miden-multisig-client` | 0.22.0    | `OpenZeppelin/guardian` (`packages/miden-multisig-client`) |

Next to them: Para 3.33.0 (`@getpara/*`), Bread Wallet 1.19.9 (on SDK 0.19.2), Vite 8.4.5. api-compile assembles on `miden-assembly` 0.36.6 and `miden-protocol` 0.19.0 (`miden-source-code-verification#169`; the SDK's own assembler is 0.36.3 on the same protocol). The statuses below are for 0.18.2 unless they name 0.19.0, 0.19.1, 0.19.2 or a multisig client version.

## How to read this

- **Kind.** _Bug_: the package misbehaves. _Gap_: something a client app needs is missing, so we built it. _Improvement_: it works, but a small upstream change would remove code or a trap on our side.
- **Evidence.** _Read_: confirmed in the installed package's code (`apps/web/node_modules`). _Comment_: from our code comment, commit or PR, not re-checked against the installed version. Almost nothing was reproduced at runtime, so re-test a _Comment_ item on the current version before filing it.
- **Status.** _Stands (read)_: the quoted code re-read in the installed package. _Stands (not re-read)_: nothing in the release notes touches it and our workaround is still there. _Fixed_: by the release named, with what happened to our workaround.

Before filing anything, search the upstream tracker again, titles and bodies, open and closed. On 2026-12-03 `0xMiden/web-sdk` had 21 open issues and none was one of these findings.

## Filed upstream

The issue is the source for its text and its discussion; this table only says where each one stands, on 2026-12-03. The four `web-sdk` items filed on 2026-12-01 were each fixed within a day by a maintainer's own PR, and shipped in 0.19.0.

| Finding | Issue                       | Filed      | Asks for                                                                                                   | Where it stands (2026-12-03)                                                                       |
| ------- | --------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| M5      | `OpenZeppelin/guardian#611` | 2026-11-22 | `MidenWalletSigner` to work with Bread Wallet's domain-separated `signBytes`                               | Open, no maintainer reply; our last comment (2026-12-01) asks only for a docs note, or to close it |
| M5      | `0xMiden/wallet#2491`       | 2026-12-01 | Bread Wallet to sign what a Guardian multisig needs again (refused since `wallet#2139`)                    | Closed by us on 2026-12-01: the refusal is intentional, and we no longer need the flow             |
| S15     | `0xMiden/web-sdk#670`       | 2026-12-01 | An optional `storeName` on `MidenConfig`, with two design questions to settle before a PR                  | Fixed in 0.19.0 (`#678`, merged 2026-12-02): `MidenConfig.storeName`                               |
| V1      | `0xMiden/web-sdk#671`       | 2026-12-01 | The Vite plugin's peer range widened to Vite 7 and 8, and tested on them in CI                             | Fixed in 0.19.0 (`#674`): peers on Vite 5 to 8                                                     |
| S16     | `0xMiden/web-sdk#672`       | 2026-12-01 | The funding helpers adapted to faucet 0.17 (`get_metadata.id`, no `tx_id` from `/get_tokens`)              | Fixed in 0.19.0 (`#673`); not run by us                                                            |
| R6      | `0xMiden/web-sdk#680` (PR)  | 2026-12-01 | `clearMidenStorage` to delete only `MidenClientDB_*`; its failure reporting is mentioned, not filed        | Closed unmerged: the same fix landed as the maintainer's `#693`, in 0.19.0                         |
| R4      | `0xMiden/web-sdk#713`       | 2026-12-03 | `useMiden().midenClient`: a `MidenClient` wrapping the provider's client, so no second client is needed    | Open; asks who owns the wrapper's lifetime                                                         |
| PR1     | `0xMiden/web-sdk#714` (PR)  | 2026-12-03 | `paraVitePlugin` to stub `@opentelemetry/context-zone` (zone.js breaks the store's IndexedDB transactions) | Open, from `walnuthq/web-sdk`                                                                      |
| P1      | `0xMiden/web-sdk#715`       | 2026-12-03 | `createParaMidenClient` to pass `proverUrl`, `storeName` and `autoSync` through to `MidenClient.create`    | Open, asks whether `autoSync: false` also skips `createAccount`'s syncs                            |

## Summary

What is still worth filing or following, by cost to us or by how likely it is to bite any client app. Fixed and left the list: S1, S3, S5, A1, A2, PR3, V2, V7 (0.18.x), M1 (already fixed in the multisig client), S15's `storeName`, S16, R5, R6's names, V1 (0.19.0), S2's `Endpoint.mainnet()`, S17 (0.19.1); S6 left it because upstream declined it (`web-sdk#158`), V3 because it was wrong, M5 as settled (tutorial 5 no longer asks Bread to sign; Bread can again since 1.19.7, see M5).

| #   | Package         | Kind        | Finding                                                                          |
| --- | --------------- | ----------- | -------------------------------------------------------------------------------- |
| R1  | react           | Improvement | `loadingComponent` unmounts the whole tree, signer providers included            |
| R4  | react           | Gap         | Hooks expose `WasmWebClient`, never the `MidenClient` other packages require     |
| A4  | wallet-adapter  | Bug         | Amounts are typed `number`, so u64 amounts above 2^53 − 1 can't be sent          |
| P1  | para            | Gap         | `createParaMidenClient` can't set the prover or the store, and always auto-syncs |
| PR1 | para-react      | Bug         | `paraVitePlugin` doesn't stub `@opentelemetry/context-zone`                      |
| M2  | multisig-client | Bug         | Depends on `@miden-sdk/miden-sdk` pinned to one exact version (0.19.2 in 0.22.0) |

R1 is left alone, by decision (2026-12-03): nothing is filed or asked upstream. Its 0.19.0 case, the blank during a store switch, bites only an app that changes `storeName`, and the playground doesn't; it would matter only if we took up workspace stores (`workspace-stores.md`), which nothing forces and which isn't planned.

## New features since 0.17: what the playground could use

Audit of 2026-12-03 at `069219d2` (SDK 0.19.0): every `[FEATURE]`, `[CHANGE]` and `[BREAKING]` entry of `web-sdk`'s CHANGELOG from 0.17.0-rc.1 to 0.19.0, checked against the code in `apps/web` each could replace. The bar was a substantial gain in practice: code we own that the SDK now does, a stable contract in place of a guess, or a limitation the user meets. Nothing was run.

One constraint shapes many answers: a large share of the new APIs live on `MidenClient`'s resources only (`client.chain.*`, `checkHealth`, `contracts.deploy`, `compile.*({ package })`, `notes.screen`, `notes.listPage`, `fundAccount`, `accounts.importWatched`), and the React provider hands out a `WasmWebClient` (R4). Most have a low-level twin on `WasmWebClient`; where one doesn't, R4 is what blocks it.

Six items were worth acting on, N1 to N6. What shipped and what each found are in [`sdk-features.md`](sdk-features.md): N1 (the Simulate tab's own store, #912), N2 (structured execution errors, #913), N4 (standard note decoders, #916) and N5 (cycle counts, #915) shipped; N6 (node health) was blocked on [S17](#s17-rpcclientgetstatus-fails-in-the-browser-the-nodes-reject-its-accept-header), fixed in 0.19.1, and was built after it; N3 (a store per workspace) isn't planned, and its plan is in [`workspace-stores.md`](workspace-stores.md).

### Considered, no gain here

| Feature                                                                                                                                                                                                                                                      | Since           | Why not                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contracts.deploy`, `accounts.create({ auth: "none" })`, `compile.*({ package })`                                                                                                                                                                            | 0.18.1, 0.18.2  | `MidenClient` only (R4). `clientDeployAccount` builds the same through `AccountBuilder`, plus the network account's auth with its fee policy, which `deploy` doesn't cover                                                                  |
| `client.chain.*`, `RpcClient.getBlockHeaderWithProof`, `getBlockByNumber`, `syncChainMmr`, `syncTransactions`, `syncNullifiers`, `submitProvenTx`                                                                                                            | 0.17.5 – 0.19.0 | We read the latest block header only (`getBlockHeaderByNumber`, unchanged), and nothing proves or submits outside the client                                                                                                                |
| Bounded reads: `TransactionFilter.query(account, status, limit)`, `notes.listPage`, `notes.list({ detailsCommitments })`, `AccountStorage.getMapEntriesPage`                                                                                                 | 0.18.2, 0.19.0  | `syncState` reads every input note and transaction every 5 s, and the app state mirrors them all: paging needs that model changed first. No store we have met is large enough to show; revisit if one is                                    |
| Watch-only import (`importWatchedAccountById`, `accounts.importWatched`)                                                                                                                                                                                     | 0.18.1          | A watched account's notes aren't pulled. What we import by id is the user's own (the Import dialog, the connected Bread Wallet, `clientGetAccounts`' fallback), and the tutorials look for notes addressed to the Bread wallet in the store |
| Note screening: `notes.screen`, `getNoteConsumability(note)`, `useNoteConsumability`, `notes.listConsumable`, `isConsumableNow`                                                                                                                              | 0.17 – 0.18.1   | The consume dialog lists every note on purpose (S13), and the one automatic consume, the fee note, already filters with `isStandardPayment`                                                                                                 |
| `protocolConfig()`, `client.endpoint()`                                                                                                                                                                                                                      | 0.18.0, 0.18.1  | `feeFaucetId()` already reads the synced configuration. `wasmRpcClient` builds its endpoint from a network id, without a client; `MAINNET_RPC_URL` stays for want of `Endpoint.mainnet()` (S2)                                              |
| `accounts.fundAccount`, `requestFundingNote`                                                                                                                                                                                                                 | 0.18.1, 0.19.0  | `lib/miden-faucet.ts` makes the same requests and reports the proof-of-work's progress (S16)                                                                                                                                                |
| `accounts.register`, `isInvitationCodeValid`, `ACCOUNT_NOT_ALLOWLISTED`                                                                                                                                                                                      | 0.17.0, 0.17.3  | Registering Mainnet accounts by invite code is a product decision the playground made the other way (`MainnetAllowlistAlert`, `docs/claude/mainnet-sandbox.md`)                                                                             |
| `noteTransportMaxRetries`, `noteTransportRetryIntervalMs`                                                                                                                                                                                                    | 0.17.2          | The defaults (3 retries from 250 ms) suit us, and a final failure gets the Resend toast (`#904`)                                                                                                                                            |
| `MidenClient.create({ exclusive: true })`, `indexedDb` durability options                                                                                                                                                                                    | 0.18.1, 0.19.0  | `exclusive` is the opposite of what Para and the multisig client need (S9, R4). The durability options are `MidenClient.create`'s, not on `MidenConfig` (read)                                                                              |
| `AccountStoragePatch` slots, `Account.applyPatch`, `TransactionRequest.equals`, `withAuthArgs`, `withBlockNumbers`, `withFeeAwareAuth`                                                                                                                       | 0.17.3 – 0.18.2 | The first is already used (`storageChanges` in `lib/simulation/run.ts` reads `valueSlots()` and `mapSlots()`). The rest is multisig and co-signing plumbing, which the multisig client owns                                                 |
| Wallet adapter: `openInBread`, `Loadable` on phones, `accountChange`, `requestStorage`                                                                                                                                                                       | 0.17.5, 0.18.1  | `wallet-button.tsx` and `MidenFiReconnect` already treat `Loadable` as connectable and link to `adapter.url`. Account switching and storage reads aren't flows we have; A5 is about the network, not the account                            |
| Batches (`useBatch`, `submitBatch`, `retryProvenBatch`), PSWAP and SWAP, AggLayer claims, USDCx withdrawals, fee-sponsorship notes, `VaultAsset.nonFungible`, `extendMerkleStore`, network note script registration, witness tracking, account code upgrades | 0.17 – 0.18.2   | Features the playground doesn't offer. Code upgrades have their own spec (`spec/account-upgrades.md`)                                                                                                                                       |

## Release history

What each release and pass changed for this list. The detail of each fix is under its finding.

- **0.17.9 (2026-11-11)** fixed nothing here. Its payments-only note lists added S13 and M4.
- **0.17.10 (2026-11-12)** fixed nothing here. It adds `domainSeparatedSignCommitment(data, kind)`, documents what "consumable" means (S13), and makes `useSend({ returnNote: true })` reject `recallHeight` and `timelockHeight`. Bread 1.17.12 started signing `signBytes` words under a domain tag (`0xMiden/wallet#2161`), which led to M5.
- **0.18.0 (2026-11-16)**: `miden-client` 0.18.2, protocol 0.18.0, VM 0.36. Fixed S3 and V7. None of its breaking changes reached our code; `normalizeAccountId` renders the hex ID until the provider has a client and for an endpoint naming no network, and `mdev1` on a local node.
  - _Bread had to move with it._ `TransactionRequest.serialize()` changed layout (a request with one own output note: 2,317 bytes on 0.18, 26,797 on 0.17.10). Bread 1.17.11 rebuilds a Guardian account's request with its own SDK and compares the bytes, so a 0.18 request failed with "Custom requests without authentication currently support only own output notes", while the popup still showed "Confirm Transaction" and the page got a `txId` but no note was ever created (tutorials 8, 9, 11, the bank deposit). Resolved on 2026-11-22 with Bread 1.18.0 (SDK 0.18.0). Expect Bread and the playground to move together across SDK minors.
- **0.18.1 (2026-11-25) and 0.18.2 (2026-11-27)**, bumped in #898 and #899, are the first releases that fix findings here: S1, S2 (most of it), S5, A1, A2 (the loop), PR3, V2. 0.18.1 needed one fix of ours: a worker that fails to load or crashes now rejects every pending and later call instead of hanging them (adapted in the Simulate tab). The workarounds for the fixed findings were removed on 2026-11-29 (`chore/upstream-fixed-cleanups`), checked on the built app against Testnet; each finding says what was tested. Also new, and touching code we carry:
  - `exportStore` and `importStore` deprecated (`web-sdk#81`), with `useExportStore` and `useImportStore`: S15.
  - Opening a store another live client holds logs a `console.warn`, and `MidenClient.create({ exclusive: true })` refuses instead. We do it on purpose twice: the Para client (S9) and the multisig client's `MidenClient` (R4).
  - `MidenClient.createMock` and `MockWasmWebClient.createClient` take a `storeName` (`web-sdk#557`): N1. Assertion failures carry `error.masm` (`web-sdk#192`): N2.
  - `compile.*({ package })`, `client.contracts.deploy`, `accounts.create({ auth: "none" })`: `MidenClient` only; `lib/web-client.ts` does the same through the low-level API.
  - `accounts.fundAccount` and `requestFundingNote` (S16), `protocolConfig()`, account code upgrades (`buildAccountCodeUpgrade`, `withAccountCodeUpgrade`; `spec/account-upgrades.md` has what is still missing).
  - `MidenProvider` no longer fails with a private Bread account (`ACCOUNT_IS_PRIVATE` treated as a fresh account).
- **The move to MASM (2026-11-26, `spec/remove-rust.md`)** took no finding with it. Packages and the SDK are on one protocol version since (api-compile moved to 0.19.0 with the SDK). Every user script is a MASM package deployed through `AccountComponent.fromPackage`, with slots the user declares by name: a MASM package has no storage schema, a gap in `miden-assembly` that `spec/remove-rust.md` (decision 3) records why we don't ask for. The SDK's assembler and api-compile's give the same procedure roots for the same source (checked 2026-11-29, on a component re-exporting a standards procedure), so built-in and user scripts can be mixed in one account. Assertion messages are now the author's (`assert.err`), but only the code reaches the app (N2).
- **The 2026-11-30 pass** found M1 already fixed (the earlier status had misread it), S6 asked and declined upstream before us (`web-sdk#158`), and an upstream position for R4 (`web-sdk#169`). The multisig client 0.20.0 stays on SDK 0.17.8 (M2) with the same signer (M5); a 0.19.1 client keeps working against a 0.20.0 server.
- **The 2026-12-01 run** of the Vite plugin on Vite 7 and 8 reproduced V1 and withdrew V3 (see V3).
- **0.19.0 (2026-12-03)**, bumped the same day (`#908`, merged and deployed, `cd3ee2aa`), ships the fixes for the four `web-sdk` items we filed (S15's `storeName`, S16, V1, R6's names) and R5 (`MidenConfig.network`). R1 grew a case. Read again and unchanged: S2's remainder, S7, S9, S10, S12, S13, P1, R4, R7, R9, V4, V6.
  - _A deadline set by the network:_ per its notes, an SDK before 0.19.0 can't sync once the network changes its validator quorum (it needs the node's `SyncChainMmrV2`).
  - _What the bump changed:_ `MidenConfig.network` passed for Mainnet, Testnet and Devnet (`addressNetworks` in `lib/miden-client.ts`), the `@miden-sdk/vite-plugin>vite` `peerDependencyRules` entry dropped, `CLIENT_VERSION` = `0.19.0` (S8), and our database names' comments rewritten to the `MidenClientDB_` prefix rule. One comment was missed: `accountAddress` in `lib/web-client.ts` still says `normalizeAccountId` reads a MockChain account as testnet's (`mtst1…`); since 0.19.0 it is mainnet's (`mm1…`).
  - _Bread:_ every Bread spec passed on Bread 1.18.3 (SDK 0.18.2), the Guardian ones included, so Bread accepts 0.19's requests.
  - _Not touching us:_ `keystore.get` returns `null` for a missing key (we read keys through the raw `getAccountAuthByPubKeyCommitment`), `importAccountFile` and `importNoteFile` no longer free their file (we build a new `NoteFile` per import), and `notes.listAvailable` and friends no longer free the `AccountId` (we don't call them).
  - _A dev-only fix that isn't 0.19's:_ see S1.
- **0.19.1 (2026-12-15)**, bumped the same day on `chore/miden-sdk-0.19.1`: `miden-client` 0.19.1, the protocol crates unchanged (0.19.0), so api-compile, the templates and the MASM syncs stand as they are (`pnpm templates:check` passes). No breaking change and no app change needed.
  - _Fixed for us:_ S17 (`getStatus()` answers in the browser on Testnet, Devnet and Mainnet, run 2026-12-15), which unblocks N6, and S2's `Endpoint.mainnet()`, now used by `wasmRpcClient` (`lib/web-client.ts`; `lib/constants.test.ts` holds it to `MAINNET_RPC_URL`).
  - _Not touching us:_ `notes.waitFor` (a `MidenClient` resource, R4; the React SDK's `useWaitForNotes` predates 0.19.1, and `waitForConsumableFeeNote` in `lib/miden-faucet.ts` keeps its own loop: it waits for a note carrying the fee asset, where the helper counts any payment (since 2026-12-26 ours syncs on each check too, as the helper does); not evaluated further); `transactions.insertPending` and `discardPending` (`insertPendingTransaction` and `discardPendingTransaction` on `WasmWebClient`): our Guardian proposals are executed by the playground's own client (`multisig.executeProposal`), not by Guardian; `compile.component` copying its slots (we call `AccountComponent.compile` and `fromPackage` with slots built per call); `hasProcedure` and `toPreparedSignature` borrowing their `Word` (we build one per call); the latest-call state of `useResendPrivateNotes`, `useImportNote`, `useExportNote`, `usePreview` and `useChainAnchor` (we use `resend`'s promise only, and none of the others); `useTransactionHistory`, `keystore.getAccountId`, the account-file imports and `fundAccount`'s amount check (not called); the adapter's `connect()` reading its current `network` (`MidenFiSignerProvider` already did, and A5's reconnect on a network switch stays).
  - _Unchanged (read):_ the SDK's own `createMockClient` calls in `dist/st/index.js` (four arguments; `replaceMockChain`, now `importMockStore`, passes three, leaving out the store name, as before), the adapter's TypeScript `^5.0.0` peer (the override stays), the shipped skills' list. Still open upstream: `web-sdk#713` (R4), `#714` (PR1), `#715` (P1).
  - _Bread:_ 1.19.4 (SDK 0.19.0) at the bump, 1.19.5 (SDK 0.19.1) the same day: every Bread spec passed on it, tutorial 4 on a rerun after Para's login failed.
- **0.19.2 (2026-12-16)**, bumped on 2026-12-17 on `chore/miden-sdk-0.19.2`: `miden-client` 0.19.2, the protocol crates unchanged (0.19.0), so no MASM sync. No API change (the packages' typings differ in `insertPending`'s doc comment only, and the sibling packages in their versions only), no app change, and no finding fixed.
  - _Unchanged (checked):_ `pnpm templates:check` compiles all 16, the SDK's own `createMockClient` calls still take four arguments, the shipped skills are identical, and the adapter still peers on TypeScript `^5.0.0` (the override stays).
  - _Its one fix doesn't reach us:_ a transaction recorded with `insertPending` is no longer discarded as stale when Guardian is slow to submit it (`web-sdk#741`, `rust-sdk#2866`). We don't call it: `multisig.executeProposal` executes and submits from the playground's own client.
  - _Local e2e (2026-12-17, Mainnet excluded):_ 110 passed, 6 flaky, 11 failed on a connection that dropped during the run; each of those 17 then passed on a rerun. The Miden Bank example took the longest: one rerun failed on a Testnet submit timeout, another on Bread 1.19.5 not consuming a delivered private note while its Guardian was "still settling the previous delta".
  - _Bread:_ 1.19.6 (SDK 0.19.2), pinned on 2026-12-21. Local e2e, Mainnet excluded: 170 passed, 3 flaky, none failed, with no e2e change. The Miden Bank example's first try timed out waiting for Bread's balance after the private resent withdrawal, during testnet note-transport timeouts (`FetchNotes` `DeadlineExceeded` in the trace). It passed on retry, and that step passed in 3 more runs. Both Mainnet specs passed on the in-place QA profile (`--workers=1`).
  - _Bread:_ 1.19.7 (SDK 0.19.2), pinned on 2026-12-22. Local e2e, Mainnet excluded, with no e2e change: every test passed, over two runs. In the first, 125 passed, 1 was flaky and 47 failed, all of them still running when the Mac was put to sleep five minutes in, or started after it: OrbStack paused the compile service, which then answered `too many requests in progress`. The 47 were rerun: 46 passed, and tutorial 8 passed on retry. Its first try failed while funding the wallet: Bread didn't solve the Testnet faucet's proof of work within its 30 s limit, in code that is the same in 1.19.6 (the wallet's sources at both tags). Both Mainnet specs passed on the in-place QA profile (`--workers=1`).
  - _Bread:_ 1.19.8 (SDK 0.19.2), pinned on 2026-12-25. Local e2e, Mainnet excluded: 177 passed, 1 failed on both tries, none flaky. The failure was `bread-send.spec.ts`: Bread redesigned its Send screens, so the review shortens the recipient's address (the full one opens in a bubble) and the available balance is no longer in the token's button. `sendAllUsdcx` and `availableUsdcx` (`e2e/bread-wallet.ts`), which `pnpm qa-wallet` uses too, follow the new screens; the spec then passed twice. Both Mainnet specs passed on the in-place QA profile (`--workers=1`). `pnpm qa-wallet balance` works; `fund`, which needs an invite code, was not run.
  - _Bread:_ 1.19.9 (SDK 0.19.2), pinned on 2026-12-30. Local e2e, Mainnet excluded: 163 passed, 1 failed on both tries, none flaky. The failure was the first test of `bread-funding.spec.ts`: Bread didn't solve the Testnet faucet's proof of work within its 30 s limit, so it never reached the refusal that the test provokes. The solver is the same in 1.19.8 (the wallet's sources at both tags), and the spec then passed 24 times out of 24 unchanged, 14 of them at the full run's load. It now routes the challenge too, with an easy target, and passed 12 times out of 12. `bread-send.spec.ts` passed, and so did both Mainnet specs on the in-place QA profile (`--workers=1`).

## `@miden-sdk/miden-sdk`

### S1. `workerMode: "auto"` breaks the client on Safari in a Vite build, and `workerMode` is missing from the types

- **Fixed in 0.18.1** (`web-sdk#286`) for the breakage: the classic worker, which "auto" picks for any AppleWebKit user agent without `Chrome/`, resolved the WASM against its own URL in a Vite build and got the SPA's `index.html`. It now receives the hashed URL from the main thread. Our `workerMode = "module"` override was removed on 2026-11-29 (the `mobile-safari` project passes on the built app; real Safari and iOS unchecked).
- **Open:** `workerMode` is still missing from the published types (0.19.0, read). The override came back in dev only (`e29aa41c`, shipped with `#908`): under the dev server the node polyfills prepend `import` statements to the classic worker, so it fails to run on WebKit ("the worker script failed to run"). The build is unaffected. Not the SDK's bug, but the cast it needs is the untyped `workerMode` again.
- **Ask.** Add `workerMode` to the published types.

### S2. No mainnet shorthand anywhere

- **Kind:** Gap. **Evidence:** Read.
- **Fixed in 0.18.1, except two pieces:** the `"mainnet"` shorthand for `rpcUrl`, `proverUrl` and `noteTransportUrl`, `MidenClient.createMainnet()`, and the React SDK resolving `rpcUrl: "mainnet"` (`#478`, `#544`). Since 2026-11-29 we pass `"mainnet"` as `rpcUrl` and as the prover, and `MAINNET_PROVER_URL` is gone.
- **Fixed in 0.19.1** (`web-sdk#719`): `Endpoint.mainnet()`, which `wasmRpcClient` uses since the bump (`lib/web-client.ts`). `MAINNET_RPC_URL` stays for the one caller that takes a URL (the multisig client's `midenRpcEndpoint`, through `rpcUrls` in `lib/miden-client.ts`), and `lib/constants.test.ts` checks it is the SDK's endpoint.
- **Still open (0.19.1, read).** `MidenProvider` resolves `rpcUrl` only (`resolveRpcUrl`), handing `noteTransportUrl` to `WebClient.createClient` as it is, for testnet and devnet too, so `MAINNET_NOTE_TRANSPORT_URL` stays.
- **Ask.** The note transport shorthand in the React SDK.

### S3. Sign callbacks relayed through the worker time out after a fixed 30 s

Fixed in 0.18.0: `sign` waits without a limit under the worker, and `callbackTimeoutMs` sets one (`getKey` and `insertKey` keep 30 s; `createParaMidenClient` passes it through since 0.18.1). `lib/para-client.ts` dropped its `useWorker: false` on 2026-11-29: tutorial 4 passes in worker mode, with a signature left pending for 40 s and a dismissed one.

### S4. A failed sign callback's error is replaced by a generic auth failure

- **Kind:** Improvement. **Evidence:** Read (`lastAuthError()` exists and documents the erasure).
- **What happens.** When the `sign` callback throws (the user dismisses the signer's modal), the transaction executor rejects with its own auth-request diagnostic. The callback's error and message are gone.
- **Workaround.** `lib/para-client.ts` wraps `sign` to capture the error (`takeSignError`), and `hooks/use-transactions.ts` rethrows it in place of the executor's.
- **Note.** `MidenClient.lastAuthError()` now does the same capture, but only with `useWorker: false`, and the caller still has to know to ask. We can switch to it.
- **Ask.** Attach the callback's error as `cause` on the error the transaction call rejects with, in worker mode too.
- **Status (0.18.2).** Stands (not re-read). 0.18.1 keeps a failed `getKey` lookup visible in the rejected error (`web-sdk#516`); nothing says the same for `sign`. `lastAuthError()` still reads the main-thread instance only (its doc comment says so).
- **Status (0.19.0).** Partly fixed (run 2026-12-03 in Chromium, SDK 0.19.0, a `MidenClient` with an external keystore whose `sign` throws `Error("User cancelled signing")`, executing a transaction on a funded public Testnet wallet). In worker mode and with `useWorker: false`, the rejected error is `TRANSACTION_EXECUTION_FAILED` with the callback's message appended to the kernel diagnostic (`…auth::request' …: User cancelled signing`). The error object itself is not attached (no `cause`, and its own fields are gone). `lastAuthError()` returns it with `useWorker: false` and `null` in worker mode. `use-para-transaction.tsx` already detects a cancel with `includes`, so `takeSignError` now only keeps Para's own message for other signing failures, which the toast would otherwise show after the kernel diagnostic.

### S5. The exported `AuthScheme` is not the one `createAuthComponentFromCommitment` takes

Fixed by 0.18.2 (not traced to a PR): `createAuthComponentFromCommitment` and the raw client's `newFaucet` accept the friendly `AuthScheme` const (`AuthScheme.ECDSA`, `AuthScheme.Falcon`) or the wasm enum's number. Our `getWasmOrThrow()` detours (`lib/para-client.ts`, `lib/simulation/run.ts`) were removed on 2026-11-29.

### S6. A pre-0.17 store is cleared silently when the client opens it

- **Kind:** Gap. **Evidence:** Comment (commit fc8e49f, 2026-10-22, from reading 0.17.4–0.17.6).
- **What happens.** Opening a store below Dexie schema version 8 whose `clientVersion` stamp is missing or below 0.17.0 clears it, and nothing tells the app, whose own state then points at an empty store.
- **Workaround.** `lib/utils/store.ts` (`isOutdatedStore`, `deleteOutdatedMidenStores`, about 130 lines) reads each IndexedDB's Dexie version, `settings` key path and stamp before the SDK opens it, mirrors the SDK's rule, and drops the app's state with the store. `MidenProvider` holds the SDK provider back until that settles.
- **Not to be filed:** asked as `web-sdk#158` and closed as not planned on 2026-10-29. Since `#464` the only clear left is the one-time cutover for a store stamped below 0.17.0, which a browser that opened 0.17.4 or later has already run. The question on our side is when `deleteOutdatedMidenStores` can go (a visitor whose last visit predates 2026-10-22 still needs it). Check `isOutdatedStore`'s reading of Dexie's version against the schema version at each bump: 0.18.1 and 0.18.2 added indexes through upgrades that keep every row, and nothing broke in #898 and #899.

### S7. A store written by a newer client is refused with a message only

- **Kind:** Improvement. **Evidence:** Read (the message is in the WASM glue; no code in `MidenErrorCode` or `WasmErrorCode`).
- **What happens.** Since 0.17.4 the SDK refuses to open or import a store stamped by a newer client. The error carries no code.
- **Workaround.** `components/providers/miden-provider.tsx` matches `error.message.includes("written by a newer Miden client")` to show the right explanation.
- **Ask.** Give it a code (`STORE_NEWER_THAN_CLIENT`), like `STALE_CLIENT` and the others.
- **Status (0.18.2).** Stands (not re-read): the message match is still in `miden-provider.tsx`, and no such code appears in the installed types.

### S8. No supported way to seed a store, or to start syncing from a recent block

- **Kind:** Gap. **Evidence:** Read for our side; the dump format is undocumented as far as the shipped docs and skills go.
- **What happens.** The playground starts every sandbox and tutorial from a store it imports. There is no API to produce an empty store for a network, so we hand-build the JSON dump: all 24 tables, the genesis block header and the `protocol_config:<commitment>` setting as base64 blobs captured from a synced client, and the `clientVersion` stamp. A network reset means capturing them again. The stamp must equal the SDK version, which we copy by hand.
- **Workaround.** `lib/utils/store.ts` (`defaultStore`, `CLIENT_VERSION`), `lib/types/store.ts`, and `lib/utils/sdk-version.test.ts`, a test whose only job is to fail when the hand-copied version drifts from `package.json`. Tutorial 2 ships a snapshot taken at block 456132 (`components/tutorials/transfer-assets-between-wallets/store.ts`) because a store starting at genesis made each new client sync every note ever sent to a shared account (2040 then), which froze the page.
- **Ask.** Any of: export the store's client version as a constant; an `exportEmptyStore(network)` or a `MidenClient.create({ startBlock })` option; a documented, versioned dump schema.
- **Status (0.18.2).** Stands, and S15 makes it more pressing. `CLIENT_VERSION` in `lib/utils/store.ts` is now `0.18.2`, still copied by hand. One alternative to the snapshot, not tried: `rust-sdk#1704` (closed 2026-02-16) says a sync on a store with no account moves its cursor to the chain tip at once, so creating the client, syncing, and only then importing the tutorial's accounts might skip the history the snapshot was taken to skip. `ClientOptions` has no start block on 0.18.2 or on `main`.
- **Status (0.19.0).** Stands. `CLIENT_VERSION` is `0.19.0` since `#908`, copied by hand again; still no start block.
- **Tutorial 2's snapshot: closed (2026-12-08).** The tutorial moved to the MockChain, where the Playground builds its accounts when it opens (`spec/mockchain-tutorials.md`, PR 4): the block-456132 snapshot (`store.ts`) is deleted, and no tutorial ships a store any more. The hand-built empty store and `CLIENT_VERSION` stand.

### S9. Two clients on one store: transactions don't take the store lock

- **Kind:** Improvement. **Evidence:** Comment (`hooks/use-transactions.ts`, updated in fc8e49f); Read for the `waitForIdle` typing.
- **What happens.** The Para client shares `MidenClientDB_<network>` with the app's client. Syncs and note imports are serialized by the store's Web Lock, a transaction is not, so the app client's sync can interleave with the Para client's transaction.
- **Workaround.** `submitParaTransaction` pauses the app's auto-sync, races `waitForIdle()` against a 5 s timeout, runs the transaction, then resumes. `waitForIdle` is typed on `MidenClient` but not on the `WasmWebClient` that `useMiden()` returns, hence the cast `(client as { waitForIdle?: () => Promise<void> })`.
- **Ask.** Have transaction execution take the store lock, or document the supported pattern for two clients on one store. Type `waitForIdle` on `WasmWebClient`.
- **Status (0.18.2).** Stands (read for the typing: `waitForIdle` is on `MidenClient` only). 0.18.1 names the situation: a second client on an open store logs a `console.warn`, and `exclusive: true` refuses. That is a position ("don't") more than a pattern, and the Para integration needs two clients on one store. 0.18.2 lets read-only calls complete during a sync or a proof instead of queueing, which shortens what we wait for.

### S10. `glob` is a runtime dependency of the browser SDK

- **Kind:** Improvement. **Evidence:** Read (`"glob": "^11.0.0"` in `dependencies`; no import of it in `dist` or `js`).
- **What happens.** Every app installing the SDK gets `glob` and `minimatch`, with their advisories (GHSA-g3hv-75wg-m249).
- **Workaround.** Paired `minimatch` and `glob` overrides in `pnpm-workspace.yaml`.
- **Ask.** Move `glob` to `devDependencies`.
- **Status (0.18.2).** Stands (read): `"glob": "^11.0.0"` is still in `dependencies`, on 0.19.0 too.

### S11. The eager entry awaits the WASM at import, and sibling packages import it

- **Kind:** Improvement. **Evidence:** Read (`@miden-sdk/para-react` imports `@miden-sdk/react`; the adapters peer on the eager entries) and `docs/claude/vite-build.md`.
- **What happens.** Any module graph reaching `@miden-sdk/miden-sdk` or `@miden-sdk/react` waits for a 4–6 MB WASM before it runs. The `/lazy` entries exist, but the wallet adapter, the Para packages and the multisig client import the eager ones, and mixing the two gives two WASM instances (`WASM_CLASS_MISMATCH`).
- **Workaround.** The app shell is kept SDK-free by hand (`*View` components, a lazy root route) and a build plugin fails the build if the entry's static graph reaches the SDK (`shellIsSdkFree` in `apps/web/vite.config.ts`).
- **Ask.** Let the sibling packages work with the lazy entry, or document that an app using any of them cannot use `/lazy`.
- **Status (0.18.2).** Stands (not re-read).

### S12. Console output in production

- **Kind:** Improvement. **Evidence:** Read.
- `WebClient` logs `"WebClient: Web Workers are available."` on every client creation. `@miden-sdk/para`'s `signCb` calls `console.time("Para Signing Time")`. Route both through the `observer` hook or drop them.
- **Status (0.18.2).** Stands (read): both calls are still there, on 0.19.0 too. 0.18.1 adds a third on purpose, the shared-store warning (S9).

### S13. `getConsumableNotes` lists notes that spend from the account, and nothing on the record says so

- **Kind:** Improvement. **Evidence:** Read for the code (`isStandardPaymentNote` in `js/utils.js`, applied in `notes.listAvailable` and `transactions.consumeAll` only) and for the 0.17.10 typings; the PSWAP case is from the 0.17.9 release notes (`web-sdk#537`), not reproduced here.
- **What happens.** The note screener reports every note a trial consume succeeds for. That includes another trader's public PSWAP order when the account holds the asset the order asks for, and consuming it fills the order from the account's vault. 0.17.9 filters the high-level lists (`notes.listAvailable`, `consumeAll`, `useNotes().consumableNotes`, `useWaitForNotes`) down to P2ID and P2IDE. `WebClient.getConsumableNotes` and `notes.listConsumable` still return everything, and a caller has to know to run `isStandardPayment(record)` on each record. 0.17.10 says so in `getConsumableNotes`' doc comment, and puts a `standardPayment` flag on `useNoteStream`'s `StreamedNote` and on the wallet adapter's `InputNoteDetails`. `ConsumableNoteRecord` still has none.
- **Workaround.** `waitForConsumableFeeNote` (`apps/web/lib/miden-faucet.ts`), the one place we consume a note the user didn't pick, now keeps only `isStandardPayment` records. The consume dialog still lists every note on purpose: the user picks them by name, and tutorial 8's custom note has to show up.
- **Ask.** Put the distinction on the record too (`ConsumableNoteRecord.isStandardPayment()`, or the script's well-known kind), as 0.17.10 did for `StreamedNote` and `InputNoteDetails`, so a UI listing every note can mark the ones that spend from the account.
- **Status (0.18.2).** Stands (read): `ConsumableNoteRecord` has `inputNoteRecord()` and `noteConsumability()` only. 0.18.1 adds typed decoders (`P2idNote.tryFromNote`, `PswapNote.tryFromNote`, and the others) and `useNoteConsumability`, which tell more about a note once you hold it, not on the list's record.

### S14. The docs say an undeclared foreign account isn't loaded, and a public one is

- **Kind:** Improvement (docs). **Evidence:** Read (miden-client 0.17.5, `src/store/data_store/mod.rs`: `get_foreign_account_inputs` → `fetch_and_cache_foreign_account`) and reproduced (tutorial 10's `copy_count` executed, proved and accepted on testnet with no foreign account declared, 2026-11-16).
- **What happens.** The `web-client-usage` skill's "Foreign accounts (FPI)" section says "Only the accounts you name are fetched", and frontend-pitfalls FP13's "second trap" says only the accounts you name are declared. `withForeignAccounts`' doc comment says only "Registers foreign accounts referenced by the transaction", which reads as a requirement. In fact the executor asks the client's data store for a foreign account when the code reaches it, and on a cache miss the store fetches a public one from the node at the reference block, storage map keys included. `executeProgram` builds the same data store.
- **Workaround.** None needed: since the generic Invoke dialog, the account page declares no foreign account, so an `AccountId` argument is a plain argument (a private or uncommitted wallet passed to a procedure that only stores it no longer fails).
- **Ask.** Document what declaring is still for (a private account's state through `ForeignAccount.private`, storage requirements fetched up front) and that a public account works without it. Say whether the lazy fetch is a contract or an accident: we now rely on it.
- **Status (0.18.2).** Stands (read for the skill: `web-client-usage` still says "Only the accounts you name are fetched").

### S15. `exportStore` and `importStore` are deprecated, and nothing replaces what we use them for

- **Kind:** Gap. **Evidence:** Read (`@deprecated` on both since 0.18.1, `web-sdk#81`).
- **What rests on it here.** Every sandbox and tutorial starts from an imported dump (`defaultStore`, S8), tutorial 2 ships a snapshot of a synced store, saved projects and project links are `exportStore()` dumps kept in `PlaygroundProjects`, a workspace switch is `clearMidenStorage()` then `importStore()` (`popState`, `hooks/use-app-state.ts`), and `spec/project-export.md` proposes the dump as a download.
- **What the deprecation offers.** "Create the client with the right `storeName` and manage store instances, or export or restore only the state you need through the typed APIs." The typed APIs cover an account (`exportAccountFile`) and a note (`exportNoteFile`), not a store's sync state, transactions, tags or settings; a store per `storeName` can't be handed to another browser or seeded from a file. `useExportStore`'s note points to `useMidenClient().accounts.export`, which the `WasmWebClient` it returns doesn't have (R4). No removal version is named. The decision (`#81`, closed 2026-11-25 by `#618`) had no app using the dump in the thread.
- **Fixed in 0.19.0, the part we asked for** (`#670`, fixed by `#678`): `MidenConfig.storeName` names a local store, handed to `WebClient.createClient` as it is (name it `MidenClientDB_…` if `clearMidenStorage` should reach it, R6). A connected signer still selects its own store, and session accounts are kept per local store. The maintainer kept the client lifetime as it was: the app has to stop work on the old workspace before it deletes or reopens its store, and the provider blanks its children during the switch (R1).
- **What stands.** The deprecation, with no removal version; S8 and tutorial 2's snapshot have no typed equivalent; nothing deletes one store. The playground doesn't use `storeName`: moving workspaces onto it is `workspace-stores.md`, not planned.
- **What we can do without upstream** (2026-12-01, from reading `export.ts` and `import.ts`; not tried). A store is one IndexedDB database, so the playground can copy one into another, delete one, and write a dump's rows itself, at the price of owning the dump format.

### S16. `accounts.fundAccount` and `requestFundingNote` refuse Testnet's and Devnet's faucets

Fixed in 0.19.0 (`#673`, after our `web-sdk#672`). Since faucet 0.17, `get_metadata`'s `id` is the node's funding service account (the wallet the notes are sent from), not the faucet issuing the asset, and `/get_tokens` returns `{"note_id":"0x…"}` without `tx_id`; the helper checked both and failed on Testnet and Devnet (reproduced 2026-11-29 and 2026-12-01; upstream's test faked the pre-0.17 faucet). A receipt now carries `transactionId: null` when the faucet gives none, and `fundAccount` checks the committed note's asset before consuming it. Not run by us: `lib/miden-faucet.ts` makes the same three requests itself, treats `id` as the funder, reports the proof-of-work's progress, and has no reason to switch.

### S17. `RpcClient.getStatus()` fails in the browser: the nodes reject its `Accept` header

- **Kind:** Bug. **Evidence:** Reproduced and traced to one request header (SDK 0.19.0; Testnet and Devnet on node 0.18.4, Mainnet on 0.18.3; 2026-12-03 and 2026-12-07). The source was read on 2026-12-07 (`0xMiden/rust-sdk` at `v0.19.0` and `next`, `tonic-web-wasm-client` 0.9).
- **What happens.** In a browser, on a stateless `RpcClient` (`new RpcClient(Endpoint.testnet())`, no store), `getStatus()` rejects in ~120 ms against a healthy node, with `failed to get node status: accept header validation failed: server rejected request - please check your version and network settings (client version: 0.19.0, genesis commitment: none)`. Its doc comment (`miden_client_web.d.ts`, above `getStatus`) says the request "skips the client's version and genesis negotiation, so it also answers when the node runs an incompatible version". Other stateless calls get through: in the same page, on the same endpoint, `getBlockHeaderByNumber()` returned the chain tip.
- **The cause.** The request does skip the negotiation: it leaves out the client's `Accept: application/vnd.miden; version=0.19.0`. The gRPC-web transport then sends its own default, `Accept: application/grpc-web+proto` (seen on the wire in Chromium, next to `application/vnd.miden; version=0.19.0` on `GetBlockHeaderByNumber`), and the node rejects an `Accept` that names no `application/vnd.miden` type: `grpc-status: 3`, `server does not support any of the specified application/vnd.miden content types`. With no `Accept`, `*/*`, `application/vnd.miden` or `application/vnd.miden; version=0.19.0`, the same request is answered, on Testnet, Devnet and Mainnet.
- **Where it is.** In the Rust client (`0xMiden/rust-sdk`, the `miden-client` crate), not in `web-sdk`, whose `getStatus` only calls `get_status_unversioned()`. That builds a second API client with `ApiClient::new_client_without_accept_header` (`crates/rust-client/src/rpc/tonic_client/api_client.rs` at `v0.19.0`, `crates/grpc/src/tonic_client/api_client.rs` on `next`, unchanged there). Its wasm variant sets no `accept` metadata, and `tonic-web-wasm-client` always appends `Accept: application/grpc-web+proto` unless the request overrides it (`src/call.rs`): in a browser "without an Accept header" can't happen through this transport. The native variant goes through tonic's channel, which adds none.
- **Only the web build.** From the Node binding (`js/node-index.js`, the native variant), `getStatus()` answers on the three networks in ~400 ms. A plain `fetch` from a page (a 5-byte empty gRPC-web message, `Accept: application/vnd.miden`) is answered too, CORS included: the node's `Status` endpoint is fine.
- **Seen also.** With the node unreachable (its requests aborted with Playwright's `context.route`), `getStatus()` rejects at once with `grpc request failed for status: … TypeError: Failed to fetch`. When the request hangs (routed and never answered, 2026-12-07), it rejects after 10 s, the client's own deadline: `request to Miden node timed out; the node may be under heavy load`. The 2026-12-03 note that it never settles wasn't reproduced.
- **What it cost.** Plan N6 (the network badge saying when the node is unreachable, [`sdk-features.md`](sdk-features.md#n6-node-health)) was blocked on it until 0.19.1. `checkHealth` and `monitorHealth` aren't an alternative: they're `MidenClient`'s (R4).
- **Workaround.** None was taken in the app, by decision (2026-12-03, confirmed 2026-12-07 with the cause known). Two existed: the app's own `fetch` of `Status`, and the sync's failures alone (`useSyncState().error`), which can't tell a node outage from a local sync failure (built and tested, never shipped). Since 0.19.1 the app calls `getStatus()` itself (`clientPingNode`, `lib/web-client.ts`).
- **Ask.** In the wasm `new_client_without_accept_header`, set `accept: application/vnd.miden`, without a version or genesis, which the nodes answer. Or have the node accept `application/grpc-web+proto` on its status endpoint.
- **Status (0.19.1).** Fixed: `0xMiden/rust-sdk#2859`, filed 2026-12-07 with the text below, was closed on 2026-12-11 by `rust-sdk#2863` (the client drops its `Accept` workarounds, the node not validating versions), released in `miden-client` 0.19.1. Run on 2026-12-15 in Chromium on SDK 0.19.1: `getStatus()` answers on Testnet and Devnet (node 0.18.4) and on Mainnet (0.18.3, through `Endpoint.mainnet()`).

As filed on `0xMiden/rust-sdk` (the web SDK's `RpcClient.getStatus()` is how it shows):

````markdown
**`get_status_unversioned()` always fails on wasm: the node rejects the `Accept` header**

In a browser, `RpcClient.getStatus()` fails against a healthy node. Seen with `@miden-sdk/miden-sdk` 0.19.0 in Chromium, on Testnet, Devnet and Mainnet.

```ts
const rpc = new RpcClient(Endpoint.testnet());
await rpc.getBlockHeaderByNumber(); // ok
await rpc.getStatus();
// failed to get node status: accept header validation failed: server rejected
// request - please check your version and network settings (client version:
// 0.19.0, genesis commitment: none)
```

The same code works from the Node build.

**Cause**

`get_status_unversioned()` uses `ApiClient::new_client_without_accept_header`. On wasm that client sets no `accept`, so `tonic-web-wasm-client` sends its default, `Accept: application/grpc-web+proto`, and the node rejects it. The native client sends no `Accept` at all, which the node allows.

The node's behaviour can be checked with curl:

```sh
printf '\x00\x00\x00\x00\x00' > empty.bin
status() {
  curl -s -D - -o /dev/null -X POST \
    https://rpc.testnet.miden.io/miden.node.v1.NodeService/Status \
    -H 'content-type: application/grpc-web+proto' -H 'x-grpc-web: 1' \
    -H "accept: $1" --data-binary @empty.bin | grep -i '^grpc-'
}
status 'application/grpc-web+proto' # grpc-status: 3
status 'application/vnd.miden'      # ok (prints nothing)
status '*/*'                        # ok (prints nothing)
```

The rejection message is `server does not support any of the specified application/vnd.miden content types`.

**Possible fix**

Have the wasm `new_client_without_accept_header` set `accept: application/vnd.miden`, with no version or genesis. The code is the same on `v0.19.0` and `next`.
````

### S18. `withSyncLock` is exported without typings

- **Kind:** Gap. **Evidence:** Read (0.19.2). **Status:** Filed as `web-sdk#743` on 2026-12-18.
- `dist/st/index.js` and `dist/mt/index.js` export `withSyncLock` and the shipped `frontend-pitfalls` skill documents it, but no `.d.ts` declares it.
- **Ours:** `importMockStore` (`lib/mock-chain.ts`) swaps a mock client's store and chain under it, and `proveMockBlock` proves a block and saves its chain under it. `lib/mock-sync-lock.ts` imports it with a `@ts-expect-error`. Drop that once it's declared.
- **Ask:** declare it in the public types, with its JSDoc warning about what the callback must not wait for.
- **Not asked:** that `importStore` take the lock. It's deprecated (see `web-sdk#670`), and the skill says it takes no lock and must run only while no client uses the store. The `ForestOutOfBounds` panic fixed in #962 came from our import under a live client, not from an SDK bug.

### To re-check before filing

Old workarounds whose cause I could not confirm from the installed code:

- **Input note records without metadata.** `clientGetAllInputNotes` (`lib/web-client.ts`) fetches notes from the node with `RpcClient.getNotesById` and overwrites `record.metadata` on the store's records, because some records (an expected output note, for one) come back without type, tag and sender. Dates from 2025-10.
- **`importNoteFile` resolves before the note is readable.** `clientImportNoteFile` polls `getInputNote` with `waitUntil` after the import. Dates from 2026-06.
- **Asset words built by hand.** `encodeProcedureArguments` (`lib/utils/procedure-inputs.ts`) encodes an `Asset` argument's eight felts from the faucet ID and the amount. `FungibleAsset.vaultKey()` and `intoWord()` give the same words in 0.18.2 (our comment says so), so this is no longer a gap: the hand encoding stays because that module runs without the WASM. Nothing to file.

## `@miden-sdk/react`

### R1. `loadingComponent` unmounts the whole tree while the client re-initializes

- **Kind:** Improvement. **Evidence:** Read (`if (isInitializing && loadingComponent) return loadingComponent`).
- **What happens.** While the client initializes, on load and again on every config change, `MidenProvider` renders `loadingComponent` instead of its children. Signer providers mounted inside it are unmounted and remounted: Para redid its setup and flashed its fallback, and any open menu closed.
- **Workaround.** No `loadingComponent`; `MidenClientGate` (`components/providers/miden-provider.tsx`) sits below the signer providers and holds only the page back. Shipped as PR #767.
- **Ask.** Document that `loadingComponent` replaces the children, or offer a gate component that can be placed lower in the tree.
- **Status (0.18.2).** Stands (read): the early return is unchanged.
- **Status (0.19.0).** Stands, and widened (read): the early return is now `if (isWorkspaceTransitionPending && committedClient !== null || isInitializing && loadingComponent)`. During a `storeName` change (S15) the provider returns `loadingComponent` even when none was given, so it renders nothing and every child unmounts, `MidenClientGate`'s signer providers included. Our gate avoids the second half only. Whoever moves saved projects to `storeName` has to plan for it, or ask upstream for the transition to keep the children mounted with `client` null, which `isReady` already reports.
- **What it means for the playground (2026-12-03, read in the installed 0.19.0 and our tree; nothing run).**
  - _Today, nothing._ The blank needs a pending store transition (`dist/index.mjs:690-692`, `:952`): a changed `storeName`, which we don't pass, or a connected signer above `MidenProvider`, and ours sit inside it, so it sees none (`useSigner()` is null). A network switch or a MockChain restart re-initializes the client without blanking, as before.
  - _What the blank is._ One commit: the render after `storeName` changes returns no children, then the init effect sets the client to null (`resetInMemoryState`, `setClient(null)`) and the children come back. Short, but a real unmount: everything under `RawMidenProvider` loses its state and remounts. On purpose: on `#670` the maintainer asked for "an in-flight switch test showing that stale clients cannot populate the new workspace state", and `#678` "invalidate[s] old reads when a workspace switch starts".
  - _What would break with `storeName`._ Every switch, not only a project's: a store name per workspace changes on a network switch too. `ParaSignerProvider` remounts, redoes its setup and shows its fallback shell, which is what `#767` fixed; `MidenClientGate` can't help, it sits below what unmounts. `MidenFiSignerProvider` remounts and loses the connection, and `MidenFiReconnect` reconnects from its stored flag, where a project switch on the same network leaves the wallet connected today (whether Bread prompts then: not checked). The `Toaster` is under `Providers` (`components/lib/root-layout.tsx`), so a "workspace couldn't be opened" toast fired during the switch would probably go. And the switch's driver, `popState`, runs from an effect in `NetworkBadge`, inside the tree: a sequence that seeds a store, changes the name, waits for the new client, resets Para and syncs would have to move above the provider.
  - _What is fine._ The page: the gate already swaps it for the shell on a network switch, and a project switch replaces all it shows; a project switch on the same network would newly remount it (open dialogs, local tab state). The app state: the network, the query client and the queued `nextState` are in `OuterProviders`, above the provider.
  - _A way round, not to take lightly._ We already replace `WasmWebClient.createClient` for the MockChain (`lib/miden-client.ts`). That wrapper could fill in the store name while the provider's `storeName` stays unset, a new config object triggering the re-initialization as `restarts` does: the provider would see no transition and never blank. But the old client then stays committed until the new one is ready, the very case the blank guards against, so the stale-client problem becomes ours (`MidenClientGate` keyed on the store name, `State.workspaceRun`), on top of a patched static. Untested. Only if `importStore` is removed and the provider stays as it is.
  - _Decision (2026-12-03)._ Left alone: nothing filed, nothing asked on `#670`, N3 not planned. If it is reopened, the ask is small: keep the children mounted with `client` null during a transition, or make the blank opt-out. The likely objection is that a hook mid-call holds the old client in a closure, which a null context doesn't stop; our answer would be `State.workspaceRun`, which already drops stale dispatches.

### R2. A new `config` object re-initializes the client

- **Kind:** Improvement. **Evidence:** Read (`useMemo(..., [config])` feeding the init effect).
- **What happens.** `MidenProvider` compares `config` by identity. An inline object literal, the form the docs show, re-creates the client on every parent re-render.
- **Workaround.** `useMemo` around the config in `miden-provider.tsx`.
- **Ask.** Compare the config's fields, or warn in the docs.
- **Status (0.18.2).** Stands (not re-read).

### R3. `isInitializing` turns true a tick after the config changed

- **Kind:** Bug (minor). **Evidence:** Comment (`MidenClientGate`).
- **What happens.** After a network switch, children render once more with `isReady: true`, the old client and the new network.
- **Workaround.** `MidenClientGate` also tracks the network the current client was created for.
- **Ask.** Flag the re-initialization in the same render as the config change.
- **Status (0.18.2).** Stands (not re-read); `MidenClientGate` still tracks the network.

### R4. Hooks expose `WasmWebClient`, never `MidenClient`

- **Kind:** Gap. **Evidence:** Read (`useMiden().client` and `useMidenClient()` are typed `WasmWebClient`; `MultisigClient`'s constructor takes `MidenClient`).
- **What happens.** The resource API (`client.accounts`, `client.transactions.submit`, `waitForIdle`, `lastAuthError`) and every package built on `MidenClient` are out of reach from the React provider's client.
- **Workaround.** `hooks/use-multisig.ts` creates a second `MidenClient` on the same store just to hand it to `MultisigClient`, and `lib/multisig-cache.ts` manages its lifetime (one per workspace, network and signer, terminated on scope change). `lib/web-client.ts` uses the low-level `WebClient` API throughout.
- **Ask.** Expose the provider's `MidenClient` (`useMiden().midenClient`).
- **Status (0.18.2).** Stands (read): `client: WasmWebClient | null` in the hooks' types, no `midenClient`. The second client now also triggers 0.18.1's shared-store warning. To quote when filing: `web-sdk#169` (closed 2026-10-17) was this problem seen from the multisig client, and a maintainer wrote there that a second client on one store "should ideally never be done, even as a workaround. `MidenClient` needs to expose as much functionality as needed". It was closed on `MidenClient` gaining the missing methods (`#170`); the React hooks still hand out the low-level client, which is what keeps our second one. S15's draft cites one consequence (a deprecation note naming `useMidenClient().accounts`).
- **Status (0.19.0).** Stands (read): `useMidenClient()` still returns `WasmWebClient`, and `MidenClient`'s constructor is not in the public types. The second client logs 0.18.1's shared-store warning twice in `guardian-wallet.spec.ts` (seen in a Chromium trace, 2026-12-03). Filed as `web-sdk#713` on 2026-12-03.

### R5. The network is inferred from substrings of the RPC URL

Fixed in 0.19.0: `MidenConfig.network` (`"mainnet" | "testnet" | "devnet"`) sets the Bech32 prefix and wins over the URL. Without it, a URL naming no network now formats `mm1` addresses (0.18 rendered the hex ID). Since `#908` the provider passes `network` for Mainnet, Testnet and Devnet (`addressNetworks`); local and MockChain pass none (a local node's URL reads `mdev`, and MockChain addresses come from `accountAddress`).

### R6. `clearMidenStorage` deletes any IndexedDB whose name contains "miden", and hides failures

- **Kind:** Bug. **Evidence:** Read, and reproduced on 2026-12-01.
- **Names: fixed in 0.19.0** (`#693`, merged 2026-12-02). We opened the same fix as a PR, `web-sdk#680` (from `walnuthq/web-sdk`, branch `fix/clear-miden-storage-names`), closed unmerged as landed with its follow-up. `clearMidenStorage` and `migrateStorage` now match the case-sensitive prefix `MidenClientDB_`, so an app's own databases, the mock store and a store named without the prefix are left alone. Before, it deleted any database whose name contained "miden" in any case (the PR's repro, Chromium and WebKit: of `MidenClientDB_mtst`, `Midenhall-CRM`, `app`, `miden-notes-app-drafts`, `mock_client_db`, `unrelated`, it deleted the first, second and fourth), and upstream's own test expected `miden-client-db` and `MidenStore` to go, so the loose match may have been meant. Our database names (`PlaygroundProjects`, the MockChain sandbox's) were kept, so saved data isn't orphaned.
- **Failures: unchanged, not filed, by decision (2026-12-02).** `catch {}`, and a blocked delete resolves after a `console.warn`, so the caller can't tell a cleared store from an untouched one, and `migrateStorage` stamps its version over a store that wasn't deleted. It costs us nothing observed: `popState`'s guard around the clear (PR #803) can't fire, but `importStore` empties every table before writing (`forceImportStore`), so a clear that did nothing is invisible on a switch. A fix would have to choose what the function reports, whether a blocked delete is waited for, and what `migrateStorage` does when nothing was cleared (not stamping would reload forever with the default `reloadOnClear`). The PR offered an issue with a reproduction if upstream wants one.
- **What the 2026-12-01 run showed** (scratch app, 0.18.2, Chromium and WebKit): with a plain connection held in a second tab, the call resolves `undefined` in 1 ms and the database stays; a second call while the first delete is pending never settles (8 s waited); without `indexedDB.databases()` it deletes nothing; and a live client in another tab doesn't block, since Dexie closes its connection on `versionchange`: the delete succeeds and that tab's client reopens an empty store on its next call.

### R7. Pure helpers are only reachable through the WASM-loading entry

- **Kind:** Improvement. **Evidence:** Read (single entry exports `createMidenStorage`, `formatAssetAmount`, `parseAssetAmount`, `normalizeAccountId` next to the hooks).
- **What happens.** Code that must run before the WASM loads can't import them.
- **Workaround.** `lib/utils/storage.ts` re-implements `createMidenStorage("miden-playground")` with the same key layout.
- **Ask.** A WASM-free subpath (`@miden-sdk/react/utils`) for the helpers that don't need the SDK.
- **Status (0.18.2).** Stands (read): the package exports `.`, `./lazy`, `./mt` and `./mt/lazy`.

### R8. `activeSigner` ignores sessions restored on load

- **Kind:** Bug (minor). **Evidence:** Comment (`components/lib/wallet-button.tsx`).
- **What happens.** `useMultiSigner().activeSigner` is set only by `connectSigner()`. A wallet that reconnects by itself after a reload is connected but not active.
- **Workaround.** Fall back to the first signer whose `isConnected` is true.
- **Ask.** Set `activeSigner` when a registered signer becomes connected and none is active.
- **Status (0.18.2).** Stands (not re-read); the fallback is still in `wallet-button.tsx`.

### R9. Auto-sync keeps running in a hidden tab, and pauses aren't counted

- **Kind:** Improvement. **Evidence:** Read for our side.
- **What happens.** `autoSyncInterval` polls the node and the note transport while the tab is hidden. `useSyncControl` exposes one shared pause flag, so two independent pausers (tab hidden, a transaction in flight) can resume each other's pause.
- **Workaround.** `components/providers/pause-sync-when-hidden.tsx` pauses on `visibilitychange` and tracks whether the pause is its own (`ownsPause`).
- **Ask.** A `pauseWhenHidden` config option, and pauses that return a release function.
- **Status (0.18.2).** Stands (read): no `pauseWhenHidden` and no `visibilitychange` listener in the package.

### R10. Signer packages get their own copy of `@miden-sdk/react` in Vite's dev pre-bundle

- **Kind:** Improvement. **Evidence:** Comment (`externalizeMidenReact` in `vite.config.ts`).
- **What happens.** Vite pre-bundles `@miden-sdk/miden-wallet-adapter` and `@miden-sdk/para-react` with `@miden-sdk/react` inlined, so their providers can't see the app's `MidenProvider` and `MultiSignerProvider` contexts.
- **Workaround.** A Rolldown plugin in `optimizeDeps` that marks `@miden-sdk/react` (and `/lazy`) external.
- **Status (0.19.0).** `@miden-sdk/vite-plugin` does the same, and runs on Vite 8 (V3 withdrawn); a small app shares the context even without either. With V1 fixed, registering the upstream plugin in place of ours needs no peer override; untried, and whether the playground still needs its own is untested.

## `@miden-sdk/miden-wallet-adapter`

### A1. `WalletAdapterNetwork` has no mainnet value

Fixed in 0.18.1 (`WalletAdapterNetwork.Mainnet`); our `"mainnet" as WalletAdapterNetwork` cast was removed on 2026-11-29.

### A2. `autoConnect` re-prompts forever after a disconnect or a dismissed prompt

Fixed in 0.18.1 for the loop (`web-sdk#580`): a wallet whose auto-connect failed or was rejected isn't retried until selected explicitly. Not checked: whether a manual disconnect sticks across the auto-select, and whether `autoConnect` prompts a wallet the user never connected. `autoConnect` stays off and `components/providers/midenfi-reconnect.tsx` stays (it remembers a connected wallet, reconnects once per page load and network, forgets it on disconnect), for A5 too.

### A3. Without the extension, connecting opens the store and can loop

- **Kind:** Bug. **Evidence:** Read for `connect()` (`window.open(adapter.url)`, then throws `WalletNotReadyError`); Comment for the modal loop.
- **What happens.** `connect()` on a wallet that isn't installed opens the Chrome Web Store in a new tab and throws. The adapter's modal calls `connect()` whenever a wallet is selected, and the provider re-selects its only wallet after each failure (A2), so it loops.
- **Workaround.** `wallet-button.tsx` checks `readyState` first and shows its own install dialog.
- **Ask.** Don't open a tab from `connect()`; surface "not installed" as a state the UI can render.
- **Status (0.18.2).** Stands (read): `window.open(adapter.url, "_blank")` is still in `WalletProvider` and `MidenFiSignerProvider`. With A2 fixed, the loop it fed should be gone.

### A4. Transaction amounts are typed `number`

- **Kind:** Bug. **Evidence:** Read (`SendTransaction`, `ConsumeTransaction` and the `create*Transaction` helpers take `amount: number`; `Asset.amount` is a `string`).
- **What happens.** Amounts are u64. Above 2^53 − 1 a `number` rounds, so such an amount can't be sent correctly.
- **Workaround.** `lib/utils/safe-amount.ts` (`toSafeNumber`) refuses those amounts.
- **Ask.** Accept `bigint | string`.
- **Status (0.18.2).** Stands (read): `amount: number` in `transaction.d.ts`. The SDK's own methods moved the other way in 0.18.1 (they reject an unsafe `number` and take a `bigint`), which makes the adapter the odd one out.

### A5. A connected session can't change network

- **Kind:** Gap. **Evidence:** Comment (`midenfi-reconnect.tsx`).
- **What happens.** Changing the provider's `network` prop does nothing to a live session, which stays on the network it was connected with.
- **Workaround.** On a network switch, `MidenFiReconnect` disconnects and reconnects, which prompts again.
- **Ask.** Reconnect when `network` changes, or expose `switchNetwork()`.
- **Status (0.18.2).** Stands (read: no `switchNetwork`). 0.18.1 adds an `accountChange` event for a wallet switching account, not network.

### A6. Consuming a note through the adapter requires a faucet and an amount

- **Kind:** Gap. **Evidence:** Read (`ConsumeTransaction(faucetId, noteId, noteType, amount, noteBytes?)`).
- **What happens.** A note carrying no asset, or several, can't be described.
- **Workaround.** `hooks/use-consume-notes.ts` refuses asset-less notes for Bread Wallet with an explanation.
- **Ask.** Make the note ID enough; the wallet can read the assets from the note.
- **Status (0.18.2).** Stands (read).

### A7. `publicKey` is a commitment with no signature scheme

- **Kind:** Gap. **Evidence:** Comment (`hooks/use-miden-wallet.ts`); see M1.
- **What happens.** Bread Wallet exposes a 32-byte commitment as `adapter.publicKey`. The commitment looks the same for Falcon and ECDSA keys, so a client can't tell which scheme signs.
- **Ask.** Expose the scheme next to the key (`adapter.signatureScheme`), or the full public key.
- **Status (0.18.2).** Stands (read: no `signatureScheme`). 0.18.1 makes `PublicKey.recoverFrom` work for an ECDSA signature, which lets a dApp check a signature against the commitment after the fact, not learn the scheme before.

### A8. Request methods exist before the wallet is connected, and log when called

- **Kind:** Improvement. **Evidence:** Read (`requestAssets` and the others are defined once an adapter is selected, throw `WalletNotConnectedError` and call `onError || console.error`).
- **Workaround.** `hooks/use-app-state.ts` guards each call with `connected`.
- **Ask.** Leave them `undefined` until connected, as the types already allow.
- **Status (0.18.2).** Stands (not re-read).

## `@miden-sdk/para`

### P1. `createParaMidenClient` can't set the prover, the worker mode or the store

- **Kind:** Gap. **Evidence:** Read (it calls `MidenClient.create` with `rpcUrl`, `noteTransportUrl`, `seed`, `keystore` and `autoSync: true` only; the note transport defaults to testnet's URL).
- **What happens.** The client it returns proves locally, runs in a worker (so signing hits S3's 30 s limit) and syncs on its own.
- **Workaround.** `apps/web/lib/para-client.ts` (102 lines) rebuilds it from the package's lower-level exports (`resolveEvmWallets`, `getUncompressedPublicKeyFromWallet`, `signCb`, `evmPkToCommitment`) to pass `proverUrl`, `useWorker: false` and no `storeName`, and re-derives the same account.
- **Ask.** Pass through the remaining `MidenClient.create` options (`proverUrl`, `useWorker`, `storeName`, `autoSync`).
- **Status (0.18.2).** Partly addressed in 0.18.1 (read): it now passes `callbackTimeoutMs` and derives the note transport from the endpoint's network, and its keystore rejects `insertKey` instead of dropping the key. Still no `proverUrl`, `useWorker` or `storeName`, and `autoSync: true` is fixed. `lib/para-client.ts` is 96 lines; it no longer needs `useWorker` (S3), so `proverUrl`, `storeName` and `autoSync` are what keep it.
- **Status (0.19.0).** Stands (read, also on `main` and `next`). Filed as `web-sdk#715` on 2026-12-03.

### P2. A cancelled signature is a plain `Error("User cancelled signing")`

- **Kind:** Improvement. **Evidence:** Read.
- **Workaround.** `hooks/use-para-transaction.tsx` matches the message text, after recovering the error at all (S4).
- **Ask.** A typed error or a `code`.
- **Status (0.18.2).** Stands (read).

### P3. Slow approvals expire the transaction with no warning

- **Kind:** Improvement. **Evidence:** Comment (commit d57dc3e, 2026-10-13).
- **What happens.** The transaction is executed, then signed. A transfer of an asset with a transfer policy (USDCx) expires 20 blocks after its reference block, about a minute. A user who takes longer in Para's modal gets "transaction expired" from the node.
- **Workaround.** A dedicated toast telling the user to approve right away.
- **Ask.** Show the deadline in the signing modal, or check it before submitting and return a typed error.
- **Status (0.18.2).** Stands (not re-read); the toast is still in `use-para-transaction.tsx`.

## `@miden-sdk/para-react`

### PR1. `paraVitePlugin` stubs 12 of the 20 optional packages

- **Kind:** Bug. **Evidence:** Read (`dist/paraVitePlugin.mjs` lists the two wallet-connector packages and ten `@getpara/aa-*`).
- **What happens.** With Para 3.27, the build also fails to resolve `@farcaster/miniapp-sdk`, `@farcaster/miniapp-wagmi-connector`, `@base-org/account`, `@metamask/connect-evm`, `@safe-global/safe-apps-provider`, `@safe-global/safe-apps-sdk` and `accounts`. `@opentelemetry/context-zone` resolves but must be stubbed too: it loads zone.js, which replaces the global `Promise` and makes the SDK store's Dexie transactions fail with `PrematureCommitError`.
- **Workaround.** The plugin isn't registered; `apps/web/vite.config.ts` carries its own stub plugin with all 20 names, plus the `nodePolyfills` entry the plugin would add.
- **Ask.** Add the eight missing names, `@opentelemetry/context-zone` above all.
- **Status (0.18.2).** Stands (read, on Para 3.30.0): the plugin's list is the same twelve, ours the same twenty.
- **Status (0.19.0).** Narrowed to `@opentelemetry/context-zone` (run 2026-12-03, Para 3.30.0, Vite 8.4.1). In a scratch app (npm) that registers `paraVitePlugin()` as shipped, `vite build` passes, and the seven other names are not needed: Para and wagmi import them dynamically inside try/catch, and Rolldown leaves the unresolved imports alone. The playground also builds, and its dev server starts with no resolve error, without them. `context-zone` is the real bug: with the plugin as shipped, `Promise` is `ZoneAwarePromise` in dev and in the build, and `importStore` fails with `PrematureCommitError`. Adding the name to the plugin's `STUB_PACKAGES` fixes both. Upstream `main` still has the twelve. PR opened as `web-sdk#714` on 2026-12-03. Our own list dropped the seven the same day (`311cae93`, pushed to `main` and deployed): 13 names left, the plugin's twelve and `context-zone`.

### PR2. The package imports Para's stylesheet

- **Kind:** Bug. **Evidence:** Read (`import "@getpara/react-sdk-lite/styles.css"` in `dist/index.mjs`).
- **What happens.** Every chunk that imports the package gets a copy of Para's stylesheet, loaded after the app's. It ships a Tailwind preflight, which then overrides the app's base rules (border colors, for one).
- **Workaround.** Only `para-provider.tsx` imports the package; the rest of the app reads Para state through its own context (`para-wallet-context.ts`). `main.tsx` imports the stylesheet first so the app's rules win.
- **Ask.** Don't import CSS from the JS entry; document the import for the app to place.
- **Status (0.18.2).** Stands (read).

### PR3. `ParaSignerProvider` passes a new `paraClientConfig` on every render

Fixed in 0.18.1 (`web-sdk#523`, `#524`): `paraClientConfig` is memoized on `apiKey` and `environment`. Each re-render used to create a `ParaWeb` instance and reload Para's preload iframe; we never needed a workaround.

### PR4. Above `MidenProvider`, the provider takes over the client

- **Kind:** Improvement. **Evidence:** Read (`storeName: \`para_${wallet.id}\``) and Comment (`para-provider.tsx`).
- **What happens.** Mounted as an ancestor, as documented, `ParaSignerProvider` becomes `MidenProvider`'s keystore: the client isn't created until Para connects, and it moves to a per-wallet store. An app with local accounts and an optional Para wallet can't use that.
- **Workaround.** `ParaProvider` is mounted inside `MidenProvider` and only drives the connection (registered through `<SignerSlot />`); the Para client is created by hand (P1).
- **Ask.** A "connection only" mode that registers the signer without replacing the keystore.
- **Status (0.18.2).** Stands (read: `storeName: \`para_${wallet.id}\``). 0.18.1 also gives a signer account built without a seed a fixed default seed, and makes `useParaMiden` drop its client on logout; neither changes the takeover.

## `@openzeppelin/miden-multisig-client`

### M1. `PublicKeyFormat.parse` guesses Falcon for a 32-byte input

Fixed in the multisig client before our audit (`guardian#542`, merged 2026-10-21; 0.19.1 and 0.20.0 return `scheme: null` for a 32-byte key). Our line in `hooks/use-miden-wallet.ts` (`pk.length === 32 ? "ecdsa" : scheme`) stays, as the app naming the scheme the package can't know: a guess right only for Bread Wallet (A7).

### M2. `@miden-sdk/miden-sdk` is a regular dependency pinned to one exact version

- **Kind:** Bug. **Evidence:** Read (`"@miden-sdk/miden-sdk": "0.17.8"` in the `dependencies` of 0.19.1; it was `0.17.3` at the audit).
- **What happens.** An app on another SDK version installs two copies, hence two WASM instances, and objects from one fail in the other (`WASM_CLASS_MISMATCH`).
- **Workaround.** `overrides` in `pnpm-workspace.yaml` force the app's version for the whole workspace, ahead of what the package was built against (by how much: see the status).
- **Ask.** Make it a `peerDependency` with a range (`^0.17.3`).
- **Status (0.18.2).** Stands (read). The range to ask for is now one that admits 0.18. 0.20.0 (2026-11-30) keeps the pin at 0.17.8, and its release notes say so ("Miden pins are unchanged"). 0.21.0, installed since 2026-12-13, pins `0.19.0` exactly (read 2026-12-15): the override forces our version over it (0.19.2 since 2026-12-17), two patches ahead. 0.22.0 (installed 2026-12-22) pins `0.19.2` exactly, the version we are on: the override changes nothing for it today, and stays for the next SDK bump that comes before theirs.

### M3. The client needs a `MidenClient` and gives no way to release it

- **Kind:** Improvement. **Evidence:** Read.
- **What happens.** `MultisigClient` takes a `MidenClient` (not reachable from the React hooks, R4) plus the RPC endpoint again as a string. It has no `dispose`, and `Multisig` instances hold state the app must keep alive.
- **Workaround.** `lib/multisig-client.ts`, `lib/multisig-cache.ts`: one client per workspace, network and signer; loaded multisigs cached; the previous client terminated by hand.
- **Ask.** Read the endpoint from the injected client, and add a `dispose()`.
- **Status (multisig client 0.22.0).** Stands (read): `MultisigClient` still takes `midenRpcEndpoint`, and neither class has a way to release anything.

### Pending executions in 0.22.0

Nothing to change on our side. The release records a proposal's transaction as pending when the app asks Guardian to execute it (`requestGuardianExecution`); we execute locally (`executeProposal`, unchanged). `load` and `syncState`, which we do call, now also roll back a pending transaction of the account that lost to another one: only when the chain holds Guardian's state and the local account differs from it.

### M4. `Multisig.getConsumableNotes()` returns payments only since SDK 0.17.9

- **Kind:** Improvement. **Evidence:** Read (`dist/multisig.js`: it calls `midenClient.notes.listAvailable`, which the SDK filters to P2ID and P2IDE since 0.17.9, see S13).
- **What happens.** With the injected client on 0.17.9 or later, a note running any other script that the multisig can consume is no longer returned, and the method's doc comment still says "the notes the Miden client's last sync screened as consumable". We don't call this method, so nothing changes for us.
- **Ask.** Document the filter, or offer the unfiltered list next to it.
- **Status (multisig client 0.22.0).** Stands (read: `multisig.js` still calls `notes.listAvailable`).

### M5. `MidenWalletSigner` expects raw-word signatures, which Bread Wallet no longer gives a dApp

- **Settled (2026-12-03), nothing we have to do on our side; a wallet signer is possible again (last point below).** Since Bread 1.17.12 (`wallet#2161`, released in 1.18.0), `signBytes(data, "word")` signs under a domain tag, so `MidenWalletSigner.signWord`'s signatures no longer recover against the raw word ("the ECDSA public key does not match the signer commitment"). Since Bread 1.18.1 (`wallet#2139`) Bread refuses before any prompt every request that would fit ("INVALID_PARAMS: This wallet signs only arbitrary signing inputs that carry their preimage…": a raw word, a blind commitment, a transaction summary, a Guardian lookup's layout). The multisig client 0.20.0's signer is byte-identical to 0.19.1's; Guardian's own `examples/web` fails the same way.
- **Upstream.** `guardian#611` (filed 2026-11-22) is open with no maintainer reply; our last comment asks for a note on `MidenWalletSigner` and in `examples/web` that it doesn't work with Bread 1.18.1+, or to close it. `wallet#2491` (2026-12-01) was answered: Bread has no dApp request for Guardian cosigning and the refusal is intentional; we closed it.
- **On our side.** Tutorial 5 and sandbox Guardian wallets sign with a key the playground generates and keeps in the keystore (`spec/guardian-tutorial-local-signer.md`, #906 and #907): an ECDSA one at first (`EcdsaSigner`), a Falcon one since #936 (`FalconSigner`). A wallet as the signer can come back only if Bread ships dedicated Guardian requests and the multisig client adopts them.
- **Both halves now exist (2026-12-22), and work together (next point).** The multisig client 0.22.0 (`guardian#649`) uses a wallet's `requestGuardianAuth` and `requestProposalApproval` when it is given them, instead of raw-word signing. Bread has had the matching requests since 1.19.6 (`wallet#2679`, closed by `wallet#2683`; Guardian's 0.22.0 release notes still call it unreleased), and `requestGuardianAuth` works since 1.19.7. Bread names the second one `requestMultisigProposalApproval` and answers in bytes: the client's README has the mapping ("Wallets that refuse raw words"). The wallet adapter 0.19.2 exposes neither, so an app reaches them on Bread's injected provider. Going back to a wallet signer is a product decision, not a fix: the playground's own key needs no wallet and no prompt.
- **Tried on 2026-12-22 (spike, [`bread-guardian-signer.md`](bread-guardian-signer.md)).** On Bread 1.19.7, multisig client 0.22.0 and the hosted Guardian 0.22.0, a guardian wallet signed by the connected Bread account deploys, signs, executes and restores (`recoverByKey`), on an ECDSA and on a Falcon Bread account, private and public. Every Guardian request prompts, reads included: 11 prompts for tutorial 5's flow, 5 with a Guardian session. Findings for upstream, drafted in that spec and not posted: a page can't learn the signer's scheme before a first signature; the account-request prompt shows its payload as raw JSON; the wallet adapter lacks both requests; a session started before `registerOnGuardian` fails the registration with a 403. Bread's own key rotation (its signature scheme switch) orphans the guardian wallet: the new key finds nothing on Guardian.

### Follow-up on our side

The package's doc comment says to create the injected client with `useWorker: false` until `0xMiden/web-sdk#441` is fixed (a worker-mode client applies transactions in a worker that never sees the account state the multisig SDK writes). `createMidenClient` in `lib/miden-client.ts` uses the default worker mode. `web-sdk#441` was closed on 2026-09-30, so the comment in 0.19.1 (and up to 0.22.0) is out of date rather than our client wrong; worth one line in `guardian#611` or its own issue. Checked end to end on 2026-12-02: the spike and tutorial 5 run on the default worker mode, and the guardian wallet's execution is applied.

## `@miden-sdk/vite-plugin`

The plugin is installed in `apps/web` but not registered: `apps/web/vite.config.ts` replicates what it does by hand. It stays a devDependency only because it ships the `vite-wasm-setup` skill. Of what blocked registering it, V2 is fixed (0.18.1), V3 was not a bug, and V1 is fixed (0.19.0): registering it is ours to try, with no override needed since `#908`. Untried; `apps/web/vite.config.ts` and `docs/claude/vite-build.md` say so.

### V1. The peer range stops at Vite 6

Fixed in 0.19.0 (`#674`, after our `web-sdk#671`): peers on Vite 5 to 8. The `peerDependencyRules` exception in `pnpm-workspace.yaml` went with the bump (`#908`). Whether CI tests the plugin on 7 and 8 wasn't checked.

### V2. `resolve.preserveSymlinks: true` is forced, and breaks pnpm

Fixed in 0.18.1 (`web-sdk#601`): `preserveSymlinks` is an option, off by default. With pnpm's symlinked `node_modules` it made a dependency's own dependencies unresolvable and counted one package reached through two links as two modules.

### V3. `@miden-sdk/react` is externalized through an esbuild plugin

- **Withdrawn on 2026-12-01: not a bug.** The plugin's fix for R10 pushes `externalizeMidenReact` into `optimizeDeps.esbuildOptions.plugins`, and Vite 8's types mark `esbuildOptions` deprecated. I inferred Rolldown would skip it. It doesn't: Vite 8 converts esbuild plugins set there to Rolldown ones (`applyDepOptimizationOptionCompat`, `convertEsbuildPluginToRolldownPlugin` in `vite/dist/node/chunks/node.js`).
- **The 2026-12-01 run.** A scratch app outside the repo (React 19, the wallet adapter, `@miden-sdk/react` and the plugin 0.18.2 with its defaults), on Vite 8.4.0 and 7.3.8, with a probe inside `MidenFiSignerProvider` calling the app's `useSigner()`. `npm install` failed with `ERESOLVE` on both (V1). With the peer check skipped, `vite build` passes without a warning and the probe sees a shared context in dev and on the built app; on Vite 8 the pre-bundled adapter keeps `import { SignerContext } from "@miden-sdk/react"`, so the externalization ran. A control without any externalization also shared the context on Vite 8 (Rolldown puts `@miden-sdk/react` in a chunk both pre-bundles import), so R10 doesn't show in a small app; the playground's graph is larger (`@miden-sdk/para-react`, lazy routes, pnpm's layout), so that is no reason to drop ours untried. Not covered: creating a client under Vite 8, pnpm, the `/lazy` entries, `@miden-sdk/para-react`.
- **What is left.** The plugin relies on a deprecated option, which Vite 8 honours silently because the plugin sets it in `configResolved`, after the point where Vite warns (V4). Its filter, `/^@miden-sdk\/react$/`, misses `@miden-sdk/react/lazy` and `/mt` (untested; S11's subject more than the plugin's). Ours, a Rolldown plugin under `optimizeDeps.rolldownOptions.plugins`, matches `/^@miden-sdk\/react(\/lazy)?$/`.

### V4. Other settings that are deprecated on Vite 8

- **Kind:** Improvement. **Evidence:** Read.
- `worker.rollupOptions` (`{ output: { format: "es" } }`) and `optimizeDeps.esbuildOptions.target` are both set by the plugin; Vite 8 names them `rolldownOptions`. `worker.format: "es"` and `build.target: "esnext"`, which it also sets, are enough for us.
- **Status (0.18.2).** Stands (read), and now includes `optimizeDeps.esbuildOptions.plugins` (see V3). None of them breaks on Vite 8.4.0: a build with the plugin passes without a warning. They are what a future Vite major would remove.
- **Status (0.19.0).** Stands (read): the plugin still sets `esbuildOptions` and `rollupOptions`.

### V5. Only `@miden-sdk/miden-sdk` and `@miden-sdk/react` are deduped

- **Kind:** Improvement. **Evidence:** Read (`dedupe: [...wasmPackages, "react", "react-dom", "react/jsx-runtime", "@miden-sdk/react"]`).
- **What happens.** A package that depends on a different SDK version still gets its own copy unless the app also overrides the version: `@openzeppelin/miden-multisig-client` pins one exact version (M2). `dedupe` hides that at bundle time while the package manager installs two versions.
- **Ask.** Warn at build start when more than one version of a `wasmPackages` entry is installed. That turns a `WASM_CLASS_MISMATCH` at runtime into a message at build time.
- **Status (0.18.2).** Stands (read); M2 has the version the multisig client pins now.

### V6. A dev proxy to testnet is on by default

- **Kind:** Improvement. **Evidence:** Read (`rpcProxyTarget = "https://rpc.testnet.miden.io"`, added to `server.proxy` under `/rpc.Api` unless set to `false`).
- **What happens.** Every app gets a dev-server route to testnet, whatever network it targets, and nothing equivalent exists in a production build. An app that comes to rely on the proxy works in dev and fails once deployed. We don't use it: the client calls the node's URL directly.
- **Ask.** Make the proxy opt-in.
- **Status (0.18.2).** Stands (read), on 0.19.0 too.

### V7. The plugin has its own version line

Fixed in 0.18.0: the plugin is released with the SDK, on its version. `docs/claude/upgrading-miden.md` and `docs/claude/vite-build.md` say it moves with the others, and `sdk-version.test.ts` checks it.

### V8. The setup skill ships only inside the plugin

- **Kind:** Improvement. **Evidence:** Read (`skills/vite-wasm-setup` in the package's `files`).
- **What happens.** The `vite-wasm-setup` guide is useful to an app that can't register the plugin, and is the only reason we install a package we don't run, with a peer-dependency exception to do it.
- **Ask.** Ship the skill with `@miden-sdk/miden-sdk` as well, like the other skills.
- **Status (0.18.2).** Stands (read).

### What registering it would not replace

For whoever picks this up once V1 and V3 are fixed: the plugin doesn't cover the Para stubs and Node polyfills (PR1), the `@getpara/*` dedupe entries, or our build-only plugins (`shellIsSdkFree`, `preloadLazyLayouts`, `precompressWasm`). Those stay.

## Related, outside these packages

- **Para's own SDK** (`@getpara/*`, 3.30.0 today): the blank login modal when the email is submitted within ~3 s of load (our #743) was fixed in Para 3.26; the fetch instrumentation that broke gRPC-web calls in 3.26 was fixed in 3.27. Nothing to file. `@opentelemetry/api` stays on 1.9.x because Para's OTel SDK peers below 1.10.
- **The assembler** (`miden-assembly`, through api-compile): it stops at the first failing phase, so a build reports one error where rustc reported all of them, and it prints `one or more warnings were emitted` without the warnings unless they are made errors. Both are in `spec/remove-rust.md`; neither is filed.
- **The CLI and midenup**: no released tool assembles a `miden-project.toml` project against the protocol and standards libraries, which is what `spec/account-files.md` works around by exporting the package. midenup 1.2.1 can't read the current channel manifest (1.3.0 can).
- **Workarounds already removed** because upstream fixed them in 0.17.x (commit fc8e49f): the wallet adapter's missing `@miden-sdk/miden-sdk` peer dependency, the store reset on every minor bump, and the worker's stale in-memory account state (`web-sdk#222`).
