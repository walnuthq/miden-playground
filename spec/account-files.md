# Account files and project folders: export and import

Status: plan, nothing implemented. Written 2026-11-19, run against production
on 2026-11-23 (SDK 0.18.0, Rust scripts), rewritten 2026-11-29 at `39380821`
for MASM scripts and SDK 0.18.2. The rewrite re-read the code and the
installed types, and ran one thing through the CLI: `miden-client` 0.18.2
reads a package api-compile's assembler built (see "What was checked, and
when").

It starts with the "cheaper first step" of `spec/project-export.md`
(per-account downloads), then scopes the project folder built on it (PRs 3 and
4), which replaces that spec's "Proposed shape" for a first version. Read that
spec first: it has what the formats carry. "Do we need this?" below argues what
to build and what to leave.

All paths below are under `apps/web` unless they start with `spec/`, `docs/`
or `apps/api`.

## What the move to MASM changed

The account (`.mac`) and note (`.mno`) parts are untouched: those files hold
code as MAST, whatever language it was written in. What changed is everything
around a script.

- **A script is two files.** `miden-project.toml` and one `.masm` module
  (`counter-account` is `counter_account.masm`, `apps/api/lib/source-file.ts`).
  "Export script" zips those: at the zip's root for a script without
  dependencies, in `<name>/` next to each dependency's directory for one with
  (`exportFiles`, `apps/api/lib/package-files.ts`). No `Cargo.toml`, no
  `src/lib.rs`, no lockfile, no `rust-toolchain.toml`.
- **Nothing is compiled locally any more, and nothing released can.** The
  earlier plan built the exported script with `cargo miden build` (5 minutes
  cold) to get the `.masp` the CLI's `call` needs. `cargo-miden` is gone, and
  no released tool assembles a `miden-project.toml` project against the
  protocol and standards libraries: midenup's 0.18.0 channel ships
  `miden-client`, `miden-vm` (whose `bundle` builds a library against the core
  library only), `miden-format` and `miden-registry`, and no `cargo-miden` or
  `midenc`. The one tool that does it is the verifier's `miden-assemble`
  (`apps/api-compile/crates` in miden-source-code-verification), which is not
  published.
- **So the export carries the package.** The playground already holds the
  `.masp` api-compile built for each script (`Script.masp`, base64). Putting
  it in the export removes the local build from every flow below: the CLI
  reads it as is. This is decision 10, and the main change to PR 3.
- **Every script has its source.** The tutorials' embedded packages, which
  had none, went with the Rust pipeline. Only the built-in scripts
  (`lib/types/default-scripts`) have no project to export: they are assembled
  in the browser from MASM and have no package (`assembledFromMasm`,
  `lib/utils/script.ts`).
- **"Import Project" takes MASM only.** `findPackages`
  (`lib/utils/project-files.ts`) finds a package by its `miden-project.toml`
  whose `[lib] path` names a `.masm` file, and a directory with a `Cargo.toml`
  is refused as a Rust project. A hand-made or agent-made local project is
  MASM and imports as is.
- **Storage has no schema outside our own content.** A script imported from a
  folder gets the slot names its source declares and no types
  (`metadata.slotNames`); only templates and examples carry a hand-written
  schema. An imported account's Components tab is unaffected (it matches by
  code), but the forms of a re-imported script are raw unless it is still the
  template byte for byte (`spec/remove-rust.md`, decision 3).

## Why

Accounts only come into the playground, and only by address:
`components/accounts/import-account-dialog.tsx` ("Import account by address.")
calls `importAccountByAddress` (`hooks/use-accounts.ts:164`), which fetches a
public account from the node. A private account, or an account whose keys the
playground holds, can't leave it or come back. Scripts already do both
(`GET /scripts/:id/export`, the Import project dialog).

An account file (`.mac`) is the format the CLI and every Miden client read:
the account (code, storage, vault, nonce, seed while new) plus the secret keys
the keystore holds for it. With export and import, a user can continue a
playground account with the CLI, move it between browsers, or bring a CLI
account in to inspect it.

## Do we need this?

What exists already, and what it leaves uncovered:

| Need                                         | Covered today by                           | Gap                                                         |
| -------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------- |
| Come back to a project later, same browser   | Projects (save, open), resumable tutorials | none                                                        |
| Give someone a script                        | Share link and Fork, Export script         | none                                                        |
| Give someone a whole setup, online           | Project links (`spec/project-links.md`)    | none for public accounts; private ones and keys stay out    |
| Bring a public account into a sandbox        | Import account by address                  | none: the 2026-11-23 pass did everything below by address   |
| Bring a private account, or one with keys    | nothing                                    | account files (PR 1)                                        |
| Continue a project with the local toolchain  | Export script, one script at a time        | accounts, the packages, and one download for the lot (PR 3) |
| Hand someone a whole setup as files          | nothing                                    | project folder (PRs 3 and 4)                                |
| Move a project to another browser or machine | nothing                                    | project folder, with losses; a snapshot file does it whole  |

Against building it:

- **Account files matter less than they look.** A Testnet or Mainnet sandbox
  can't create a wallet with local keys, Bread and Para never hand theirs
  over, and Guardian wallets restore through Guardian. What a sandbox holds is
  mostly No Auth accounts it deployed, and the public ones come back by
  address. The file only adds private accounts, accounts not on chain yet, the
  tutorials' wallets and accounts made with the CLI.
- **A network reset voids every file.** Testnet resets, and Partner Mainnet
  will before public mainnet. An export is not a backup that outlives one.
- **Keys end up unencrypted in a downloads folder**, and on Mainnet they are
  worth money.
- **The CLI is a thin destination today.** It can't submit a procedure call;
  the e2e below needs a wallet-made note to move the counter. A Rust or Node
  client has no such limit, but that user can also import by id.
- **The local toolchain got thinner with MASM.** There is no local build
  step left to hand over: a user edits the `.masm`, and the only thing that
  assembles it against the protocol libraries is the playground (or the
  verifier). "Continue locally" now means "run and read it with the CLI", and
  "edit it" means coming back.
- **For playground to playground, a folder is the wrong format.** It loses the
  notes, the transaction history, the example or tutorial it came from, and
  every script is recompiled under a new id. Downloading the saved project's
  snapshot (state and store, the thing Projects already writes and reads)
  would carry all of it for a fraction of the work. It only can't leave the
  playground, an older SDK refuses it, and it rests on `exportStore` and
  `importStore`, which SDK 0.18.1 deprecated (they still work).
- **Project links took the "hand someone a setup" case** for everything
  public, with no file at all.
- **No evidence of demand.** Nothing measures it. `save_project`,
  `import_scripts` and `share_project` are already counted
  (`lib/analytics-events.ts`): look at them first. If few people save
  projects or import a folder, fewer will export one.

For it:

- **It is the only way work leaves the playground whole.** "Prototype here,
  continue with the CLI or a client" is a story the playground can't tell
  today: scripts leave one zip at a time, without their package, and accounts
  not at all.
- **A folder is readable, diffable and versionable**, and doesn't depend on
  the SDK's store format: it survives an SDK bump or rollback that a snapshot
  doesn't.
- **It is cheaper than it was.** Scripts hold their two files and their
  package in the app state, and "Import Project" already scans a folder for
  packages. PR 3 is a zip built in the browser; PR 4 teaches that dialog to
  pick up `.mac` files. The slowest and most fragile part of the old plan,
  the cargo build and its cache, is gone.

Recommendation: unchanged in shape, weaker in urgency. Build it if "continue
with the CLI" is a goal for the playground, and say so in the UI ("Export for
the Miden CLI"), not as a backup. Then PR 1, PR 3 and PR 4 in that order, each
small; PR 2 only on request. Count `export_project` and `import_project` from
the first release (appended to the allowlist, no names or ids) and stop after
PR 3 if nobody exports. If the goal is moving projects between browsers, don't
build PRs 3 and 4: ship the snapshot download instead (decision 6).

### The other direction: local project in, link out

Write a project locally, import it, and share it from the playground. This
became `spec/project-links.md`, shipped as #870 to #873 on 2026-11-23, where
the terminal upload was run against production. Since the switch the local
project is a MASM one. Account files add nothing there: what a reader can use
is a public account, by address; a private account's file shares its state and
a keyed one gives the keys away.

## What the SDK gives (0.18.2, read in the installed types)

- `client.exportAccountFile(accountId: AccountId): Promise<AccountFile>` on
  the `WasmWebClient` that `useMiden()` returns (`miden_client_web.d.ts`).
  There is no React hook for it.
- `AccountFile`: `serialize(): Uint8Array`, `static deserialize(bytes)`,
  `accountId()`, `account()`, `authSecretKeyCount()`. The types say `number`
  for the count; the Node build returned a `bigint` (`0n`) on 0.18.0. Wrap it
  in `Number()`.
- `useImportAccount()` from `@miden-sdk/react`, already used in
  `hooks/use-accounts.ts:58`, takes
  `{ type: "file", file: AccountFile | Uint8Array | ArrayBuffer }` besides
  `{ type: "id" }`, and resolves to the imported `Account`.
- New in 0.18.1, not needed by the plan but next to it:
  `WebClient.importWatchedAccountById` (a watch-only import), and
  `Package`-based compiles (`compile.component({ package })`, 0.18.2), which
  is how a Node client turns an exported `.masp` into a component.

Confirm the names against `node_modules/@miden-sdk/*/dist/**/*.d.ts` again
before writing code if the SDK has moved; if a name differs, use the installed
one and say so in the PR.

## What was checked, and when

### 2026-11-23, against production (SDK 0.18.0, `miden-client` 0.18.2)

The account rows stand: an account file doesn't depend on the script
language. The script rows were run on the Rust counter and are history.

| Step                                                                   | Result                                                                                                       | Since MASM                                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `accounts.export(id).serialize()` on the counter (SDK, Node)           | 9.5 KB file, 0 keys (the counter is a No Auth account)                                                       | stands; the size differs                            |
| `miden-client import` of that file                                     | "Successfully imported account", listed `Tracked`, nonce 1, set as default                                   | stands                                              |
| `cargo miden build --release --locked` in the unzipped export          | `counter-account.masp`, about 5 minutes cold                                                                 | gone: the export carries the package (decision 10)  |
| `miden-client call <id>:increment_count -p <masp>`                     | `Result: 1`, the `count_map` change, `New account nonce: 2`. Nothing submitted                               | re-run 2026-11-29, below                            |
| New sandbox, the account imported by address                           | Components lists `counter-account` (verified already), Basic Wallet, No Auth                                 | to re-run: the registry's Rust records were deleted |
| Verify account component with the unzipped export                      | "Account Component verified.", the dialog closes                                                             | to re-run with the MASM export                      |
| Invoke `increment_count` there, Submit                                 | "Transaction submitted.", `get_count` goes 0 to 1                                                            | covered by `e2e/example-counter-contract.spec.ts`   |
| The nonce 1 file imported after the account reached nonce 2            | stays at nonce 1 through later syncs when the client had synced before; `importAccount` by id brings it to 2 | stands                                              |
| The same file imported twice                                           | "failed to import account: account with id 0x… is already being tracked"                                     | stands                                              |
| Four arbitrary bytes given to `AccountFile.deserialize`                | "account file deserialization failed: failed to decode the account file: …"                                  | stands                                              |
| A second counter; Bread creates a public `increment-note` for it       | committed in about a minute, listed as the counter's consumable note                                         | stands (the note is MASM now)                       |
| That counter's file imported in the CLI, `sync`, `notes -l consumable` | the note is there, `Consumable` by the counter (the import tracks the account's tag)                         | stands                                              |
| `miden-client consume-notes --force <note id>`                         | proved locally and submitted in 2.5 s, committed two blocks later; `call …:get_count` then gives `Result: 1` | re-run 2026-11-29, below                            |
| New sandbox, that counter imported by address, `increment_count`       | `get_count` goes 1 to 2                                                                                      | stands                                              |

What that pass settled, still true:

- **`miden-client call` never submits.** It runs the procedure locally and
  prints the result and the state delta. The stock CLI submits only its
  built-in transactions (`mint`, `transfer`, `swap`, `consume-notes`).
- **A note is how the CLI increments the counter.** The example ships
  `increment-note`, whose script calls `increment_count`. The CLI can't create
  it, but it consumes one that the playground created: the Create Note dialog
  sends it from the connected wallet, so the e2e needs Bread, as the Miden
  Bank spec does.
- **A No Auth account needs no key.** The counter's file has none and both the
  CLI and the playground act on it.
- **A file can be older than the account.** See decision 4.

### 2026-11-29 (SDK 0.18.2)

Read:

- The SDK names above, in the installed 0.18.2 types.
- Every code reference in this plan, at `39380821`.
- The export route and its layout, and the manifest the API generates
  (`apps/api/lib/toml.ts`): `miden-core` and `miden-protocol` as `"*"`,
  `miden-standards` when the source uses it, dependencies by
  `path = "../<name>"`.
- midenup's manifest at `131e27a` and `miden-vm`'s CLI at v0.36.5, for "which
  released tool assembles a project": none.

Run, with `miden-client` 0.18.2 (midenup 1.3.0, channel 0.18.0) in a throwaway
local store on Testnet:

| Step                                                                                             | Result                                                                                                    |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| The counter template as a project, assembled by the verifier's `miden-assemble` (0.36.5, 0.18.0) | a 396 KB dev package, what api-compile gives the playground                                               |
| `miden-client call <tutorial counter>:get_count --package counter-account.masp`, no account yet  | the package is read (`Signature: get_count() -> felt`), then refused: the call needs a local account      |
| The same after `miden-client new-wallet`                                                         | `Result: 13felt`. The counter isn't tracked: its state is read from the network and the call is read-only |
| `call …:increment_count -p …` on the untracked counter                                           | fails with "the active account is not native", as a write on an account read from the network should      |

So decision 10 holds: the CLI reads api-compile's dev package as is, and no
release build is needed. Two things the run adds. A reader with the package
and the address can `call` a public account's read-only procedures without
importing anything, given any local wallet. And a call that changes state
needs the account tracked, which is what the `.mac` is for. The counter was
the tutorials' MASM one on Testnet (`0xb2986df5e0aeee116642cf025a2641`).

Then the two CLI steps the 2026-11-23 pass had run on Rust, on a counter of
their own. Setup, with the SDK's Node build on Testnet: a public No Auth
counter built from the assembled `counter-account` package (basic wallet, No
Auth, the component), funded from the faucet, incremented once so it exists
on chain; a throwaway wallet, funded, sending one public `increment-note`
built from the assembled note package; `accounts.export(counter)`.

| Step                                                 | Result                                                                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `accounts.export(id).serialize()` (SDK 0.18.2, Node) | 1.5 KB file, 0 keys, the account at nonce 2                                                                                    |
| `miden-client import counter-contract.mac`, `sync`   | "Successfully imported account", listed `Tracked`, public, nonce 2, set as default                                             |
| `call <id>:get_count -p counter-account.masp`        | `Result: 1felt`                                                                                                                |
| `call <id>:increment_count -p counter-account.masp`  | `Result: 2felt`, the `count_map` change (key 1, value 2), the fee leaving the vault, `New account nonce: 3`. Nothing submitted |
| `notes -l consumable`                                | the note, `Consumable` by the counter                                                                                          |
| `consume-notes --force <note id>`                    | proved locally and submitted in 3 s: "Successfully created transaction.", committed by the next `sync`                         |
| `call <id>:get_count` after it, and `account -l`     | `Result: 2felt`, nonce 3: the MASM note's own check (the count went up by one) passed on chain                                 |

What this run adds to the plan:

- **Testnet charges fees, and the account pays them.** An unfunded counter
  can't run its first transaction ("failed to remove the fungible asset from
  the vault…"), in the SDK or the CLI. Each transaction above cost about
  0.0003 USDCX. The e2e's counter must hold the fee asset before the CLI
  consumes the note: check what `launchExample` leaves in its vault, and fund
  it in the spec if that is nothing.
- **The counter needs the basic wallet component to be funded at all**: the
  faucet's P2ID note calls `receive_asset`. The playground's deploy adds it;
  a counter built with `accounts.create({ components })` alone can't take the
  note.
- **`accounts.fundAccount` doesn't work on Testnet in 0.18.2**: it refuses the
  faucet because the faucet's metadata names its funding service account, not
  the fee asset's faucet. The setup made the faucet request by hand, as
  `lib/miden-faucet.ts` does. Recorded as S16 in
  `spec/upstream-sdk-issues.md`.
- **The CLI prints its results with the type**, `Result: 1felt`: the e2e's
  expectations below are written that way. It also logs a `WARN … expected
  HASHLESS input` line each time it loads the package, which is harmless and
  goes to the same stream.
- A Node store's `storeName` is a name under `~/.miden/stores`, not a path.

Not checked:

- The browser's own `exportAccountFile`, a file with keys, and the dialogs:
  nothing is implemented.

## Decisions for the maintainer

1. **Secret keys.** The file holds the account's keys in the clear when the
   playground has them. Recommended: always export what the SDK exports, behind
   a confirmation that states the key count. No "without keys" option in the
   first version (the CLI has `--no-keys`; add it if asked).
2. **Signing with an imported account.** Outside tutorials and MockChain the
   UI only lets a connected wallet, a No Auth account or a multisig act
   (`isAuthorized`, `hooks/use-accounts.ts:84`). An imported No Auth account
   already passes: `wasmAccountToAccount` matches `auth-no-auth` among the
   workspace's default scripts. An account imported with its keys can sign,
   but nothing would offer it. Recommended: PR 2 below, a `localKeys` flag on
   the account that `isAuthorized` accepts. Without it, a keyed account is
   watch-only in the UI, which is a valid smaller first version. Such accounts
   come from the tutorials' wallets and from the CLI: a Testnet sandbox can't
   create a wallet with local keys.
3. **Mainnet.** Exporting a mainnet account's keys is exporting real funds.
   Recommended: allowed, with the same confirmation plus one line saying so.
4. **Files older than the account.** The client only learns of account
   changes in the blocks it syncs after the import. A sandbox's client has
   synced by the time the dialog opens, so a file exported before the
   account's last transaction stays at its old nonce, and its next transaction
   fails. Recommended: after importing a file for a public account, import the
   account by id as well, which overwrites the state with the node's; ignore
   the failure for an account that isn't on chain yet. A private account has
   no such fallback: say in the dialog that the file must be its latest
   export.
5. **MockChain.** The `mmck` sandbox hides "Import account" already
   (`components/accounts/create-account-dropdown-menu.tsx:60`), and an account
   exported from it has no chain to continue on. Recommended: no "Export
   account" item on `mmck` either.
6. **Folder or snapshot.** A project folder serves the CLI and other clients;
   a snapshot file serves another browser. Recommended: the folder, per "Do
   we need this?", and no snapshot in it for now. `spec/project-export.md`
   proposed adding `playground/state.json` and `store.json` to the archive as
   a phase 2: still possible later, the folder leaves room for it. Weigh the
   store dump's deprecation (SDK 0.18.1) before building anything new on it.
7. **Import merges.** "Import Project" adds scripts to the current workspace
   today. Recommended: accounts too, into the current sandbox. A user who
   wants a clean one starts a new sandbox first. Replacing the workspace
   would need the switch machinery of saved projects
   (`docs/claude/saved-projects.md`) for no gain.
8. **Notes.** They can be exported: the SDK writes note files (`.mno`,
   `exportNoteFile`, `NoteFile.fromInputNote`; round trip to the CLI verified
   on 0.17.8 in `spec/project-export.md`), and the playground already imports
   them. Only the playground's "Export note" is a stub. Recommended: leave
   them out of PRs 3 and 4, and name the consequence in the export dialog: an
   unconsumed private note stays behind. Public notes come back by sync.
   Adding `notes/*.mno` later changes neither the layout nor the manifest.
9. **Zip in, folder in.** The export is one zip; the import dialog takes a
   folder (`webkitdirectory`), so the user unzips first. Recommended: keep it
   that way in PR 4, and reading a zip in the dialog can follow.
10. **The package in the export** (new, 2026-11-29). Without it an exported
    script can't be run by name outside the playground, since nothing local
    assembles it. Recommended: each script's directory in the project folder
    holds `<name>.masp` next to its two source files, the bytes api-compile
    built and the registry would verify. A script that never compiled, or
    whose last compile failed, is exported without one and listed as such.
    Whether "Export script" (the API's zip) should carry it too is a smaller
    question: recommended yes, for the same reason, as a follow-up to PR 3.
    Costs: size (a dev package holds its debug info: the counter's is about
    400 KB, one linking the standards library about 700 KB, before the zip's
    compression), and a stale package if the user edits the `.masm` locally
    and expects the `.masp` to follow. Say the second in the README.
11. **The import ignores the package** (new). On import the playground
    recompiles from the source, as it does today, and never takes a `.masp`
    from a folder: a package that doesn't match its source would deploy code
    nobody can read. `findPackages` already skips everything but the manifest
    and the module.

## PR 1: export and import

### Export

- `lib/web-client.ts`: `clientExportAccountFile({ client, accountId })`
  returning `{ bytes: Uint8Array, keyCount: number }`. Match the neighbouring
  helpers (`clientImportNoteFile`, line 571).
- A small download helper, `lib/utils/download.ts`:
  `downloadBytes(bytes, fileName)` with a `Blob`, `URL.createObjectURL`, a
  temporary `<a download>` and `revokeObjectURL`. There is none today (the
  script export is a plain link, `components/scripts/columns.tsx:37`).
- `components/accounts/columns.tsx`, `AccountActionsCell`: an
  "Export account" item, shown for every account except on `mmck`, so the
  cell no longer returns `null` when the three existing conditions are false
  (line 40). Same item in the account page's header menu if it has one; if
  not, the table is enough.
- On click: export, then
  - `keyCount > 0`: an alert dialog (stock `alert-dialog`, as
    `components/scripts/delete-script-alert-dialog.tsx` uses it): "This file
    holds N secret key(s) for <name>, unencrypted. Anyone who has it controls
    the account." plus, on `mm`, "This is a Mainnet account: it can hold real
    funds." Download on confirm.
  - `keyCount === 0`: download directly, with a toast. For an account whose
    components include `auth-no-auth`: "<name> exported. It needs no key."
    For any other (Para, Bread, an account imported by address): "<name>
    exported without its keys: another client can track it, not sign for it."
- File name: `<account name>.mac` with the name lower-cased and every run of
  characters outside `a-z0-9` turned into one `-`, falling back to the account
  id when nothing is left. `lib/utils/case.ts` went with the Rust pipeline, so
  this is a new three-line helper next to the download one. Bytes never leave
  the browser: no API call.
- The dialog's open state follows the existing dialogs: check how
  `OPEN_CREATE_WALLET_DIALOG` is wired in
  `components/global-context/reducer/account.ts` and do the same, or keep it
  local to the cell if that is simpler and the menu doesn't unmount it.

### Import

- `components/accounts/import-account-dialog.tsx`: in the non-multisig mode,
  a second way in. A file input "Account file (.mac)", `accept=".mac"`,
  following `components/notes/import-note-dialog.tsx` (`readFileAsArrayBuffer`,
  `lib/utils/script.ts:204`). With a file chosen, the address field is neither
  required nor sent. Description becomes "Import an account by address, or
  from an account file."
- `hooks/use-accounts.ts`: `importAccountFromFile({ name, bytes })`, next to
  `importAccountByAddress` and shaped like it:
  `importAccount({ type: "file", file: bytes })`, then, for a public account,
  `importAccount({ type: "id", accountId })` in a `try` (decision 4), then
  `wasmAccountToAccount` on the newer of the two with `workspace: { scripts }`,
  then `IMPORT_ACCOUNT`.
- Check once, with a wallet that has a key, that the import by id leaves the
  key in the keystore (export again, expect the same key count). STOP and
  report if it drops it: decision 4 then needs another way.
- Errors as toasts, in the dialog's existing `catch`. The SDK's messages,
  from the 2026-11-23 pass: "…is already being tracked" becomes "This account
  is already in the sandbox."; "account file deserialization failed…" becomes
  "This isn't an account file."; anything else is shown as is.
- The file has no network in it. An account from another network imports and
  then never syncs. Say it in the dialog ("The account must exist on
  <network name>, or be new. For a private account, use its latest export.")
  rather than trying to detect it.
- The dialog's "Import account" menu entry keeps its name, so the tutorials
  that quote it stay right (tutorial 6 step 4, tutorial 12 step 7). Both
  describe filling the address: read them next to the new dialog.

### Not touched

- The multisig restore mode of the dialog, `importConnectedWallet`, and the
  TODO at `hooks/use-accounts.ts:249` (the Bread fallback assuming a guarded
  multisig): separate problem.
- `apps/api`: nothing. `packages/ui/src/components`: never edited.

## PR 2: accounts imported with keys can sign (if decision 2 is yes)

- `lib/types/account.ts`: optional `localKeys?: boolean` on `Account`. Set by
  `importAccountFromFile` when
  `Number(AccountFile.deserialize(bytes).authSecretKeyCount()) > 0`. Optional,
  so saved projects and persisted state need no migration
  (`docs/claude/saved-projects.md`; check `lib/utils/state.ts`'s deserializer
  leaves unknown optional fields alone).
- `isAuthorized` (`hooks/use-accounts.ts:84`): `|| !!targetAccount.localKeys`.
  It gates `components/note/note.tsx`, `components/notes/columns.tsx` and
  `components/account/account-notes-table.tsx`. `components/accounts/columns.tsx`
  (`showConsumeSend`) and `components/account/account.tsx`
  (`showCreateTransactionButton`) have their own conditions, on
  `isConnectedWallet` and the auth components: decide per place and list them
  in the PR.
- STOP and report if a transaction from such an account fails to sign: the
  keystore the import fills and the one `execute` reads may differ (Para's
  client shares the store, see `importParaWallet` in `hooks/use-accounts.ts`),
  and a connected wallet's signer may take precedence over the local keys.

## PR 3: export a project

One download holding what PR 1 and "Export script" give separately, plus the
packages.

```
<project name>/
  README.md                 the network, the SDK version, the commands below
  miden-playground.json     manifest, see below
  accounts/<name>.mac       one per account, as PR 1 names and builds them
  scripts/<name>/
    miden-project.toml      as the API generated it
    <name_snake>.masm       the source
    <name>.masp             the package api-compile built (decision 10)
```

- Entry: "Export…" in the Projects submenu
  (`components/lib/project-switcher.tsx`), for the open workspace only,
  disabled during a switch like Save. Not on `mmck` (decision 5), not in a
  tutorial. A saved project that isn't open would need its store loaded: open
  it first.
- Built in the browser: the keys must never reach the API. Scripts come from
  the app state (`Script.files` for the two source files, `Script.masp` for
  the package, base64), not from `GET /scripts/:id/export`. The web app adds
  `fflate` (the API has 0.8.3), imported lazily in the export path so the
  shell's module graph doesn't grow.
- Left out, and listed in the dialog: built-in scripts (no project, no
  package), the network's faucet entry, the keys of Para and Bread accounts,
  and the package of a script that isn't compiled.
- Packages always sit side by side under `scripts/`, so a dependency's
  `path = "../<name>"` resolves as it does in the API's build (`buildFiles`,
  `apps/api/lib/package-files.ts`): the layout "Export script" uses for a
  script with dependencies, used here for every script. Port it to a web-side
  helper with a unit test against the API's cases
  (`apps/api/lib/package-files.test.ts`). The folder is then also what
  `miden verify --project-path <folder>/scripts --entrypoint <name>` uploads
  (`miden-verify` 0.8.0 takes every `miden-project.toml` and `*.masm` under
  the path).
- `miden-playground.json`: `{ version: 1, name, networkId, sdkVersion,
  exportedAt, accounts: [{ file, name, id, address, keyCount }], scripts:
  [{ directory, name, type, package }] }`, `package` being the `.masp`'s file
  name or `null`. No key, no token, nothing the files don't already say
  except names and the network.
- The confirmation of PR 1, once for the archive: the total key count, the
  accounts exported without keys, the Mainnet line on `mm`, and the note
  sentence of decision 8.
- README, generated: `miden-client init --local --network <network>`,
  `miden-client import accounts/*.mac`, `miden-client sync`, and `miden-client
  call <account id>:<procedure> --package scripts/<name>/<name>.masp` for an
  account component. It names the CLI line the export was made for (the SDK's
  minor), says that `call` runs locally and submits nothing, and that the
  `.masp` is the build of the `.masm` as exported: after an edit, import the
  folder back into the playground to rebuild it. No build command: there is
  none to give.

## PR 4: import a project folder

- `components/scripts/import-project-dialog.tsx` already takes a folder and
  lists the packages it finds (`findPackages`, `lib/utils/project-files.ts`).
  It also lists the `.mac` files under the folder, skipping the same
  directories (`target`, `node_modules`, hidden ones), and the manifest when
  there is one: "Found 2 projects and 1 account file." `.masp` files are
  ignored (decision 11).
- A folder without a manifest still imports: account names come from the file
  names, and nothing checks the network. That keeps a hand-made folder, or a
  local project with a `.mac` dropped in, importable.
- With a manifest whose `networkId` isn't the sandbox's: scripts import,
  accounts are refused with one message naming both networks.
- Order: scripts first (`importScriptsFromPackageSources`,
  `hooks/use-scripts.ts`, unchanged), then each account through
  `importAccountFromFile` of PR 1, so `wasmAccountToAccount` matches the
  account's code against the scripts just imported and lists them as its
  components, verified in the registry or not. This relies on a recompile of
  the same source giving the same procedure roots, which holds for MASM (the
  assembler is deterministic and the package name doesn't reach the MAST) as
  long as api-compile's assembler and protocol versions haven't moved between
  the export and the import. After a toolchain bump the account still imports;
  its components show as unknown code.
- A re-imported script has the forms of a schemaless script (raw slot words,
  raw note felts) unless its source is still a template's. The exported
  manifest could carry the schemas; not in this PR.
- Partial results are normal: a script that fails to compile, an account
  already in the sandbox. One toast with the counts, the failures named.
  Nothing is rolled back.
- The dialog's description and the Scripts page button keep their names. The
  dialog also opens from the Projects submenu ("Import…", next to "Export…").
- Not in this PR: reading a zip, notes, replacing the workspace.

## Tests

- Unit (`node --test`, pattern: `lib/utils/safe-amount.test.ts`): the file
  name helper only. The rest is SDK calls.
- E2E, new `e2e/account-files.spec.ts`, following
  `e2e/tutorial-1-create-and-fund-wallet.spec.ts` for the setup: create the
  tutorial's wallet, export it (`page.waitForEvent("download")`), expect the
  confirmation with "1 secret key", save the file; open a new Testnet sandbox
  (the store is reset); import the file; expect the account in the table with
  the same address. Second test: importing the same file twice shows the
  "already in the sandbox" toast.
- E2E with the CLI, `e2e/account-files-cli.spec.ts`: next section.
- Unit, PRs 3 and 4: the archive's paths for packages with and without
  dependencies, a script without a package, the manifest's shape, and `.mac`
  discovery next to `findPackages`'s cases (`lib/utils/project-files.test.ts`).
- E2E, PRs 3 and 4, in `e2e/projects.spec.ts` or next to it: launch the
  counter example, "Export…", unzip; new Testnet sandbox; "Import Project"
  with the folder; expect both scripts compiled, the counter in the accounts
  table under its name, its Components tab listing `counter-account` from the
  workspace, and `increment_count` working. Second test: the same folder into
  a Mainnet sandbox refuses the account and says why (no funds needed: the
  import stops before any transaction).
- By hand, once: a `.mac` exported by the CLI (`miden-client export --account
  <id>`) imported into the playground.
- Phone layout: the dialog and the menu at 320 px (`e2e/mobile` projects),
  per `docs/claude/phone-layout.md`.

## E2E: the counter, out to the CLI and back

`e2e/account-files-cli.spec.ts`, one test, `chromium` project, on the Bread
fixture (`./bread`). It proves the export is enough to continue a playground
account with the CLI, where a transaction is really submitted, and that the
file comes back into an empty sandbox even though the account has moved on
since. It needs PR 3, or PR 1 plus the package in "Export script"
(decision 10): before either, the CLI can import the account and consume the
note but can't `call` by name.

Prerequisites, checked in a `beforeAll`; the test is skipped with the reason
when one is missing, as the Bread specs are:

- Bread Wallet (`pnpm bread-wallet`), which sends the note.
- `miden-client` whose minor matches `@miden-sdk/miden-sdk` in `package.json`
  (0.18.x today). `MIDEN_CLIENT_BIN` names another binary than the one on the
  `PATH`. `midenup install 0.18.0 --profile minimal` installs 0.18.2 in a few
  seconds (prebuilt), and needs midenup 1.3.0: 1.2.1 can't read the current
  manifest (`cargo install midenup`).
- `unzip`, as tutorial 12's spec.
- `apps/api` on 3001 next to the web app on 3000 (the example's packages).

No `cargo-miden`, no Rust toolchain, no build cache and no 10-minute step:
that was most of the old spec's setup.

Helpers come from `e2e/example.ts` (`launchExample`, `componentRow`, `invoke`,
`invokeAndSubmit`), `e2e/example-miden-bank.spec.ts` (the Bread note),
`e2e/projects-menu.ts` and tutorial 12's spec (the temp directory, the
download, `unzip`). Every command runs with `execFile` and its arguments as an
array, with the temp directory as `cwd`: `<id>:get_count` through a shell
loses characters in zsh (`$ID:ge…` is a modifier).

1. **Launch the example.** `bread.fund()`, then `launchExample(page, { title:
   "Counter Contract", accountName: "Counter Contract" })`. Read the account
   id (`0x…`) and the address from the Information tab. On Components,
   `get_count` shows 0.
2. **Export the project.** Projects submenu, "Export…". The counter has no
   key: the confirmation lists no secret key. Save the zip and unzip it. It
   holds `accounts/counter-contract.mac` (the account at nonce 1) and
   `scripts/counter-account/` with its `.masp`.
3. **Send the note.** `bread.connect(page)`, Notes page, "Add note", "Create
   note": recipient Counter Contract, script `increment-note`, public, not a
   network note, no assets. `bread.approve` the request. Open the counter's
   page and wait for one consumable note. Don't consume it there.
4. **Import with the CLI.** `miden-client init --local --network testnet`,
   then `miden-client import accounts/counter-contract.mac`: stdout has
   "Successfully imported account <id>". `miden-client sync`, then
   `miden-client notes -l consumable` lists one note for the id: keep its id.
5. **Read with the CLI.** `miden-client call <id>:get_count --package
   scripts/counter-account/counter-account.masp`: `Result: 0felt`.
6. **Increment with the CLI.** `miden-client consume-notes --force <note
   id>`: stdout has the `count_map` row, "New account nonce: 2" and
   "Successfully created transaction." Poll `miden-client sync` until
   `miden-client tx` shows the transaction `Committed`. `call <id>:get_count`
   now gives `Result: 1felt`.
7. **New sandbox.** The switcher's "New Testnet sandbox"; wait for the header
   badge to name Testnet and for the accounts table to hold no Counter
   Contract (Bread's wallet may be listed).
8. **Import the folder.** "Import Project" with the unzipped folder (PR 4):
   two projects and one account file found. Expect both scripts compiled and
   the Counter Contract row with the address of step 1. The file is one
   transaction behind the chain: the Information tab must show nonce 2, which
   is decision 4 at work. Without it this step shows 1 and step 10 fails.
   Before PR 4, import the `.mac` through "Import account" instead.
9. **Components.** The account's Components tab lists `counter-account` from
   the workspace and No Auth. Before PR 4, "Verify account component" with
   `scripts/counter-account` from a second unzip (`setInputFiles`), expecting
   "Account Component verified." and the dialog closed.
10. **Increment in the playground.** `get_count` shows 1, the CLI's
    increment. `invokeAndSubmit(page, "increment_count")`, expect "Transaction
    submitted.", then `get_count` shows 2, polled as
    `example-counter-contract.spec.ts` does.

The Bread part (onboarding, funding, the note) took 1.7 minutes against
production on 2026-11-23; the CLI's steps a few seconds.

Add the spec and its prerequisites to `e2e/README.md`, in the list of specs
that are skipped without Bread.

## Checks

- `pnpm lint`, `pnpm typecheck`, `pnpm --filter miden-playground-web test`.
- `pnpm --filter miden-playground-web build`: the shell's module graph stays
  SDK-free (the new code is in hooks and SDK-side modules only).
- The e2e specs above, with web on :3000 and the api on :3001. Port 3000 must
  be the dev server: a `wrangler dev` of a production build there calls the
  production API, which refuses `localhost`, and "Launch example" never
  navigates. The local API allows 5 imports a minute per browser context
  (`e2e/api-client.ts`), a deployed one 5 for the whole run: specs that import a
  folder can hit a 429 there that looks like a click doing nothing.
- `grep -rn "Import account" apps/web/components/tutorials`: read the steps
  that describe the dialog.

## Follow-ups, not in this plan

- **The package in "Export script"** (decision 10): `exportFiles` adds
  `<name>/<name>.masp` from the row's `masp` column, for the script and its
  dependencies.
- **Note export.** The notes table has an "Export note" item that is
  `disabled` with an empty handler (`components/notes/columns.tsx:87`), and
  the helpers are commented out in `lib/web-client.ts:595`. Same download
  helper, `NoteExportFormat` choice per `spec/project-export.md`.
- From `spec/project-export.md`, still open after PRs 3 and 4: notes in the
  folder (decision 8), the transaction history as a readable JSON, and the
  snapshot inside the archive (decision 6).
- Schemas in the manifest, so a re-imported template-derived script keeps its
  typed forms.
- Reading a zip in the import dialog (decision 9).
- An export without keys.
- A CLI command that submits a procedure call, or creates a custom note,
  would let the e2e drop Bread. Neither exists in 0.18.2.
- A released tool that assembles a `miden-project.toml` project locally
  (upstream's, or `miden-assemble` published) would make "edit locally"
  real again, and the exported folder is already the layout it would read.
