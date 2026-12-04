# Simulate: hide target accounts that can't run the script

Status: **done** (2026-11-13). A follow-up to item 11 of `spec/editor-console-improvements.md` (the Simulate tab, #831–#836). The api-compile half shipped as walnuthq/miden-source-code-verification#140. `docs/claude/simulation.md` has the rules as built.

For a note or transaction script, the Simulate tab's target dropdown used to list every sandbox account, and one without the procedures the script calls failed with a VM error. Decision (2026-11-13): **hide** those accounts rather than flag them.

## How it works, and why

- api-compile walks the compiled package's MAST and lists the account procedures (MAST roots) the script `call`s. The API stores them in the package's `metadata` as `accountProcedures` (a `jsonb` column: no migration; stored packages get it at their next compile, no backfill).
- The web app checks each account's code with `AccountCode.hasProcedure` and keeps the accounts that have every root. Checks are cached by code commitment; an account whose code can't be loaded is kept (unknown, not incompatible). Only the target dropdown is filtered: note storage account fields and the Asset dropdown still list every account.
- **Only a `string[]` filters.** `[]` means no account procedure is called; `null` means api-compile couldn't tell (a reachable dynamic call); absent covers built-ins, drafts, account components and older packages. `null` and absent behave as before.
- Rejected: filtering on the script's `account-component` dependencies (a dependency isn't a call: P2ID depends on the basic wallet but calls it only when the note carries assets; it also misses accounts whose components the workspace doesn't know), and parsing MASM text (embedded packages carry only `masp`, and the text isn't what runs).

## Findings

- A fresh compile of the examples changed only Rust's mangled symbol names in `masm` and `masp`, with the same commitments, so `compiled.json` only gained `metadata.accountProcedures`.
- "Other Counter" (the tutorials' counter) was deployed from the same `counter-account` package as the example: same roots, so it's listed.
- The P2ID template calls the Rust basic wallet's `receive-asset` (`lib/tutorials/basic-wallet.ts`), not the standard wallet's `receive_asset`. Deployed accounts carry the standard wallet, so no account in the Counter Contract sandbox can be its target, even though a P2ID note without assets never makes that call. The P2ID e2e steps check its typed storage field and the empty state instead; the run against a target was dropped by decision (tutorial 8 still consumes a P2ID for real). `procedureName` looks in the embedded Rust basic wallet too, so the hint says `receive-asset`. (The simulated account of `spec/simulate-throwaway-target.md` later gave P2ID a target.)
- The plain wallet in the e2e is the faucet's funding account, imported last: it's busy, and a page load after importing it waits minutes for the sync. A sandbox can't create a wallet, and deploying needs a component.

## Left out

Built-in note scripts have no `metadata`, so no filter. Packages compiled before the change aren't filtered until recompiled. The account page's Invoke flow.
