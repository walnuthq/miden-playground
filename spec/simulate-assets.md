# Simulate: assets as part of the simulated state

Status: **deployed** (PR #850, merged and deployed 2026-11-17, 128a082). A follow-up to `spec/simulate-foreign-calls.md` (#844) and `spec/simulate-throwaway-target.md` (#845, #846), which left "assets already in the simulated account's vault before a run" out of scope. Playground only. `docs/claude/simulation.md` has the rules as built.

What shipped: a vault editor next to the storage on both accounts the Simulate tab builds (the throwaway account of an account component, and the simulated account of a note or transaction script); every run starts from the vault shown; "Apply to storage" became "Apply to state" and also sets the vault rows; a list of simulated assets per script, each named by a symbol and issued by its own mock faucet, usable wherever a simulation takes an asset or a faucet; a note carries a list of assets.

## How a vault is seeded, and why

- `AccountBuilder` (SDK 0.17.10) can't build an account with assets: a vault is filled by consuming a note. The note's asset needn't be minted: a faucet from `client.newFaucet`, never committed, is enough.
- The seed is one transaction consuming one unauthenticated P2ID that carries the assets. It can't ride along in the run's own transaction, because programs (read-only procedures, return values) run through `executeProgram`, which takes no input notes.
- **The seed is applied to the store only** (`applyTransaction` at `getSyncHeight()`), never proven nor submitted. `proveBlock` panics on it (`unauthenticated note … was not created in the same block and no inclusion proof to authenticate it was provided`, miden-client 0.17.5 `test_utils/mock.rs:287`), and a seed submitted without a block poisons the next block (a foreign staging's). Store-only, the account is at nonce 1 with the assets for every later transaction and program, and later blocks don't see it. About 80 ms the first time, 20 ms after. Minting the note from the faucet in the same block also works (171 ms, one block per seed) but isn't needed.
- An account's id depends on its storage, not its vault: the seed doesn't change it.

## Decisions

- An empty vault (the default) runs as before, without a seed transaction. A seeded account starts at nonce 1; the result dialog shows changes against the seeded state, so the seed never shows as a change.
- No decimals: amounts are base units, as typed (#846).
- The form holds stand-ins (`simulated:asset:<symbol>`), resolved at run time: a faucet's id is known only once its client made it.
- Sandbox targets are untouched: their assets are real, and sandbox faucets stay hidden on the simulated account (they crash the mock client, #845).

## Spike findings worth keeping

- Spending on a seeded account works (1 000 seeded, 400 moved to a note, 600 left, 12 ms). Several faucets in one seeding note work.
- A transaction script can't call `active_account::get_asset` itself (`push_procedure_index`: the caller must be an account procedure); a component's procedure reads the balance.
- Spending more than the vault holds fails with code 644413868907058392, `ERR_VAULT_FUNGIBLE_ASSET_AMOUNT_LESS_THAN_AMOUNT_TO_WITHDRAW`, now explained by `targetErrorHint`, which procedure runs use too.
- Bug found on the way: the `Asset` argument encoding added 1 to the faucet's suffix; the asset id adds `0x11` (composition fungible, version 1; the SDK's `FungibleAsset.vaultKey()` agrees). Fixed in `encodeProcedureArguments`, shared with the account page's Invoke dialog.

## Left out

- **A vault on staged foreign accounts**: a staged account must be committed, and a store-only seed can't be; only the mint-in-a-block path would do. No example reads another account's balance. Tracked in `spec/simulation-follow-ups.md`.
- Non-fungible assets; decimals on simulated assets.
- A sandbox faucet's asset on a simulated account (the mock chain can't hold an account from the network); seeding a sandbox account (its assets are real).
- Assets in the account page's Invoke dialog beyond what it had.
