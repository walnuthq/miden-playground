# Simulate: read-only scripts

Status: **deployed** (PR #847, merged and deployed 2026-11-16, 972bb4b). The item "A Simulate tab on read-only scripts, which have no console" of `spec/editor-console-improvements.md`. Playground only.

What shipped: the console, opening on Simulate, on read-only scripts that hold a package (`canSimulate`: an `account-component`, `note` or `transaction-script` with a non-empty `masp`). That covers the packages the web app embeds (`count-reader`, `counter-account`, the Rust `basic-wallet`: tutorials 6, 8, 10), the counter example's packages started read-only (tutorial 9), and, in principle, verified packages imported from a deployed account (see the hand checks). The simulation code needed nothing new: it only reads `masp`, `procedureExports`, `dependencies` and `metadata`.

## Decisions

- **The console, not a fourth page tab**: a failed run writes to the log and switches to Output, the result dialog's "see the log" depends on it, and a second home for the Simulate panel would fork its layout rules.
- No Compile button and no compile shortcuts; the console's own (Cmd/Ctrl+J, +L) work. The split's sizes are shared with editable scripts.
- Storage starts as for any script (schema, else a workspace component, else slots by hand). "Apply to storage" writes only to the tab's in-memory slots. Nothing else becomes editable.
- The unresolved-dependency sentences don't ask a read-only script to recompile: they say the dependency's package isn't in the workspace.

## Data gaps found

- The embedded `count-reader` had no `dependencies`, so `copy_count` was refused. It now declares `counter-account` with the embedded counter's commitment (imported, not copied), checked against the package's manifest by a unit test (`pnpm templates:check` doesn't cover it).
- A verified import has no `metadata` and no `callsForeign` (`packageToScript` reads the manifest only). It works without: slots by hand, raw-felt note storage, a `null` flag isn't blocked. Its dependencies carry the dependency's name as id, so they resolve by commitment only, else show as "missing". Left: the API would have to return schemas for verified packages.

## Hand checks (2026-11-16)

1–2 passed (tutorial 10's `copy_count` against a staged counter; tutorial 9's read-only `increment-note`). 3 failed: the embedded `basic-wallet`'s procedures take note-idx arguments, and the sandbox faucet crashes the mock client (pre-existing). 4 not applicable: verified imports never reach the script page.

## Left out: the MASM built-ins

Each needs its own answer:

- `basic-wallet` is already a component of every simulated account: adding it again fails the build on duplicate procedures. Its procedures would need a special case on a bare simulated account.
- `fungible-faucet` needs a faucet account, which the simulated account isn't.
- Authentication components aren't called directly.
- The built-in notes (P2ID, the fee notes) would run through `clientCreateNoteFromScript`, which already assembles from MASM, but their storage is raw felts that can't name the simulated account, and they have no `accountProcedures`, so no target filter. The built-in P2ID is worth a follow-up: a hand-written note storage schema would type it, after checking the order its MASM reads the account id in.

Also left: storage and note storage schemas for verified imports (an API change), and making a read-only script editable from its page.
