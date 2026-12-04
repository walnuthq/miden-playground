# Scripts editor and console improvements

Status: proposal, written 2026-11-02; the first pass shipped 2026-11-03.
Done: item 1 (PR #731), item 2 (PR #732), item 3 (PR #735), item 4 (PR
#736), item 5 (PR #737), item 6 (PR #742), which completes the "editor and
console" pass (see "Scoring"), item 7 (PRs #745 and #746), item 12 (PRs #747
and #748: header, Explorer with file tabs), item 14 (PR #749: minimap and font
size; word wrap and Vim dropped), item 11 (PRs #831 to #834: the console's
Simulate tab), item 16 (PR #915: cycle counts), item 8 (PRs #921 and #923:
MASM completions and hover docs; instructions and attributes follow in
`spec/masm-autocomplete-hover.md`'s PR 3), item 9 (PRs #926 to #928:
tutorials next to the editor). Next: the P2 item 10, a separate product
decision; then 13 and 15, and item 11's follow-ups.

The scripts feature (`/scripts/:id`) was written in Rust until the switch to
MASM (#884, 2026-11-26, `spec/remove-rust.md`). The parts of this roadmap that
were about Rust (rustc's output, `src/lib.rs`, the MASM tab, rustfmt, the Rust
SDK) are obsolete since then; each item says so. `docs/claude/script-editor.md`
describes the page as it is now.

## Origin

Written after a hands-on run of Solana Playground's "Hello Anchor" tutorial
(<https://beta.solpg.io>) next to ours on 2026-11-02. What we took from it:
editor markers and clickable error locations, an appended console with levels
and timings, a cleaned-up compiler output with a way back to the full text,
minimized / normal / maximized terminal states, shortcuts shown in tooltips, a
Test UI generated from the program's interface (our item 11), tutorial text
next to the editor (item 9), a command palette rather than its typed terminal
(item 15).

What not to copy: its terminal starts minimized in a tutorial, so build output
is hidden (ours opens itself on compile); typed commands are a lot of surface
and hard to automate in e2e, so a Cmd+K menu gets most of the benefit for a
form-driven app. Its devnet faucet was closed (`410`), so the run couldn't
deploy: our faucet flow was already better.

## Scoring

- **Impact** 1–5: how much it improves writing, compiling and debugging a
  script, and how many users hit it.
- **Effort**: S (≤ 1 day), M (a few days), L (a week or more, or new
  infrastructure).
- **Priority**: P0 bug, fix now; P1 next pass; P2 plan; P3 nice to have.

| #   | Improvement                                               | Impact | Effort | Priority |
| --- | --------------------------------------------------------- | ------ | ------ | -------- |
| 1   | Fix stale editor on script switch                         | 5      | S      | Done     |
| 2   | Compile errors in the editor (markers, click to jump)     | 5      | M      | Done     |
| 3   | A real console (history, levels, timing, warnings, clear) | 5      | S–M    | Done     |
| 4   | Cleaner compiler output, with a "show full output" toggle | 4      | S      | Done     |
| 5   | IDE-style resizable layout, console panel states          | 4      | S–M    | Done     |
| 6   | Keyboard shortcuts (compile, console)                     | 3      | S      | Done     |
| 7   | MASM syntax highlighting                                  | 3      | S      | Done     |
| 8   | MASM autocomplete and hover docs                          | 4      | M      | Done     |
| 9   | Tutorials next to the live editor                         | 4      | M      | P2       |
| 10  | Fill in boilerplate automatically on compile              | 3      | M      | P2       |
| 11  | Call a script's procedures from its page                  | 4      | M–L    | Done     |
| 12  | Header and tabs (name, dirty state, open scripts)         | 3      | S–M    | Done     |
| 13  | Format code (rustfmt)                                     | 2      | M      | P3       |
| 14  | Editor settings (minimap, font size)                      | 2      | S      | Done     |
| 15  | Command menu (instead of a terminal)                      | 2      | L      | P3       |
| 16  | Cycle counts in the Simulate result and the preview       | 3      | S–M    | Done     |

The user works through it one item per PR, with a plan agreed first for
anything non-trivial. Run tutorials 6, 7 and 8 after changing the script page.

## Items

### 1. Fix stale editor on script switch: done (#731)

Switching scripts without leaving the route kept the previous script's code
and console: React Router reuses the page when only `:id` changes, and Monaco
ignores a new `defaultValue`. Typing then could save A's source as B's. Fixed
by remounting the page per id (`<Script key={id} />`).

### 2. Compile errors in the editor: done (#732)

Monaco markers from the compile's diagnostics, and console locations that put
the cursor there, following edits made since the compile. The console shows on
every tab, since dependencies change the result.

Obsolete since the MASM switch: #732 parsed rustc's rendered text, because
midenc kept only the `.wasm` artifacts from cargo's JSON. Diagnostics now come
from api-compile as a structured list (`docs/claude/script-editor.md`). Still
true: the API doesn't store the error text, so a script fetched from it shows
no markers until compiled again.

### 3. A real console: done (#735)

An appended log per script (`lib/console-log.ts`), in memory only, with
timings, levels and diagnostic counts; Copy and Clear; the API returns a
successful build's stderr as `warnings`. Only the latest compile's entry links
its locations, since the editor only tracks edits from that compile.

### 4. Cleaner compiler output: done (#736)

`cleanCompilerOutput`, applied at render only (the markers and counts read the
raw text), with a "Show full output" toggle kept in localStorage. Its rules
were for cargo's noise (`Command failed: cargo miden build`, the
`wide-arithmetic` warning, `/tmp/miden-project-…` paths, `rustc --explain`
links) and are obsolete; it now cleans the assembler's miette output. Found on
production after #737: a cold api-compile printed ~100 `Downloaded <crate>`
lines the cleaner didn't drop. Moot without cargo.

### 5. IDE-style resizable layout: done (#737)

The page fills the viewport with a vertical `Resizable` split, sizes saved
after drags only (so a reload never opens with the editor hidden). Decisions:
Compile moved to the tabs row, where IDEs put Run; the console has no title,
its header bar shows the latest log line as one text node, so a minimized
console reads as a status bar; the panel states come from the panels
(`isCollapsed`), so drags and buttons agree.

### 6. Keyboard shortcuts: done (#742)

Cmd/Ctrl+S and +Enter compile (compiling is the only save to the API), +J
toggles the console, +L clears it; shown in tooltips with `Kbd`. No maximize
shortcut: macOS keeps Cmd+M. Learnings: one capture-phase `keydown` listener on
the window, not Monaco's `addCommand`, which standalone Monaco shares across
the page's editors and which runs after Monaco's own bindings (Cmd+Enter
inserts a line, Cmd+L selects one). Cmd or Ctrl follows `navigator.platform`:
`userAgentData` follows an emulated user agent (Playwright's Desktop Chrome
says Windows on a Mac). A Cmd+J race on production (the toggle read stale
state before the resize re-render) was fixed in #751 by reading the panel.

### 7. MASM syntax highlighting: done (#745, #746)

A Monarch `masm` language (`lib/masm/language.ts`) whose vocabulary `pnpm
masm:sync` extracts from miden-vm's assembler sources (`masm-highlighting.md`).
Upstream had nothing reusable in the browser: the VS Code grammar has ~15
keywords and relies on miden-lsp's semantic tokens, tree-sitter-masm was stuck
on the 0.22 syntax and isn't on npm, and miden-lsp is a native server. #746
gave compiled Rust scripts a read-only MASM tab; that tab went with Rust, and
the source editor itself is MASM now.

### 8. MASM autocomplete and hover docs (P2, impact 4, effort M)

Solana Playground: Rust CodeLens and snippets, typed TS globals.

Options, as written for Rust:

- M: static completions and snippets for the Miden Rust SDK: attributes
  (`#[component]`, `#[component_storage]`, `#[account_procedure]`,
  `#[note]`, `#[note_script]`, `#[storage(description = …)]`), types
  (`Felt`, `Word`, `StorageMap`, `AccountId`, `Asset`), common functions
  (`Felt::from_u32`, `felt!`), each with hover docs taken from the SDK's doc
  comments. Snippets for a new account component, note and transaction
  script.
- L: rust-analyzer compiled to WASM in a worker, with the Miden SDK sources
  bundled. Real completions, go to definition, inline errors before
  compiling. Heavy (download size, memory), worth a spike.

Since the MASM switch both options are obsolete as written. Re-scoped for
MASM on 2026-12-04 in `spec/masm-autocomplete-hover.md`: miden-lsp
(0xMiden/miden-lsp) is a native server over a project on disk and can't run
in the browser, but the libraries' public procedures and their doc comments
can be extracted at the pinned tags, the way `pnpm masm:sync` extracts the
instruction vocabulary, for static completions and hover docs. That spec has
the spike's results and the plan (four PRs). Done: the libraries' API extracted in #921,
completions and hover docs in #923.

### 9. Tutorials next to the live editor: done (#926, #927, #928)

Solana Playground: tutorial text on the right of the editor and terminal,
Previous/Next, progress tracking.

Proposal: for the tutorials that write code (e.g. "Deploy a counter
contract", "Timelock P2ID note", "Your first smart contract and custom
note"), show the step text in a side panel on the script page instead of
sending the user away. Add "Copy to editor" / "Apply" on code blocks, and
complete the step automatically when the compile succeeds. Must fit the
resumable tutorials (`State.tutorialProgress`, `hooks/use-tutorials.ts`).
The phone layout's "Add to my script" buttons (`lib/utils/tutorial-code.ts`,
`spec/mobile-ux.md`) are a start on "Apply".

Scoped 2026-12-04 in `spec/tutorials-next-to-editor.md`: the side panel, the
"Apply" buttons and completion on compile already exist, so the plan covers
what's left (the editor's width next to the panel, feedback after a compile,
and showing quoted code in the editor). Decisions confirmed the same day,
shipped as #926 (room for the editor), #927 (what the compile did to the
step) and #928 ("Show in editor").

### 10. Fill in boilerplate automatically on compile (P2, impact 3, effort M)

Solana Playground fills `declare_id!("")` with the program id on build.

Ideas for us: add missing imports the compiler asks for (written for Rust's
"consider importing" suggestions on `use miden::{…}`; what the assembler
suggests for MASM wasn't checked), or update the
`miden-project.toml` dependencies when the code references a component that's
in the sandbox. Needs care: never rewrite user code silently; offer it as a
quick fix (Monaco code action) instead.

### 11. Call a script's procedures from its page: done (#831 to #834)

Merged 2026-11-13, with miden-source-code-verification #135 for the schemas. A
**Simulate** tab in the console runs the compiled package locally and shows
what it would change; nothing is proven, submitted or saved.
`docs/claude/simulation.md` has the rules.

Decisions: account components run on a throwaway account in a mock client,
because the SDK can't delete an account and an account's id changes with its
storage, so the regular client would keep one account per edit in the user's
store and saved projects. Note and transaction scripts ran on the regular
client against a real account (`executeTransaction` and `executeProgram`
write nothing). Runs are stateless; "Apply to storage" chains calls.

Spike (2026-11-13, SDK 0.17.10, Chromium): a mock client starts next to the
app's in ~170 ms; on it, `newAccount` takes 10–20 ms, `executeProgram` 15–35
ms and `executeTransaction` ~35 ms, at nonce 0, no `proveBlock`, no fee note,
nothing persisted. On the regular client an unsubmitted note runs as an
unauthenticated input in ~110–160 ms, and the store is unchanged afterwards.

Follow-ups since: the account page's Invoke uses the same forms (#841), with a
preview (`spec/invoke-preview.md`); a simulated target account for notes and
transaction scripts (`spec/simulate-throwaway-target.md`); foreign calls from
an account component (`spec/simulate-foreign-calls.md`); assets
(`spec/simulate-assets.md`); read-only scripts holding a package
(`spec/simulate-read-only-scripts.md`); target accounts filtered by the
procedures the script calls (#838, `spec/simulate-target-accounts.md`);
parameter names (`spec/procedure-parameter-names.md`); the Create Note
preview (`spec/create-note-preview.md`). `spec/simulation-follow-ups.md`
tracks the rest. Still open here:

- Advice map inputs; foreign accounts for note and transaction scripts on a
  sandbox account (they run on the app's client, which fetches a public one
  from the node); a staged foreign account's vault.
- The MASM built-ins have no Simulate tab.
- Accounts whose key isn't in the Playground (Bread, Para, an imported
  wallet) can't be a simulation target: a single-sig account's auth
  procedure asks the keystore for a signature, and the run stops there
  (`executeTransaction` and `executeForSummary` both fail on the
  `miden::protocol::auth::request` event). Options, none tested:
  - Disable those accounts in the target dropdown, with the reason, instead
    of failing the run. Needs a reliable "is the key local?" check: No Auth
    accounts are certain, wallets need a keystore lookup or a record of the
    ones the Playground created.
  - Simulate on a clone in the mock client: the account's state, with its
    public key slot replaced by a throwaway key held in the mock keystore.
    The id and code stay the same, so scripts that check the id behave as on
    the real account. To check first: whether the SDK can build an `Account`
    with one slot changed, whether the mock chain accepts an account at
    nonce > 0 it never saw, and guarded multisig (several keys and a
    guardian). It loses foreign accounts: the mock chain has no network.
  - Let the wallet sign. Para would work through its client, with a signing
    modal on every run; Bread can't (`signBytes` signs under a domain tag).
  - Failing those, an upstream request for an executor mode that skips auth
    (`spec/upstream-sdk-issues.md`).
  - Multisig accounts may already work through `executeForSummary`, whose
    auth aborts with an unauthorized event rather than a keystore request:
    only single-sig was tested.

### 12. Header and tabs: done (#747, #748)

The breadcrumb shows the script's name for every kind of id, with a draft dot
and the status badge outside `BreadcrumbPage` (the tutorials' e2e waits on its
text). The dot means `status: "draft"`: undoing back to the compiled source
keeps it, since the last compiled source isn't stored. The tabs became
Explorer and Manifest, with the script's files as editor tabs, and
`Script.files` replaced `Script.rust` (the `packages.rust` column was dropped
on production by a one-off script; schema changes have shipped as Drizzle
migrations since). Tabs for several open scripts are not planned. Learning: a
read-only Monaco widened the page by a scrollbar's width per key press until
`min-w-0` on `SidebarInset`, reproducible only with real scrollbars
(Playwright's `ignoreDefaultArgs: ["--hide-scrollbars"]`). Since the MASM
switch the Explorer lists the `.masm` source and `miden-project.toml`
(`Cargo.toml` and the MASM tab are gone).

### 13. Format code (P3, impact 2, effort M)

Solana Playground has `rustfmt` and `prettier` commands. Proposal, as written
for Rust: a "Format" button and Shift+Alt+F running rustfmt, either in
api-compile (new endpoint) or as rustfmt WASM in the browser. Optional format
on compile. Since the MASM switch rustfmt doesn't apply: this needs a MASM
formatter, and whether upstream ships one wasn't checked.

### 14. Editor settings: done (#749)

A gear menu in the tabs row with Minimap (on by default) and Font size, for
every editor and script, in localStorage, not saved with projects. Each editor
also has a "Toggle Minimap" action (`addAction` per editor, not the shared
`addCommand`). Dropped: a word wrap toggle (it stays on: scripts are short,
and wrapping keeps long MASM lines readable) and Vim mode (a dependency whose
Esc and Ctrl bindings would compete with the page's shortcuts, for few users).
Learning: Monaco's context-menu items don't fire on Playwright's plain
`click()`; the e2e uses the F1 palette.

### 15. Command menu (P3, impact 2, effort L)

Solana Playground's terminal (commands, history, inline suggestions,
interactive prompts) is powerful but large. For a form-driven app, a Cmd+K
command menu (stock shadcn `command`) covers most of it: compile, open a
script, create an account from a component, toggle the console, switch
network.

### 16. Cycle counts: done (#915)

Merged 2026-12-04, from the SDK audit (`spec/sdk-features.md, N5`).
A "Cycles" section in `TransactionEffects`, so the Simulate result and every
transaction preview show the total and its phases. Not collapsed: the Invoke
preview at 320 px was already longer than the screen. Read-only procedures run
as programs and report no cycles. Measured on SDK 0.19.0: a signature check
costs about 1,900 cycles on the simulated account (No Auth), 70,000 to 90,000
for a wallet's, so the dialog says so on the simulated account. Tests assert
no exact counts: they move with the protocol.

Follow-up, not planned yet: an estimated fee in the Simulate result. The
kernel charges `verificationBaseFee × (⌊log₂ totalCycles⌋ + 1)` (`compute_fee`,
mirrored by `TransactionFee` in miden-protocol 0.19.0
`src/transaction/fee.rs`; `clientNetworkNoteFee` uses the same formula). The
transaction previews on Testnet and Mainnet need nothing: their "Transaction
fees" row reads the kernel's `TX_FEE` note (`feeNote()`), the exact fee. The
Simulate tab and the MockChain sandbox run on a mock chain that charges no
fee, so their dialog says "This transaction will not pay any fees.", which
misleads for a script headed to Testnet or Mainnet. On those networks it
could say instead "On Testnet this would cost about N <token>", from the
measured total and the current block header's base fee; `mmck` keeps today's
line (no node there, no `RpcClient`). Costs: an RPC call on a path that is
offline today, and a caveat for the simulated account, whose No Auth puts the
estimate one or two base fees low (about 2^13 cycles against 2^16 for a
wallet, SDK 0.19.0). On Mainnet (base fee 7, 2026-11) that's about 100 to 120
USDCX base units.
