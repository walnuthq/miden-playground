# Generic Invoke dialog, and foreign calls in simulations

Status: **deployed**. PR A (#841, efb61a4, 2026-11-16): the account page's Invoke dialog on the reusable `components/procedures` form and encoding, no foreign account declared, tutorial 10's copy updated. api-compile (miden-source-code-verification #142, container v113, 2026-11-16): `callsForeign` per export. PR B (#842, 477e4ad, 2026-11-16): the API stores `callsForeign` on each export, and the Simulate tab refused a procedure that makes a foreign call (lifted since by `spec/simulate-foreign-calls.md`, #844). A follow-up to item 11 of `spec/editor-console-improvements.md`.

The old dialog hardcoded three procedures to name their parameters, had its own fields and encoding, and passed the account picked for any `AccountId` argument as a public foreign account: right for `copy_count`, wrong for `deposit`, whose depositor isn't a foreign account.

## What the research found (2026-11-16)

- **A public foreign account needs no declaration on SDK 0.17.10.** The executor asks the data store for a foreign account when the code reaches it; on a miss it fetches it from the node at the reference block (`get_foreign_account_inputs` → `fetch_and_cache_foreign_account`, miden-client 0.17.5 `src/store/data_store/mod.rs`). Storage map keys are fetched per key the same way. Verified: tutorial 10 passed on testnet with no foreign account declared, and a read-only `get_remote_count` through `executeProgram` returned the testnet counter's count (34).
- **A private foreign account, or one not yet committed, fails** as a foreign account (a private one needs `ForeignAccount.private` with local state). As a plain argument, `set_owner(owner: AccountId)` ran with a private wallet and with a public one not yet on chain.
- **The mock client can't make a foreign call** to an account it doesn't hold: its RPC unwraps `committed_account(account_id)` (`test_utils/mock.rs`), so it panics inside the WASM. The panic never settles the run, and every later simulation queued behind it until a reload. PR B therefore resets the mock client on a worker crash or a 60 s timeout.
- **api-compile can tell that an export makes a foreign call, not which one**: `tx::execute_foreign_procedure` is recognised by the MAST walk, but the foreign procedure's root passes through locals (`codegen/masm/src/lower/fpi.rs`).
- The `web-client-usage` skill, frontend-pitfalls FP13 and `withForeignAccounts`'s doc comments say an undeclared foreign account isn't loaded. Filed as S14 in `spec/upstream-sdk-issues.md`: document what declaring is still for, and whether the lazy fetch is a contract, since the app relies on it.

## Decisions

- The account page declares no foreign account; an `AccountId` argument is a plain argument.
- The Invoke flow stays a dialog: seven tutorials name the Invoke button and its place.
- `callsForeign` is a map by export path next to `readOnly` (`true` / `false` / `null`), same source, storage and staleness: `pnpm examples:compile` after api-compile changes either. **Only `true` acts**; it's stored in `jsonb`, so no migration.
- The account page's dialog adds a sentence for a `callsForeign: true` procedure: it works when the other account is public and on chain.
- PR B also fixed the Add Dependency dialog, which offered a component whose name was already a dependency (the Count Reader's built-in `counter-account`), breaking the build.

## Left out

- A picker for private foreign accounts (`ForeignAccount.private`).
- Filtering the `AccountId` dropdown to accounts that have the dependency's procedures.
- Since done elsewhere: simulating a foreign call (`spec/simulate-foreign-calls.md`), a Simulate tab on read-only scripts (`spec/simulate-read-only-scripts.md`).
