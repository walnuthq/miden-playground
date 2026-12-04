# Simulate: foreign calls on the mock chain

Status: **deployed** (PR #844, 2026-11-16, 959ce8b), plus a follow-up (#848, ccef4d9) that disables sandbox accounts for the `AccountId` arguments of a known foreign call. A follow-up to `spec/generic-invoke-and-foreign-calls.md` (PR B, #842), which made the Simulate tab refuse an account component's procedure that makes a foreign procedure invocation (FPI). This lifted the refusal: the foreign account is staged on the mock chain from the script's dependency, with storage the user edits. Playground only. `docs/claude/simulation.md` has the rules as built.

## Spike result (2026-11-16, SDK 0.17.10)

- **It works.** A counter built with `count_map` = `1:7`, committed on the mock chain, then `copy_count` on a simulated Count Reader with the counter's id: the storage patch sets `count` to 7.
- **Committing takes five calls, about 100 ms the first time and 40 ms after**: an empty `executeTransaction` (No Auth bumps a new account's nonce), `proveTransaction` (dummy proof, 3–6 ms), `submitProvenTransaction`, `applyTransaction`, then `proveBlock()` and `syncState()`. The mock client's RPC only serves committed accounts.
- **No declaration needed**, as on a real network: the lazy fetch finds the account through the mock RPC. `executeProgram` works too.
- **Several foreign accounts coexist**: an edit of the foreign storage is a new account in a later block, and older ones stay usable.

## Decisions

- **Which accounts are staged**: one per `account-component` dependency whose package resolves, not only when `callsForeign` is `true`: a `null` procedure benefits too.
- **A staged account** is what a simulated account is (basic wallet, No Auth, the component) plus the commit. Its storage is edited under the script's own, with the same editor and rules.
- **The argument**: the staged account is offered in a "Simulated" group of the `AccountId` dropdown, never prefilled. Its id changes with every storage edit, so the form holds a stand-in (`simulated:<name>`) resolved at run time.
- **Staging happens at Invoke, never on a slot edit**: each staging adds an account and a block to the mock chain.
- **A sandbox account is still out of reach**: picking one crashes the mock client, which #842's reset catches. Since #848, for an export whose `callsForeign` is `true`, every `AccountId` argument lists the sandbox's accounts disabled with the reason (the manifest doesn't say which argument is the foreign account). `null` or missing changes nothing; the account page's Invoke dialog is unchanged.
- **Only one level**: a staged account's own dependencies aren't staged.

## Resolving a dependency

A dependency's `commitment` is the package the script was compiled against: the foreign procedure roots baked into the caller are that package's. It resolves, in order, to a workspace script with the same `id`, a `masp` and the same `commitment`; to one with the same `commitment` (the example's `counter-account` dependency carries the API's built-in id, not the workspace script's); or to an embedded package with that commitment (`lib/tutorials/counter-account.ts`, `basic-wallet.ts`, loaded by dynamic `import()` so the script page doesn't carry their large `masp`). A workspace script with the same `id` but another commitment was recompiled since: staging it would give other roots than the caller calls, so it doesn't resolve and the tab asks to recompile.

## Left out

Tracked in `spec/simulation-follow-ups.md`: foreign calls two levels deep, private foreign accounts, sandbox accounts as foreign accounts on the mock chain. Also left: prefilling the argument. Since done elsewhere: note and transaction scripts on the simulated account (a dependency's "Foreign account" switch) and a Simulate tab on read-only scripts (`spec/simulate-read-only-scripts.md`).
