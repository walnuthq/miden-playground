# Account page: preview a procedure's transaction before submitting it

Status: **deployed** (PR #849, 2026-11-17, d643b01). Production e2e and a 320 px hand read done 2026-11-20. Playground only.

Before this, Invoke on a state-changing procedure executed and submitted in one go: the only transaction path in the app without the Create Transaction dialog's preview. Now the Invoke Procedure dialog has two steps: arguments (skipped when there are none; its button reads **Preview**), then the preview (`TransactionEffects`) with Back, Cancel and Submit. Submit toasts "Transaction submitted." with its MidenScan action, as Invoke did. A read-only procedure is unchanged. No run was added: the old flow already executed before submitting.

## Decisions

- **One dialog, two steps**, not a hand-off to the Create Transaction dialog: the title keeps the procedure's name, Back keeps the arguments, the toast stays the Invoke one. The preview form is shared between both dialogs (a `formId` and an `onSubmitted` prop).
- **A procedure without arguments opens straight on the preview**, executing as it opens; on failure the dialog shows the error with a Retry button.
- **No "skip the preview" setting.** The row's button keeps the label "Invoke" for every procedure: tutorials, tooltips and specs name it.
- **The preview shows the first execution; Submit executes again** (`submitNewTransaction` → the SDK's `execute`), as the Create Transaction dialog does. The account may change in between: accepted, no staleness check.
- A preview's execution dispatches nothing (`SUBMITTING_TRANSACTION` would disable every Invoke button on the page).
- Who can invoke is unchanged: a state-changing Invoke only on a No Auth account, so no wallet signs.
- A failed state-changing call now shows its cleaned message instead of "ERROR" in the row.

## Tutorials it reached

A state-changing Invoke is a step of tutorials 6, 7 (`increment_count`, no arguments), 10 (`copy_count`, one argument: **Preview** then **Submit**) and 12 (`increment_count`; its spec asserts the toast's text). Each step's copy now says Invoke opens a preview, what it shows, and to click Submit; steps complete from app state, never on the dialog or the preview, since the user can cancel there. Tutorials 9 and 11 and the steps after those four only invoke the read-only `get_count`: unaffected.

## Left out

- The value a state-changing procedure returns, in the preview (a transaction doesn't report it; the Simulate tab runs the procedure again as a program for that).
- A staleness check between preview and submit.
- State-changing Invoke on accounts with authentication (wallet-signed or multisig).
- Any change to the Create Transaction dialog's behaviour or wording.
