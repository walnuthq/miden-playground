# MASM autocomplete and hover docs

Status: PR 1 (extract the libraries) merged as #921, PR 2 (completions and
hover) merged as #923, PR 3 (instructions and attributes) in review as #924;
PR 4 not scheduled (decision 7); decisions settled 2026-12-04
(see "Decisions"): implement PRs 1 to 3, one at a time. Written 2026-12-04 at `d476f59d` (SDK
0.19.0, `miden-assembly` 0.36.6, `miden-protocol` and `miden-standards`
0.19.0). The re-scoping spike is done and written up here ("What the spike
checked"): the library sources and their doc comments can be extracted at the
pinned tags, and every extracted name assembles.

This replaces item 8 of `spec/editor-console-improvements.md` ("Miden SDK
autocomplete, snippets and hover docs"), which was scoped for Rust only.

All paths below are under `apps/web` unless they start with `spec/`, `docs/`,
`apps/api` or `.github`.

## Why

Since #884 users write raw MASM against `miden::protocol`, `miden::standards`
and `miden::core`. The editor colors it (`lib/masm/language.ts`) and nothing
else: to call `active_account::get_map_item` a user has to know the name, the
module, and that it expects `[slot_id_suffix, slot_id_prefix, KEY]` on the
stack. That knowledge lives in doc comments in two upstream repositories. The
tutorials paper over it by handing out the code.

miden-lsp is the reference for MASM language intelligence, but it is a native
server over a project on disk. This plan needs no language server: the
libraries are a fixed, versioned set of sources, so their public API is
extracted once at build time into a JSON file, the way `pnpm masm:sync` already
extracts the instruction vocabulary, and Monaco's completion and hover
providers read it.

## What the user gets

- After `use `, completions for module paths: `miden::` → `core`, `protocol`,
  `standards`; `miden::protocol::` → `active_account`, `native_account`, …;
  plus the namespaces of the script's own dependencies (`counter_account`).
- After `exec.`, `call.` or `procref.`, the imported module aliases, then
  after `alias::` that module's procedures, each with its signature and its
  doc comment (inputs, outputs, panics, how to invoke it).
- Hovering a procedure name, a module path, an imported constant or type
  shows the same documentation, with a link to the source at the pinned tag.
- The same for the script's own procedures and for its dependencies'
  (`call.counter_account::get_count`), from their `#!` comments.
- Later PRs: stack effects and cycle counts for instructions (`movdn`,
  `mem_storew`, …), attribute completions, snippets, auto-import.

## What the spike checked (2026-12-04)

Run in a scratch directory with a throwaway node script, against the sources
at the tags and the verifier checkout's `miden-assemble` debug binary
(`builtWith`: `miden-assembly 0.36.6, miden-protocol 0.19.0`).

### Where the libraries are, and which versions

api-compile's `miden-assemble` links four packages (`CoreLibrary`,
`ProtocolLib`, `TransactionKernel`, `StandardsLib`; `src/lib.rs` in
`apps/api-compile/crates/miden-assemble` of miden-source-code-verification).
Its lockfile (`apps/api-compile/crates/Cargo.lock`) pins `miden-assembly` and
`miden-core-lib` 0.36.6, `miden-protocol` and `miden-standards` 0.19.0. Both
tags exist upstream.

| Namespace               | Repository, tag            | Root module                                             | Offered to users            |
| ----------------------- | -------------------------- | ------------------------------------------------------- | --------------------------- |
| `miden::core`           | 0xMiden/miden-vm `v0.36.6` | `crates/lib/core/asm/mod.masm`                          | yes                         |
| `miden::protocol`       | 0xMiden/protocol `v0.19.0` | `crates/miden-protocol/asm/protocol/src/mod.masm`       | yes                         |
| `miden::standards`      | 0xMiden/protocol `v0.19.0` | `crates/miden-standards/asm/standards/mod.masm`         | yes                         |
| `miden::protocol_utils` | 0xMiden/protocol `v0.19.0` | `crates/miden-protocol/asm/protocol_utils/src/mod.masm` | no: only through re-exports |

Each root sits next to a `miden-project.toml` whose `[lib]` gives the
`namespace` and the root's `path`. Their `version` fields are stale upstream
(the standards manifest says 0.17.2 at `v0.19.0`): don't read versions from
them.

Not libraries, so not extracted: `crates/miden-protocol/asm/kernels` (the
kernel: `use $kernel::account` is refused, "undefined item"),
`crates/miden-standards/asm/components` (the standard components, each its own
package; the playground's built-ins are copies), `miden-agglayer`,
`miden-usdcx`.

### The module tree follows `mod` declarations

A module file declares its children: `pub mod active_account` (public),
`mod note_internal` (private). The child is `<dir>/<name>.masm` or
`<dir>/<name>/mod.masm`. Walking from the four roots finds 190 modules, 178 of
them public from a public root. No directory listing is needed, so the sync can
fetch from `raw.githubusercontent.com` like the vocabulary sync does (try
`<name>.masm`, on a 404 `<name>/mod.masm`): about 190 requests, no GitHub API,
no rate limit, no tarball.

### What the sources declare

Counted over the four trees (public and private):

- `pub proc name(params) -> result`: 814. All but 3 have a typed signature
  (`pub proc get_map_item(slot_id: StorageSlotId, key: StorageMapKey) -> word`);
  28 signatures span several lines.
- `pub const NAME = …`: 177. `pub type Name = …`: 116. `pub enum`: 2.
- `pub use {a, B as C} from <path>`: 12 statements, some over several lines.
  Paths are absolute (`miden::protocol_utils::account_id`) or `self::<child>`.
  This is the only re-export form in use; `miden::protocol::account_id` is
  nothing but one (`pub use {eq, eqz, …} from miden::protocol_utils::account_id`).
- Attributes on the lines before a `proc`: `@account_procedure` (95),
  `@note_script` (19), `@transaction_script` (4), `@locals(n)`, sometimes
  with a trailing `# comment`.
- Doc comments are `#!` lines directly above the item (above its attributes).
  A `#!` block followed by a blank line at the top of a file documents the
  module (13 modules have one). Plain `#` comments are not documentation.

Doc comments are plain text with a house structure, not Markdown: a summary
paragraph, then sections. Their frequency: `Inputs:` 647, `Outputs:` 641,
`Invocation:` 491 (`exec`, `call`, `dynexec`), `Where:` 379, `Panics if:` 329,
and in `miden::core` the older `Input:` / `Output:`, `Operand stack:`,
`Stack transition looks as follows:`, `Cycles:`, `Advice map:`, `Advice stack:`,
`Locals:`. Section bodies are `- ` lists with indented continuation lines, or
stack pictures (`[slot_id_suffix, slot_id_prefix, KEY]`).

### What the prototype extracted

After resolving re-exports, in public modules:

| Library            | Procedures | Constants | Types and enums |
| ------------------ | ---------- | --------- | --------------- |
| `miden::core`      | 421        | 59        | 50              |
| `miden::protocol`  | 126        | 83        | 28              |
| `miden::standards` | 243        | 26        | 41              |

- 758 of the 790 procedures have a doc comment; 705 of those describe the
  stack. The 32 without are STARK-verifier layout helpers
  (`miden::core::sys::vm::layout::*_ptr` and the like).
- No unparsed re-export, no unresolved one, no missing module file.
- The whole thing as JSON: 537 KB, 100 KB gzipped, 80 KB with brotli (what
  production serves). Too big for the script page's own chunk, fine as a
  lazily loaded one.

### Every extracted name assembles

A generated `account-component` project that imports every public module
(`use <path> as mN`) and `procref`s every extracted procedure built: 790 of 790. Two more, importing every constant and every type by name
(`use {NAME as …} from <path>`), built too: 168 constants, 117 types. So the
extraction never offers a name the assembler refuses. The converse (a public
item the extraction misses) was not checked.

Negative checks with the same binary, which fix the editor's rules:

| Source                                                     | Result                                      |
| ---------------------------------------------------------- | ------------------------------------------- |
| `procref.active_account::nope`                             | refused: "undefined item 'nope'"            |
| `use {NOPE as X} from miden::protocol::constants` (unused) | refused: imports are checked even if unused |
| `use miden::protocol_utils::account_id`                    | refused: not reachable by users             |
| `use miden::protocol::note_internal` (private module)      | refused                                     |
| `exec.::miden::protocol::active_account::get_id`           | builds: absolute paths start with `::`      |
| `exec.miden::protocol::active_account::get_id`             | refused: "invalid relative item path"       |
| `push.constants::MAX_ASSETS_PER_NOTE`                      | refused: a constant is imported by name     |
| `exec.basic::receive_asset` (an `@account_procedure`)      | builds                                      |

### Instruction documentation exists too

`docs/src/user_docs/assembly/instruction_reference.md` in miden-vm at
`v0.36.6` (46 KB, one file) is Markdown tables: instruction, stack input,
stack output, cycles, notes. A crude match found about 120 of the
vocabulary's 153 instructions; the misses are mostly `adv.*` events and
variants the table spells differently (`mem_loadw.be`). The tables have 4, 5
or 6 columns depending on the section, several instructions per cell
(`` `lte` <br /> `lte.b` ``), and LaTeX in the notes (`$$c = \begin{cases}…$$`),
which Monaco's hover doesn't render. Usable, but its own piece of work: PR 3.

### How the editor loads Monaco

`components/lib/editor.tsx` uses `@monaco-editor/react` 4.7.0, which loads
Monaco from `cdn.jsdelivr.net` (already in the CSP). `registerMasm`
(`lib/masm/language.ts`) runs in `beforeMount` for every editor and registers
the language once. Editors have no `path` prop: each has its own model. The
e2e specs reach Monaco through `window.monaco` (`e2e/script-masm.spec.ts`).
No spec types code into the editor at length, so a suggest widget can't
swallow a spec's keystrokes (checked: `keyboard.type` is used for `abcdef`,
`typed` and the command palette only).

## Decisions (maintainer, 2026-12-04)

All settled in an interview on 2026-12-04. Don't reopen them while
implementing; if one turns out not to work, stop and ask.

1. **Which modules to ship: everything public** in the three libraries. One
   rule ("what the assembler accepts"), no exclusion list to maintain. The
   STARK verifier modules (`miden::core::stark`, `pcs`, `sys::vm`, `sys::pvm`:
   about 115 procedures nobody calls from a contract) stay in: completions are
   scoped to a module, so they only show in `use miden::core::` path
   completions, for about 15 KB compressed. Rejected: a curated subset.
2. **Enter and the suggest widget: `acceptSuggestionOnEnter: "smart"`.** MASM
   lines end with whole words (`end`, `drop`), so Enter accepts a suggestion
   only when it changes the text and otherwise ends the line. Tab always
   accepts. Rejected: Monaco's default (`"on"`) and `"off"`.
3. **A source link in the hover: yes.** Each library item links to its file
   and line on GitHub at the pinned tag. It stands in for go-to-definition,
   which is out of scope.
4. **Instruction notes with LaTeX (PR 3): hide them.** Show the stack input,
   the stack output and the cycles for every instruction, and the note only
   when it has no `$`. Rejected: converting LaTeX to text, and dropping every
   note.
5. **Snippets: yes, last** (PR 4), a small hand-written set (a procedure with
   its doc skeleton, `if.true … else … end`, `while.true … end`,
   `repeat.n … end`, a storage slot constant), each body compiled by a test,
   or it rots like stale tutorial copy. Not with PR 2.
6. **Analytics: no event**, for completions or hovers. Don't touch
   `lib/analytics-events.ts`.
7. **Scope: PRs 1 to 3, then stop.** PR 4 (auto-import and snippets) is not
   to be started: the maintainer schedules it later, once PR 2 has been used.
8. **Delivery: one PR at a time.** Open a PR, then wait for the maintainer's
   review and merge before starting the next one. No stacked PRs. A merge is
   a production deploy and is the maintainer's call: never merge.

## What PR 1 found

- The sync reproduces the spike's counts exactly: 178 public modules; 421, 126
  and 243 procedures; 59, 83 and 26 constants; 50, 28 and 41 types; 758 of 790
  procedures documented, 705 describing the stack; 13 module docs. No re-export
  crosses repositories (an item-level `file` is in its module's repository).
- `library.json` is 675 KB as two-space JSON (the spike's 537 KB was
  compact), 108 KB gzipped, 85 KB with brotli. It is in `.oxfmtrc.json`'s
  `ignorePatterns` next to `vocabulary.json`: oxfmt reformats it otherwise,
  and `--check` compares strings.
- `pnpm masm:verify` against the local API and api-compile (pins checked in
  the verifier's `Cargo.lock`): all three libraries assemble, in about a
  second. A misspelt procedure or constant fails it ("undefined item").

## Design

### One parser, three uses

`lib/masm/module.ts` (new, pure, no Monaco, no SDK; unit-tested with
`node:test`) parses one MASM source into:

```ts
type MasmItem = {
  kind: "proc" | "const" | "type" | "enum";
  name: string;
  public: boolean;
  // proc: `(slot_id: StorageSlotId, key: StorageMapKey) -> word`, on one line.
  // const, type, enum: the text after the name (`= word`, `= struct { … }`).
  signature: string;
  // `@account_procedure`, `@locals(4)`: without trailing comments.
  attributes: string[];
  doc: string; // the `#!` lines, prefix and one space stripped
  line: number; // 1-based, of the declaration
};

type MasmModule = {
  doc: string;
  items: MasmItem[];
  // `pub mod x` / `mod x`
  modules: { name: string; public: boolean }[];
  // `pub use {a, B as C} from path`
  reexports: { name: string; alias: string; from: string }[];
  // `use path`, `use path as alias`, `use {a, B as C} from path`
  imports: (
    | { kind: "module"; path: string; alias: string; line: number }
    | { kind: "item"; path: string; name: string; alias: string; line: number }
  )[];
};
```

It is line-based, like the tokenizer: MASM declarations start a line. Rules,
all exercised by the spike:

- A `#!` line adds to the pending doc block. A blank line drops the pending
  block and attributes, except that the first `#!` block of the file, when a
  blank line follows it before any declaration, is the module's doc.
- A line starting with `@` adds an attribute (strip a trailing `# …`).
- A plain `#` line is skipped and keeps the pending doc (upstream puts none
  between a doc and its item, but it costs nothing).
- A declaration is
  `^(pub\s+)?(proc|const|type|enum|mod)\s+("[^"]+"|[A-Za-z_$][\w$]*)(.*)$`.
  A `proc` signature with an unclosed `(` continues on the next lines until
  `)` and its `-> result`; a `type` or `enum` with an unclosed `{` until it
  balances. Join continuation lines with one space.
- `pub use` and `use` statements continue until they have their `from <path>`
  when they open a `{`.
- Anything else clears the pending doc and attributes.

The three uses:

1. **The libraries**, at sync time: `lib/masm/library.ts` walks the module
   trees with the parser and writes `lib/masm/library.json`.
2. **The open file**, in the editor: its imports (which alias names which
   module), its own procedures, constants and their docs.
3. **The script's dependencies**, in the editor: a dependency is another
   script in the app state with its source (`scriptSource`,
   `lib/utils/script-files.ts`); its namespace is `masmNamespace(name)`
   (`apps/api/lib/source-file.ts`, already imported by the web app). Parsing
   its source gives `call.counter_account::get_count` its completion and
   hover. A dependency without a source (a built-in library) gives nothing.

### `library.json`

Generated, committed, checked for drift like `vocabulary.json`:

```jsonc
{
  "generatedBy": "pnpm masm:sync (scripts/sync-masm-library.ts)",
  "sources": {
    "miden::core": "https://github.com/0xMiden/miden-vm/tree/v0.36.6",
    "miden::protocol": "https://github.com/0xMiden/protocol/tree/v0.19.0",
    "miden::standards": "https://github.com/0xMiden/protocol/tree/v0.19.0",
  },
  "modules": [
    {
      "path": "miden::protocol::active_account",
      "file": "crates/miden-protocol/asm/protocol/src/active_account.masm",
      "doc": "",
      "items": [
        {
          "kind": "proc",
          "name": "get_map_item",
          "signature": "(slot_id: StorageSlotId, key: StorageMapKey) -> word",
          "attributes": [],
          "doc": "Gets a map item from the active account storage.\n\nInputs:  [slot_id_suffix, slot_id_prefix, KEY]\n…",
          "line": 271,
        },
      ],
    },
  ],
}
```

- Public modules of public roots only, sorted by path; items in source order,
  public ones only.
- A re-export becomes an item of the re-exporting module, under its alias,
  with the documentation, signature and attributes of what it names, and that
  item's `file` (an item-level `file` only when it differs from the
  module's) and `line`. Resolution follows chains (a re-export of a
  re-export) and `self::` paths; `miden::protocol_utils` and private modules
  are parsed for this and never written.
- Modules without items stay (they are path segments: `miden::protocol`).
- Stable output (sorted, two-space JSON, trailing newline) so `--check` is a
  string comparison.

`checkLibrary` fails the sync instead of writing a file with holes, like
`checkVocabulary`: any module file not found, any unparsed or unresolved
`pub use`, a root manifest whose `[lib] namespace` isn't the expected one,
fewer than 100 procedures in a library, or one of these missing with its doc:
`miden::protocol::active_account::get_id`,
`miden::protocol::native_account::set_map_item`,
`miden::protocol::account_id::eq` (a re-export),
`miden::core::sys::truncate_stack`,
`miden::standards::wallets::basic::receive_asset`.

### Versions

Today `MIDEN_ASSEMBLY_VERSION` lives in `scripts/sync-masm-vocabulary.ts`.
Move it to `scripts/masm-versions.ts` and add `MIDEN_PROTOCOL_VERSION`
(`"0.19.0"`): the `miden-protocol` and `miden-standards` api-compile's
`miden-assemble` pins. The core library follows `MIDEN_ASSEMBLY_VERSION` (same
repository, same tag). Both sync scripts import them and keep their `--ref`
overrides (the library script takes `--vm-ref` and `--protocol-ref`).

### Loading

`library.json` must not land in the script page's chunk, let alone the entry.
`lib/masm/intelligence.ts` (new) holds the providers and is the only importer
of the JSON, through `import("@/lib/masm/library.json")`, started on the first
MASM editor mount and cached as a promise. The providers `await` it: Monaco
accepts promises from `provideCompletionItems` and `provideHover`, so the
first completion waits for the chunk instead of coming back empty. Build an
index once (module by path, children by parent path, modules by last
segment).

Check after `pnpm build` that the JSON is its own chunk and that no entry or
`AppShell` chunk references it (`vite-build.md`).

### Registration and per-model context

Providers are registered once per Monaco instance, in `registerMasm`, behind
its existing guard: `registerCompletionItemProvider(MASM_LANGUAGE_ID, …)` with
`triggerCharacters: [".", ":"]`, and `registerHoverProvider`. Registering per
editor would duplicate every suggestion, since standalone Monaco shares
providers across the page's editors (the same reason the shortcuts don't use
`addCommand`, `script-editor.md`).

A provider gets the model, not the script. The dependencies come from a
`WeakMap<Model, () => MasmModule-by-namespace>` in `lib/masm/intelligence.ts`,
which `Editor` fills on mount for the source file (next to
`registerSourceEditor`) with a getter reading the current state, so adding a
dependency is picked up without remounting. The open file's own parse is
cached per model on `model.getVersionId()`.

### Reading the cursor's context

`lib/masm/context.ts` (new, pure, unit-tested): from the line's text up to the
cursor, decide what is being typed. Nothing is offered after a `#` on the line
(comments) or inside a string.

| Text before the cursor                             | Offer                                                                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `use ` or `… from ` + a partial path               | Child modules of the typed prefix. Empty prefix: `miden` and the dependencies' namespaces.                                      |
| `use {` … with a `from <path>` later on the line   | The module's items of every kind.                                                                                               |
| `exec.`, `call.`, `procref.` + a name without `::` | Imported module aliases (inserting `alias::` and reopening the widget), procedures imported by name, the file's own procedures. |
| `exec.alias::` + a partial name                    | The procedures of the module the alias names (library, or dependency).                                                          |
| `exec.::` + a partial absolute path                | Child modules, then the last module's procedures.                                                                               |
| `push.` + an uppercase partial name                | Constants imported by name and the file's own.                                                                                  |
| Anything else                                      | Nothing (Monaco's word-based suggestions stay).                                                                                 |

An alias resolves through the file's imports (`use miden::standards::wallets::basic as basic_wallet`
→ `basic_wallet`; without `as`, the path's last segment). `syscall` gets
nothing: users don't write kernel calls.

A completion item carries: `label` (the name), `kind` (`Function`, `Module`,
`Constant`, `Struct`), `detail` (the signature, and `account procedure` /
`note script` / `transaction script` from the attributes), `documentation`
(the hover's Markdown), `insertText` (the name), and a `range` covering the
partial name only, so `exec.` and `alias::` stay. Don't filter by invocation
kind: only 491 docs name one, and `exec` of an `@account_procedure` is valid.

### Hover

Find the token under the cursor together with its path: for `basic_wallet::move_note_assets_to_account`,
hovering the second segment shows the procedure, the first the module. On a
`use` line every segment shows the module up to it. A bare name resolves to an
item imported by name, then to one of the file's own. Unknown names show
nothing, never an error: the compile reports those.

The content, as one Markdown string (`docToMarkdown` in `lib/masm/docs.ts`,
pure, unit-tested):

````md
```masm
pub proc get_map_item(slot_id: StorageSlotId, key: StorageMapKey) -> word
```

`miden::protocol::active_account` · [source](https://github.com/0xMiden/protocol/blob/v0.19.0/crates/miden-protocol/asm/protocol/src/active_account.masm#L271)

Gets a map item from the active account storage.

```
Inputs:  [slot_id_suffix, slot_id_prefix, KEY]
Outputs: [VALUE]
```

**Where:**

- slot_id_{suffix, prefix} are the suffix and prefix felts of …

**Panics if:**

- a slot with the provided slot ID does not exist in account storage.

**Invocation:** exec
````

- The docs aren't Markdown: their line breaks and alignment matter. Put
  stack lines (`Inputs:`, `Outputs:`, `Input:`, `Output:`, `Operand stack:`,
  `Advice stack:`, `Advice map:`, the lines under `Stack transition …:`) in a
  plain fenced block, keep `- ` lists as lists with their continuation lines
  joined, bold the section headers, escape the rest (`{`, `<`, `_`, `*`).
  Test it on the real docs: every doc in `library.json` must convert without
  throwing, and a handful are pinned as fixtures (`get_map_item`, one
  `miden::core::math::u64` procedure with `Stack transition`, one with
  `Advice map`).
- The `masm` fence is colored by Monaco, since the language is registered.
- When a signature names types (`StorageSlotId`), append their definitions
  when the name is unique among the library's types
  (`StorageSlotId = struct { suffix: felt, prefix: felt }`): it says how many
  felts a parameter takes, which is what users get wrong.
- A module's hover: its path, its doc if any, the count of procedures.
- A local or dependency item has no source link.

### Editor options

In `components/lib/editor.tsx`'s `options`: `acceptSuggestionOnEnter: "smart"`
(decision 2) and `suggest: { showWords: true }` left as is. The hover works in
read-only editors (built-ins, shared scripts) with no extra work; on a phone
the editor is read-only and touch doesn't hover, so nothing changes there.

## PR 1: extract the libraries

No user-visible change. Effort: about a day.

1. `scripts/masm-versions.ts`: `MIDEN_ASSEMBLY_VERSION` (moved),
   `MIDEN_PROTOCOL_VERSION`. Update `scripts/sync-masm-vocabulary.ts` to import
   it.
2. `lib/masm/module.ts` and `module.test.ts`: the parser above. Fixtures are
   short inline sources covering each rule: a doc above attributes above a
   `proc`; a signature over several lines; a module doc; `pub use` on one and
   several lines with `as`; `use` in its three forms; `mod` and `pub mod`; a
   private `proc` (kept with `public: false`); an attribute with a trailing
   comment; a blank line dropping a doc.
3. `lib/masm/library.ts` and `library.test.ts`: `MASM_LIBRARIES` (the table in
   "Where the libraries are", with repository, root, namespace, `internal`),
   `extractLibrary(read)` where `read(library, path)` returns a file's text or
   `undefined` (so tests pass an in-memory tree and the script passes a fetch),
   re-export resolution, `checkLibrary`. Test a three-module in-memory tree
   with a private module, an internal library and a chained re-export.
4. `scripts/sync-masm-library.ts`: fetches from
   `https://raw.githubusercontent.com/<repo>/<ref>/<path>` (a 404 is
   `undefined`, anything else non-OK throws), limits itself to about 8
   requests at a time, writes or `--check`s `lib/masm/library.json`. Same
   messages and exit codes as the vocabulary script.
5. `package.json`: `masm:sync` and `masm:check` run both scripts
   (`node scripts/sync-masm-vocabulary.ts && node scripts/sync-masm-library.ts`,
   and with `--check`). Run `pnpm masm:sync`, commit `library.json`. Its
   counts should match the spike's table; if they don't, find out why before
   going on.
6. A unit test that the playground's own MASM resolves in `library.json`:
   for each `apps/api/templates/*.masm`, every `use miden::…` path is a
   module and every `exec.` / `call.` through such an import names one of its
   procedures (the tutorial-code tests already read `apps/api/templates`).
   This is the test that catches a version pin left behind after an SDK bump.
7. `apps/api/scripts/check-masm-library.ts` and `pnpm masm:verify` in
   `apps/api`: the spike's proof, kept. It generates one `account-component`
   source per library that imports every module (`use <path> as mN`) and
   `procref`s every procedure (`procref.mN::name dropw`), plus the constants
   and types imported by name with unique aliases, compiles each through the
   local API like `check-templates.ts` does (owner token, create, compile,
   delete), and fails on a build error. Not in CI (it needs api-compile); run
   on each bump. If the API refuses the largest source, split it per module.
8. `.github/workflows/drift.yml`: add `apps/web/scripts/**` to the paths (or
   the two new files), update the header comment. The step already runs
   `masm:check`.
9. Docs: `docs/claude/masm-highlighting.md` gains the library sync (what it
   extracts, the two version constants, `masm:verify`, what `checkLibrary`
   failing means); `docs/claude/upgrading-miden.md`'s bump step names
   `scripts/masm-versions.ts` and both versions, read from api-compile's
   `Cargo.lock`. Format with `pnpm exec oxfmt <files>`.

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test` in `apps/web`;
`pnpm masm:check`; `pnpm masm:verify` against the local API (web on 3000 isn't
needed, the API on 3001 and api-compile are).

## PR 2: completions and hover for procedures and modules

The feature. Effort: two to three days.

1. `lib/masm/context.ts` and its tests: the table in "Reading the cursor's
   context", as a function from the line's text before the cursor to a tagged
   union; and the path-under-cursor function the hover uses. Test every row,
   plus: after a `#`, inside a string, `exec.` at a line's start and after
   other instructions on the line (`push.1 exec.foo::`), a quoted procedure
   name.
2. `lib/masm/docs.ts` and its tests: `docToMarkdown`, the hover's assembly.
3. `lib/masm/intelligence.ts`: the lazy load, the index, the model context
   map, the two providers. Keep Monaco types to this file and `language.ts`.
4. `lib/masm/language.ts`: `registerMasm` registers the providers.
5. `components/lib/editor.tsx`: the dependency getter on mount for the source
   file, the option from decision 2. Read the dependencies the way the page
   already does (`Script.dependencies`, then the scripts in state by name).
6. `e2e/script-masm-intelligence.spec.ts`, with `createCounterScript` from
   `e2e/editor.ts` (needs the API on 3001):
   - put the cursor after `exec.active_account::` on a new line (set the
     model's value through `window.monaco`, as `script-masm.spec.ts` reads
     it), run `editor.action.triggerSuggest`, expect `get_map_item` and
     `get_id` rows in `.suggest-widget`, accept one, expect the text;
   - `use miden::protocol::` offers `active_account`;
   - hover `get_map_item` (`editor.action.showHover` at its position): the
     widget shows `Inputs:` and the source link's `href` has the tag;
   - a built-in's page (`/scripts/auth-no-auth`, read-only) shows a hover;
   - Enter after a complete word with the widget open ends the line.
     Scope locators to the visible editor: the hidden source editor stays in
     the DOM (`script-editor.md`).
7. Tutorial copy: grep `components/tutorials` for steps that tell the user to
   type code and read them with the widget in mind. No change expected.
8. Docs: `docs/claude/script-editor.md` (a bullet: what completes, where the
   data comes from, providers registered once, the model context map),
   `masm-highlighting.md`. `spec/editor-console-improvements.md`: item 8 done
   with the PR number.

Checks: lint, typecheck, unit tests; the new spec and `script-masm`,
`script-diagnostics`, `script-explorer`, `script-shortcuts` locally; tutorials
6, 7 and 8 (`script-editor.md`'s rule); `pnpm build`, then the chunk check in
"Loading"; `e2e/mobile` for the script page (`mobile-small` included): the
hover and suggest widgets must not widen the page.

By hand, in the counter template: type `exec.native_account::` and pick
`set_map_item`; hover `truncate_stack`; add `use miden::standards::` and walk
down to `wallets::basic`; in a note script with the counter as a dependency,
`call.counter_account::` offers `increment_count` with the template's own doc.

## PR 3: instructions and attributes

Effort: one to two days. Independent of PR 2's review, built on its files.

1. Extend the vocabulary sync (or add `lib/masm/instructions.ts` next to it):
   fetch `docs/src/user_docs/assembly/instruction_reference.md` at the
   miden-vm tag and extract, per instruction of `vocabulary.json`, its stack
   input, stack output, cycles and note. Table rows have 4 to 6 columns by
   section, and a first cell can hold several spellings separated by
   `<br />` (`lte`, `lte.b`): map each spelling to the vocabulary by its
   prefix before an immediate. Write the result into `vocabulary.json` under
   a new key (`instructionDocs`), so one file and one check cover it.
   `checkVocabulary` requires docs for at least 100 instructions and for
   `dup`, `swap`, `movup`, `mem_load`, `add`, `assert`. Instructions without
   a row get no hover, and the sync prints their list.
2. Hover on an instruction: the spelling, `[b, a, ...] → [c, ...]`, the
   cycles, the note under decision 4.
3. Completion at an instruction position (the table's last row, which PR 2
   left to word-based suggestions): the vocabulary's instructions and block
   keywords with the same documentation.
4. After `@` at a line's start: `@account_procedure`, `@note_script`,
   `@transaction_script`, `@auth_script`, `@locals(n)`, each with one line
   saying what the playground does with it (`lib/utils/procedure-attributes.ts`
   has the list the app reads).
5. e2e: one step each in the PR 2 spec. Docs: `masm-highlighting.md`.

## PR 4: snippets and auto-import (not scheduled)

Effort: one to two days. Not to be started with PRs 1 to 3 (decision 7): the
maintainer schedules it later. Kept here so the earlier PRs leave room for it.

- **Auto-import.** `exec.active_account::` in a file that doesn't import
  `active_account`: offer the procedures of every library module whose last
  segment is `active_account`, each with an `additionalTextEdits` that adds
  `use <path>` after the file's last `use` line (or at the top). When two
  modules share the segment (`miden::standards::note` and
  `miden::protocol::note`), the item's detail names the path.
- **Snippets** (decision 5), as completion items of kind `Snippet` at a line's
  start. Their bodies live in one file, and a unit test wraps each in a
  minimal source for `pnpm templates:check` or `masm:verify` to compile.

## Not in this plan

- A language server, miden-lsp in WASM, or the assembler in the browser.
  Diagnostics still come from a compile.
- Go to definition, find references, rename. The hover's source link stands
  in for the first.
- Signature help: MASM calls have no argument list to anchor it to. The
  stack line in the hover and the completion's documentation carry it.
- Stack-depth tracking ("the stack at this line"). It would need the
  assembler's types and real analysis.
- The kernel's procedures and the standard components' sources.
- Completions inside the tutorials' step text or the Simulate tab's inputs.

## Risks and gotchas

- **A version pin left behind.** The JSON documents one version, api-compile
  assembles with another: completions offer a renamed procedure. Guards: the
  upgrade guide's step, the templates test (PR 1 step 6), `masm:verify`
  (step 7). The drift workflow only says the file matches its own pin.
- **Upstream changes shape.** A new re-export form (`pub use path::name`), a
  module declared another way: `checkLibrary` fails the sync, and the fix is
  in `module.ts` with a test, as for `checkVocabulary`.
- **The protocol repository was renamed once** (miden-base → protocol). The
  repository names are constants in `library.ts`; raw URLs don't follow
  redirects for a renamed repository reliably, so a 404 on a root is an error
  that names the URL.
- **Providers registered twice** show every suggestion twice: keep the
  registration inside `registerMasm`'s guard, and assert a single
  `get_map_item` row in the e2e.
- **The hidden editor.** The source's editor stays mounted behind other tabs:
  per-model state must be keyed by model, never "the current editor".
- **Docs with odd shapes.** 53 documented procedures don't describe the
  stack, and `miden::core` uses the older section names. `docToMarkdown`
  must degrade to plain paragraphs, never throw.
- **Bundle.** A static import of `library.json` anywhere pulls 537 KB into
  that chunk. Only `intelligence.ts` imports it, dynamically.
