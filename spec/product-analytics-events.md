# Analytics events beyond tutorials

Status: shipped as PR #866 (merge `c6654064`), merged and deployed
2026-11-23. Planned 2026-11-19. It added seven events (`new_sandbox`,
`launch_example`, `create_script`, `import_scripts`, `compile_script`,
`simulate`, `deploy_account`) and four fields (`example_id`, `script_type`,
`outcome`, `target`) to the pipeline of `spec/analytics-trial.md`, with no
dependency, route or dashboard. `pnpm analytics:report` prints a second table
for them. `apps/web/lib/analytics-events.ts` is the allowlist and the column
map; this file keeps the rules and the reasons.

## Why

Before it the app recorded page views, tutorial progress and project saves
only, so nobody could say whether the script page and the Simulate tab (most
of the work since 2026-11-03) were used, or how often a compile or a deploy
failed for real users.

## Rules for any event

- `/ingest` is public: only the allowlisted names and fields get into
  Analytics Engine, and fields with a fixed set of values (`script_type`,
  `outcome`, `target`) are checked against that set, not as free text.
- Analytics Engine's columns are positional: append a field at the next free
  column, never reorder or reuse one (rows already written would change
  meaning). `lib/analytics-events.test.ts` pins the positions. Rows written
  before a field existed read it as empty.
- No event carries a script's name or source, an account id, an address or an
  error message, nor any per-user or per-session identifier. It counts events,
  not people, so funnels are out of reach.
- Never `await` a `trackEvent`, and never let it change a function's return
  value or error path. It only sends in the built app, so there's no e2e (the
  specs also run with `navigator.webdriver` set).
- `tutorial_id` goes on the product events, `""` outside a tutorial, to tell
  tutorial-driven use from free use; `new_sandbox` and `launch_example` carry
  none, since both leave the tutorial.

## What the events count

- `outcome`: `ok` is success; `error` a result the user can act on (a compile
  with diagnostics, a simulation that ran and failed, an imported package with
  `status: "error"`); `failed` the request or the client breaking.
- `script_type` accepts every key of `scriptTypes`, not only the three
  user-facing ones: a script of another type can be compiled, and `/ingest`
  would otherwise refuse its event.
- `compile_script` is tracked in `use-compile-script.ts`, so it counts what
  the user asked for; nothing is sent when the script changed during the
  compile.
- `launch_example`: a cancelled workspace switch sends nothing. The example's
  account deploy is counted as a `deploy_account` (decision: simplest, rather
  than telling them apart with `example_id`).
- `simulate` counts runs the user asked for from the Simulate tab only, not
  the previews that reuse its queue (the Create Note and Invoke previews). A
  run on a sandbox account is never `failed`: `runOnSandboxAccount` turns a
  throw into a result.

Since: project links (`spec/project-links.md`) added `open_project_link`,
`share_project`, and `script_count`/`account_count` as `double3…4`. The
`blob11` `count` the plan reserved was never used. Account upgrades
(`spec/account-upgrades.md`) added `upgrade_account`, with `network_id` and
`outcome`: `ok` once the upgrade is submitted, `error` when its preview fails,
`failed` when the submit does. No account id, script name or error text. Changing an account's signing key (`spec/post-quantum-wallet-tutorial.md`,
PR C) added `change_signing_key`, with the same two fields and the same
outcomes. Not which scheme was picked. Swap orders (`spec/dex-tutorial.md`,
PR B) added `place_swap_order`, `fill_swap_order` and `cancel_swap_order`,
with `network_id` and `outcome`: `ok` once submitted, `error` when the
preview fails, `failed` when the submit does. No order id, amount, asset or
account. A match (PR C) is to count as a `fill_swap_order`.

## Out of scope, still open

- **Transactions and Invoke.** A transaction is submitted through at least
  three paths (`components/transactions/transaction-preview-form.tsx`,
  `hooks/use-para-transaction.tsx`, the wallet adapter's `requestTransaction`
  in `hooks/use-notes.ts`), and none of them knows the transaction's type at
  the point it succeeds. A `submit_transaction` event with a
  `transaction_type` needs that mapped first, then a new blob column.
- Verification, exports, note creation, wallet connection.
- Durations, error texts, identifiers, funnels (by the rules above).
- A dashboard or the scheduled export for management (`spec/analytics-trial.md`).
- A `docs/claude/analytics.md`: not written; the rules above are summarized in
  `CLAUDE.md` instead.
