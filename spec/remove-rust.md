# Remove Rust: back to plain MASM

Status: done in this repo, 2026-11-27. Shipped: the switch (plans 01 to 05, released as #884 on 2026-11-26, with the production Rust rows deleted), the Counter Contract example in MASM (#885), tutorials 6 to 12 in MASM (#886 to #892), the cleanup (plan 08, #893) and the `masm` column's drop (decision 7), in the release after the one that stopped reading it. Plans 01 to 07 are #879 to #892. Miden Bank, hidden at the switch (decision 9), came back in MASM on 2026-11-27 (#896, 83e2d107). Not shipped: tutorial 5 stays unavailable for an unrelated upstream break. The verifier's plans are done; `miden-verify` (step 8) is next, in its own repo.

The Miden Rust compiler (`cargo-miden`, `midenc`, the `miden` SDK crate) is being phased out, so the Playground and the source code verification system (`walnuthq/miden-source-code-verification`, "the verifier") stopped compiling, storing, showing and teaching Rust. Written as an analysis and spike on 2026-11-24, decisions taken with the user the same day; the implementation plans (`spec/remove-rust/`, eight plans written at `966084c`) were condensed into this file once shipped.

## What the move rested on

- **The package model survives.** Upstream builds MASM projects into `.masp` packages: a `miden-project.toml` with `[lib] path = "<file>.masm"` is assembled by `miden-assembly`'s `ProjectAssembler` (miden-standards 0.18 is built this way). Everything keyed on a package (commitment, manifest, exports, dependencies) stayed; only the build changed. Path dependencies (`{ path = "../counter" }`) map to the Playground's script dependencies.
- **What a MASM package lacks.** `miden-assembly` writes only the `DEBUG_INFO`, `KERNEL` and `PROJECT_SOURCE_PROVENANCE` sections. Gone with the Rust toolchain: `ACCOUNT_COMPONENT_METADATA` (the storage schema; miden-standards attaches it from Rust code, per component, after assembly), the note storage schema (a WIT record), the WIT that gave parameter names, and the compiler's MASM (the source is the MASM now). This, not the build swap, was the main design problem.
- **The three MAST analyses** (`readOnly`, `callsForeign`, account procedures) walk the MAST and carried over unchanged.
- **The web SDK deploys from a MASM package** without a metadata section (`AccountComponent.fromPackage(package, slots)` builds its own). `client.compile.*` and `CodeBuilder` assemble in WASM but return a component, script or `Library`, never a `.masp`.
- **Where to assemble**: on the server through api-compile (option A, decision 11), so what the Playground deploys is what `/verify` rebuilds. Not planned, possible later: B, browser assembly with `CodeBuilder` as live diagnostics only (no `.masp`, manifest, analyses or schema); C, the project assembler compiled to WASM to avoid the container's cold start (`miden-import` and `miden-verifier` would stay in the container anyway).

## Decisions

Taken with the user on 2026-11-24. "Recommended" marks where the choice followed the analysis.

1. **The helper tools stay in Rust.** (Recommended.) "Remove Rust" means cargo-miden, midenc and Rust as a contract language; `miden-import`, `miden-verifier`, `miden-package-metadata` stay, and the project assembler is a fourth helper tool, in Rust.
2. **Existing Rust scripts in the Playground are deleted at the switch.** Not the recommendation (a read-only period first). Shared and project links to a Rust script answer 404; no legacy view, banner or fork path. The user assumed no such link was in circulation (2026-11-26), so those links weren't checked. The production deletion ran once, on an explicit go-ahead, from a dry-run-by-default script (a row is Rust-built when its `files` hold `src/lib.rs` or `Cargo.toml`).
3. **Schemas: none.** A MASM package carries no storage schema, and the working assumption (user, 2026-11-24) is that upstream plans none, so upstream wasn't asked and shipping without is the design, not a stopgap. If upstream ships one, this decision is reopened. The deploy form takes raw slot names and words, a note's storage is raw felts, and there is no convention of our own in `miden-project.toml`. The schema-driven UI stays, fed by hand-written schemas: the built-ins' (as before), and the templates' and tutorial scripts' (plan 02), which the Playground API attaches as `metadata` itself when it creates a package from a template or example. Stale rules:
   - **Account storage**: a script keeps its schema until the slot names its source declares (`word("…")` constants) stop matching the schema's, then loses it for good and falls back to the raw form. Checked on each compile that builds. `templates:check` fails when a shipped template disagrees with its own schema.
   - **Notes**: a note's inputs have no names in MASM (read from memory by position), so a note script keeps its `noteStorage` only while its source is byte for byte the shipped template's, and loses it on the first edit, comment-only edits and undone edits included. A wrong form is worse than a raw one. Hence tutorial 8's copy says which raw values to enter after its edit.
   - **Not covered**: scripts written from the blank templates, imports, forks of something schemaless, and everything in the verifier (its packages have no schema, the viewer shows none).
4. **Parameter names come from the MASM source.** The manifest's signature has types and no names (`params: [Felt]`), so the build tool reads names from the source's AST.
5. **Debug builds: one package with debug info.** (Recommended.) A dev and a release assembly share procedure roots, MAST forest commitment and `dependency_commitment`, so the verified package is the dev one; `/compile-debug`, `debugCommitment`, `debugBuiltWith` and `.debug.masp` went. Walnut's simulator, which read the debug builds, had to be told. Weight: the dev counter is 396 KB against 1 KB release, nearly all debug info, so a client that only deploys may want the release bytes.
6. **Existing verified records in the registry are deleted** when cargo leaves api-compile. Not the recommendation (keep them marked as Rust-built). Accounts and notes verified from Rust show as not verified, Mainnet included, until verified again from MASM, which only succeeds for code redeployed from MASM.
7. **The `masm` column: stop writing at the switch, drop it in a later release.** (Recommended.) `Script.masm` stays for the built-ins.
8. **Built-ins are left as they are.** (Recommended.) Browser-assembled, with hand-written signatures and schemas; only their `rust` strings went. Unifying them with user scripts is a possible follow-up.
9. **Miden Bank is hidden, not removed** (user, 2026-11-26; replaces "retired"). Nothing was retired: what couldn't work yet was hidden (a `hidden` flag on `ExampleMeta`) or marked unavailable. Miden Bank came back in MASM on 2026-11-27.
10. **A script is one MASM file** plus the generated `miden-project.toml`. (Recommended.) Several modules can come later; the manifest format allows it.
11. **The Playground assembles on the server, through api-compile.** (Recommended.) Option A above.
12. **Rollout: both paths in api-compile, then drop cargo.** (Recommended.) No compile outage; tutorials 6 to 12 were marked `unavailable` ("Being rewritten for Miden Assembly") until each was rewritten.
13. **A persisted state that holds a Rust script is reset whole.** Not the recommendation (drop the scripts, keep the rest). Covers the active workspace, saved projects and resumable tutorials (user, 2026-11-25): scripts, accounts, notes and transactions go. A state with no Rust script is untouched. No toast (user, 2026-11-25). A script is Rust when its `files` hold a `*.rs` file or a `Cargo.toml`; built-ins never are. **Removed on 2026-12-27 (user): the reset, its sweep of saved projects and its tests are gone; such a state now loads as it is.**

## How it shipped

Rollout steps: 1 spike; 2 api-compile builds MASM next to cargo; 3 registry, web-verifier and viewer accept MASM; 4 the Playground switch; 5 content; 6 api-compile drops cargo, Rust records deleted (decision 6); 7 cleanup in both repos; 8 `miden-verify`, last. The verifier led and never broke the Playground in between. Plans 01 to 05 were one release (step 4), each on its own branch merged into the integration branch `feat/masm-switch`, which merged to `main` once.

- **Plan 01**, API on MASM projects: a package is two files, `miden-project.toml` and `<package_name_with_underscores>.masm`; `generateCargoToml` and the lockfile scripts went; an import body with `rust` gets a 400.
- **Plan 02**, the ten templates in MASM and their hand-written storage schemas (`templates/<name>.schema.ts`), with decision 3's stale rules. `basic-wallet`, `p2id-note` and `auth-no-auth` wrap the standard procedures, so a MASM P2ID note calls the standard wallet and Bread, Para and SDK wallets can consume it. That is what removed the embedded Rust basic wallet.
- **Plan 03**, web script model and editor: the source opens with the Monarch MASM language, the MASM tab went, `masm:sync` reads a pinned assembler version instead of the deleted template `Cargo.lock`. The button stayed "Compile": tutorials and e2e name it.
- **Plan 04**, diagnostics and forms: the rustc text parser became a reader of api-compile's structured `diagnostics` list; the forms' type table moved to the MASM manifest names.
- **Plan 05**, the switch: decision 13's reset, hidden examples, unavailable tutorials, embedded packages deleted, the production deletion script. While the Counter Contract was hidden, e2e specs that only needed a workspace built one from the Create Script dialog's MASM counter template (`counterWorkspace`).
- **Plan 06**, the Counter Contract example in MASM. **Plan 07**, tutorials 6 to 12, one PR each. **Plan 08**, cleanup and the column drop.

## Learnings

- **Manifest types** keep midenc's layout shape with other names: `AccountId` and `Asset` are `Struct`s with a bare name (not `miden:base/core-types@1.0.0/account-id`), `word` is `Array(Felt, 4)`, `u64`, `u16`, `i1` are primitives (`bool` is not a MASM type). Attributes are `@account_procedure`, `@note_script`, `@transaction_script`; a storage slot is named with `word("namespace::slot")`.
- **Versions**: the `miden-protocol` and `miden-standards` 0.18.0 crates ship packages versioned 0.17.2, and `miden-core-lib` 0.36.4 one versioned 0.36.3, so a project's dependency versions name the package, not the crate. A 0.35-based `miden-package-metadata` reads a 0.36 release package but not a dev one (`unsupported debug_info version: 4, expected 3`).
- **SDK-deployed code verifies**: the counter assembled with `CodeBuilder` under two module paths and with the project assembler under two namespaces had the same procedure roots. The namespace changes export paths and the package commitment, not the roots. Shown on one example only: code using `procref` or its own path could differ.
- **Tutorials** now explain what each line does to the stack rather than translating Rust; MASM is lower-level to teach. FPI in MASM is `tx::execute_foreign_procedure` by hand (tutorial 10).
- **What got better**: compiles were 2 to 3 s warm and 6 to 12 s after a sleep, almost all cargo and cache layout; lockfile drift (the 176 s production compiles, the weekly drift check, "ship both repos together") went; api-compile runs no project code at build time; an assembler is deterministic, so `spec/masp-reproducibility.md` stopped mattering; the api-compile image was 3.33 GB, 1.5 to 1.6 GB of it the warm cargo cache.
- **What was lost**: typed storage and typed note inputs outside our own content, and WIT parameter names for types the forms don't know.

## Review after the migration

Done on 2026-11-27: does the MASM pipeline do everything the Rust one did, the Simulate tab above all? Gaps found and fixed the same day:

- **Procedures without a signature were dropped.** A `pub proc add` with its stack effect in a comment has a null signature in the manifest. Kept now as `untyped`: the forms take the stack as raw felts and show the stack left.
- **A Count Reader made alone from its template couldn't simulate its foreign call**: the embedded counter package went with the Rust packages. The API builds a built-in dependency's package on request (`GET /scripts/dependencies/:name`).
- **A failed compile could drop a schema for good** when its source couldn't be read (an unclosed string). Decision 3's stale rules now run only on a compile that builds.
- **A script without a schema started from no slot at all.** The API lists the slot names the source declares (`metadata.slotNames`) and the forms start from them, types left to the user.

Left as decided, to revisit if they cost more than expected:

- **Typed note inputs only for unedited templates** (decision 3). Would change with a way to name a note's inputs in MASM, or a schema the user edits next to the source.
- **No schema on verified packages** (decisions 3 and 6): a verified import and the verifier's viewer describe no storage. Would change with an upstream schema (reopens decision 3), or the registry storing declared slot names as the Playground API does.
- **One error per build**: the assembler stops at the first failing phase, where rustc reported every error. Upstream's behaviour.

## Spike results

Run on 2026-11-24 in the verifier repo (local branch `spike/masm-assembly`, nothing pushed): a small Rust tool assembling `miden-project.toml` projects with `miden-assembly` 0.36.4 against the 0.18.0 core, protocol, kernel and standards packages. Three projects: a counter account component, a note that calls it, a transaction script that calls it.

- **Builds**: all three at the first try, 15 to 18 ms each including the path dependency. `miden-core = "*"` and `miden-protocol = "*"` resolve. Release packages are 640 to 1,092 bytes.
- **Reproducible**: two runs and a run from a copy in another directory give the same commitments and roots; no path ends up in the package.
- **Dev and release** share procedure digests, MAST forest commitment and `dependency_commitment`; only `commitment()` differs, since it covers the sections. Dev's `debug_info` is 395 KB for the counter, 555 bytes for the note.
- **Diagnostics**: miette reports with message, `file:line:column`, source lines with a caret span and an optional help; the path is absolute, so the server cuts the project directory off. The report can be walked in code (`counter_account.masm:25:13+4` with its label), so api-compile answers structured diagnostics.
- **One error per build**: errors of one phase are batched (`SyntaxError` carries a list); later phases don't run.
- **Warnings**: by default only `one or more warnings were emitted`, without details. `with_warnings_as_errors(true)` (what miden-standards builds with) returns them as errors with spans.
- **Parameter names**: not in the manifest (`increment_count(amount: felt)` gives `params: [Felt]`).
- **Manifest and attributes**: the existing `miden-package-metadata` printed the same JSON shape as for a Rust package (`{"Marker":"account_procedure"}`, ABI, digests, dependency kinds).
- **MAST analyses**: unchanged and correct (`readOnly` true for `get_count`, false for `increment_count`; account procedures of the note and the script are `increment_count`'s digest). `callsForeign` wasn't exercised.
- **Verifier check**: passes offline. An account built with `AccountBuilder` from the counter package holds every export's digest, and `NoteScript::from_package(note).root()` equals the note export's digest. `miden-verifier` needed no logic change: a MASM export has the Component Model calling convention too.
- **From memory**: `for_project_at_path` loads the manifest and sources from disk; `assemble_source_package` and the `ProjectSourceProvider` trait take sources, but writing to a temporary directory was the short path.

Not done in the spike: a deploy on a live network (the helper tools were on `miden-client` 0.17.5 and couldn't read a 0.18 package with debug info; left for step 2), and upstream's plans for a storage schema (closed by decision 3's assumption).

## Still open

- Decision 3 rests on an assumption about upstream; typed storage can come back if upstream ships a schema.
- `walnuthq/miden-verify` (step 8, its plan is `spec/remove-rust.md` in that repo): from step 6 until a new CLI is released, the released CLI (0.7.0) uploads Rust projects and the registry refuses them, with a message naming the CLI version to upgrade to. midenup's manifest still lists `cargo-miden` and `midenc` (not ours).
- `spec/account-files.md` and `spec/account-upgrades.md` were to be re-read against the MASM model before they're scheduled.
