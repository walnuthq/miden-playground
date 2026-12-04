# Simulate: a throwaway target for note and transaction scripts

Status: **deployed** (PR #845, 2026-11-16, 74fc08f). Follow-up #846 (55cb4b4) made the simulated asset a token without decimals (100 base units showed as 0.0001 SIM), explains the kernel's error when a note doesn't take its asset (the asset-conservation check), and turned the hand checks into e2e steps. A follow-up to `spec/simulate-foreign-calls.md` (#844), and the item "a target built on the fly from an account package" of `spec/editor-console-improvements.md`. Playground only. `docs/claude/simulation.md` has the rules as built.

Before this, a note or transaction script could only run against a deployed sandbox account: nothing could be tried right after compiling, the P2ID template had no target at all (no deployed account carries the Rust basic wallet's `receive-asset`), and a wallet-held account can't be a target. The script's `account-component` dependencies are the packages its target must hold, and #844 already resolved them, so the same pieces build a target.

## Spike result (2026-11-16, SDK 0.17.10, `simulateNote` on the mock client)

| Case                                                              | Result                                                                 |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Increment note, target = uncommitted simulated counter at count 5 | Works: `count_map` entry 1 becomes 6 (74 ms)                           |
| Increment note, target committed first                            | Works, same result (29 ms)                                             |
| Increment note on an account without the counter                  | Fails cleanly: "procedure with root digest 0xd5fc… could not be found" |
| P2ID, no asset, note field = the target                           | Works                                                                  |
| P2ID, no asset, note field = another account                      | Fails cleanly, on the note's assertion                                 |
| P2ID, no asset, target without the Rust basic wallet              | Works: `receive_asset` isn't called without an asset                   |
| P2ID, 100 of the mock chain's own fee faucet                      | Works: the vault gains 100                                             |
| P2ID, 100 of a faucet made with `newFaucet`, **not committed**    | Works: the vault gains 100                                             |
| P2ID, 100 of a faucet the mock chain doesn't know                 | Crashes the mock client; `withSimulationClient` resets it              |

What it settled:

- **The target needs no commit**: an account at nonce 0 the chain never saw consumes an unauthenticated note. The target is `createSimulatedAccount` alone, with no block.
- **The standard and Rust basic wallets coexist** in one account.
- **A note's asset makes the client load its faucet as a foreign account**: `fetch_public_account_inputs` (miden-client 0.17.5 `src/transaction/mod.rs`) looks in the client's store first, then asks the RPC, which panics on an id the mock chain doesn't hold. So an uncommitted faucet created in the mock client is enough, and a sandbox faucet can never be used there.
- `client.newFaucet(...)` takes about 240 ms, once per mock client. Its auth scheme is a wasm numeric enum the package doesn't export (S5 in `spec/upstream-sdk-issues.md`).

## Decisions

- **A "Simulated account" in the target dropdown**, above the sandbox's accounts, which stay (real state, assets and auth). Always offered, even when the script's `accountProcedures` name a root it lacks (P2ID runs without `receive-asset` when it carries no asset): a hint names the missing procedures. Preselected when no sandbox account qualifies.
- **What it is**: the standard basic wallet, No Auth, and one component per resolved `account-component` dependency; a bare No Auth wallet without any.
- **Runs on the mock client**; sandbox-account runs stay on the app's client, which never creates the mock client for them.
- **Its storage** is edited per dependency, with #844's block and state, and "Apply to storage".
- **Assets**: with the simulated account, a "Simulated asset" from a mock faucet and none of the sandbox's faucets (any would crash the mock client).
- **Stand-ins** (`simulated:target`, `simulated:asset`) resolved at run time: the account's id changes with every storage edit, the faucet's with every client.

## Left out

- Naming the simulated account in raw-felt note storage (its id isn't known before the run): see `spec/simulation-follow-ups.md`.
- Non-fungible assets; authentication other than No Auth on the simulated account.
- The same simulated account for the account page.
- Since done: assets in the vault before a run (`spec/simulate-assets.md`), and a note or transaction script making a foreign call (a dependency's "Foreign account" switch, `spec/simulation-follow-ups.md`).
