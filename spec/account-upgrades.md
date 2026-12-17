# Upgrading the code of a deployed account

Status: step 0 run 2026-12-04, every point held, Testnet (0.8) through PR B's
e2e. PR A (the Upgrade Manager, upgradable deploys, #919) and PR B (the
out-of-date state and the upgrade action) in review. Decisions taken 2026-12-04; the plan is in "Implementation" below,
written for the agent that builds it.

History: explored 2026-11-23 on SDK 0.18.0, where an upgrade took two
workarounds. Rewritten 2026-11-29 at `39380821` for MASM scripts and SDK
0.18.2, and run on the SDK's mock chain: the standard path works end to end
with no workaround. Revisited 2026-12-04 on SDK 0.19.0 by reading the types
and the crates: nothing about upgrades changed. Step 0 ran on 0.19.0's mock
chain the same day, with an account built the playground's way: every point
held ("What was run"). Nothing was ever run against testnet or mainnet.

The playground deploys an account from a list of components and never changes
that list afterwards. This feature lets it replace the code of an account that
is already on chain.

Three limits shape it: an account must be deployed with the upgrade procedure
to be upgradable, the storage layout cannot change, and network accounts are
out of reach from the web SDK.

## The scenario to support

1. The user launches the Counter Contract example. Its account is deployed
   automatically, on Testnet, from the first build of `counter-account`.
2. The user edits `counter-account` so `increment_count` adds 5 instead of 1,
   and compiles.
3. The account page shows that the account runs an older build, and an
   **Upgrade** button next to the code commitment.
4. The button opens an upgrade dialog. The user upgrades the account to the
   latest build of the counter package.
5. The code commitment changes, the count is kept, and the next
   `increment_count` adds 5.

## Decisions (2026-12-04)

1. **Opt in through a built-in Upgrade Manager component**, not through the
   counter's source. Tutorials 6 and 10 and `mainnet-network-counter.spec.ts`
   need the example's `counter-account` package to match the counter already
   deployed on Testnet, which has no `upgrade` root, so the source can't carry
   the re-export. A user's own re-export is still recognised (the button keys
   on the procedure root) but only the built-in path is built and tested.
2. **A No Auth account may be upgraded**, and the dialog says that anyone can
   do it. Such an account already lets anyone call its procedures and move its
   assets. The owner-controlled variant is left out (see "Left out").
3. **The dialog picks the new account component**: it defaults to the same
   script at its latest build and can be swapped for another compiled account
   component. The auth component is fixed. No adding or removing components.
   Revisited 2026-12-09 (`spec/post-quantum-wallet-tutorial.md`, PR B): an
   account on Single Sig or on an authentication component of the user's can
   swap it for Single Sig or another of the user's, under the same layout
   check. The other built-in auth components stay fixed.
4. **The Counter Contract example's auto-deploy includes the Upgrade
   Manager; the Deploy account dialog gets an "Upgradable" checkbox, off by
   default.** Tutorial deploys are unchanged.

## What changed in 0.19.0

Nothing that this spec rests on (read 2026-12-04, not run):

- The typings of `AccountCode`, `AccountBuilder`, `AccountComponent`,
  `NoteScript`, `NoteAttachment`, `TransactionRequest` and
  `TransactionRequestBuilder` are the same in 0.18.2 and 0.19.0. The 197-line
  diff of `miden_client_web.d.ts` is RPC and storage additions.
- The `asm/` trees of `miden-protocol` and `miden-standards` are byte-identical
  between 0.18.0 and 0.19.0. `miden-tx` changed only its manifest. Storage
  upgrades are still unsupported (`TODO(storage_upgrades)`).
- The SDK's wasm links protocol, standards and tx 0.19.0 with `miden-assembly`
  0.36.3; api-compile assembles on 0.36.6 and protocol 0.19.0.
- The `web-client-usage` skill's paragraph on the builder is unchanged, and
  the four upstream gaps below are still open.

## What changed between the first and the second version

Two things moved, and both remove work.

- **Every script is MASM** (2026-11-26, `spec/remove-rust.md`). The first
  version had to bring the upgrade procedure in through a built-in assembled
  in the browser, because the Rust contract SDK had no binding for it. A MASM
  account component gets the standard procedure with one line:

  ```masm
  pub use {upgrade} from miden::standards::account_upgrade
  ```

  which is all the standard `UpgradeManager` component is
  (`miden-standards` 0.18.0, `asm/components/upgrade/manager/manager.masm`).
  The API adds `miden-standards` to the manifest of any source that names it
  (`usesStandards`, `apps/api/lib/toml.ts`), and api-compile assembles on
  the protocol version the SDK runs (0.18.0 then, 0.19.0 now).

- **SDK 0.18.1 added the request builder.**
  `TransactionRequestBuilder.buildAccountCodeUpgrade(code)` builds the whole
  upgrade transaction, and `withAccountCodeUpgrade(code)` gives the code to a
  transaction that carries its own script. Both of the first version's
  workarounds (cutting the code's bytes out of a serialized account, and
  re-keying the advice map from a hand-written transaction script) are gone.
  They are kept in the appendix for the one path that could still need the
  bytes.

Also gone: `apps/api/templates/project-template` and the
`RegularAccountUpdatableCode` its manifest named, which granted nothing, and
the question of Rust-compiled components as the new code.

## How an upgrade works in the protocol

Read in `miden-protocol` 0.18.0, `miden-standards` 0.18.0 and `miden-tx` 0.18.0
(`~/.cargo/registry/src`). The 0.19.0 crates, which api-compile and the SDK are
both on now, have the same `asm/` trees, so all of it holds.

- **An account upgrades itself.** Its code needs a procedure that calls
  `miden::protocol::native_account::upgrade`, with
  `[NEW_CODE_COMMITMENT, STORAGE_UPGRADE_COMMITMENT]` on the stack. The kernel
  procedure only runs from the native account's own context, so a transaction
  script or note script reaches it with `call` on that account procedure. An
  account without such a procedure can never be upgraded.
- **The old code authorises the upgrade.** The kernel validates the new
  procedures when `upgrade` is called and stores the commitment as pending. The
  epilogue applies it after the auth procedure has run
  (`transaction-core/src/epilogue.masm`, `apply_code_upgrade`). The transaction
  still runs entirely on the old code.
- **Storage is untouched.** `STORAGE_UPGRADE_COMMITMENT` must be the empty word
  (`ERR_ACCOUNT_UPGRADE_STORAGE_UPGRADES_UNSUPPORTED`). The new code must use
  the storage layout the account already has: it cannot add, remove or retype a
  slot. The kernel does not check this, so a mismatched upgrade leaves an
  unusable account.
- **Other rules.** A new account (first transaction) cannot upgrade
  (`ERR_ACCOUNT_UPGRADE_NOT_ALLOWED_FOR_NEW_ACCOUNT`). One upgrade per
  transaction (`ERR_ACCOUNT_UPGRADE_CODE_ALREADY_SET`). The new code needs 2 to
  256 procedures, the auth procedure included. A commitment that is empty or
  equal to the current one is a no-op.
- **The host needs the whole new code.** The kernel only sees the commitment.
  On the `ACCOUNT_BEFORE_CODE_UPGRADE` event the host reads the advice map at
  `AccountCodeUpgrade::advice_map_key(commitment)`, which is
  `hash_elements_in_domain(commitment, 0x020002)`, and expects
  `AccountCodeUpgrade::to_elements`: the serialized `AccountCode` packed 7 bytes
  per field element, little-endian, a `1` byte after the last byte, then zero
  elements up to a whole number of words. The code then goes into the
  transaction's account patch, which is how the node and other clients get it.

### The standard pieces

- `UpgradeManager` (`miden::standards::account_upgrade::upgrade`): the account
  procedure. It calls `authority::assert_authorized`, then
  `native_account::upgrade`. The component is a one-line re-export of it.
- `Authority`: what `assert_authorized` reads. One value slot,
  `miden::standards::access::authority::authority_config`, holding
  `[authority, is_frozen, 0, 0]`. Authority 0 is `AuthControlled`, which checks
  nothing (the account's auth procedure is the only gate), 1 is
  `OwnerControlled`, which asserts the note sender is the `Ownable2Step` owner,
  2 is `RbacControlled`, which checks a role. The empty word is therefore
  `AuthControlled`, not frozen. The procedure only needs the slot: the
  `Authority` component itself adds `get_authority`, `freeze` and `unfreeze`.
- `UpgradeNote`: a public note for network accounts. Its storage is the new
  commitment and the code travels in `AccountCodeUpgradeAttachment` chunks
  (scheme 7). The script copies the chunks into the advice map and calls
  `upgrade`. The target must allowlist the script root and its `Authority` must
  accept the sender.
- Rust client 0.18 (`miden-client`, `transaction/request/code_upgrade.rs`):
  `TransactionRequestBuilder::build_account_code_upgrade(code)` for an
  `AuthControlled` account, `account_code_upgrade(code)` to pair with a custom
  script, and a store that saves the new code from a local transaction or a
  synced update. The web SDK binds both since 0.18.1. The built request's
  script is four lines: pad the storage commitment, `call` the standard
  `upgrade`.

## What the web SDK exposes

Read in the installed types (`miden_client_web.d.ts`) of 0.18.2. The same
holds on 0.19.0.

| Piece                                                     | Web SDK 0.18.2                                                                   |
| --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Kernel `native_account::upgrade`                          | Yes, from MASM                                                                   |
| The standard `upgrade` procedure and `assert_authorized`  | Yes, from MASM: `compile.component` links the standards library                  |
| `buildAccountCodeUpgrade(code)`, `withAccountCodeUpgrade` | Yes, since 0.18.1. `request.accountCodeUpgrade()` reads the code back            |
| Store applies a code change after a transaction           | Yes (seen on the mock chain)                                                     |
| An `AccountCode` to pass                                  | Only from an `Account`: `account.code()`. No `fromComponents`, no `serialize()`  |
| `UpgradeManager`, `Authority`, `Ownable2Step` factories   | No. Not needed for an account built from MASM                                    |
| `UpgradeNote`, `AccountCodeUpgradeAttachment`             | No. `NoteScript.upgrade()` returns the script; `NoteAttachment.fromWords` exists |
| Hash in a domain                                          | No. No longer needed                                                             |

The `web-client-usage` skill documents the builder ("Skipping Invalid Notes,
Network Scripts and Code Upgrades"): the account needs `UpgradeManager` with
`AuthControlled` authority, the new code must keep the storage layout, and the
request fails if own output notes or an expiration delta are set.

## What was run

### 2026-12-04: step 0, SDK 0.19.0

A Node script against `MockWasmWebClient.createClient()` (the Node binding,
which runs the native SDK rather than the wasm), calling the client methods the
app calls: `createCodeBuilder`, `newAccount`, `submitNewTransaction`,
`proveBlock`, `syncState`, `getAccount`. The counter is the example's
`counter-account` package, launched on the local API with a local api-compile
(package commitment `0xc586e89be2…`), and the same source with `add.5` in
place of `add.1`, compiled through `PATCH /scripts/:id` (`0x73d549007b…`).

The account is built as `clientDeployAccount` builds it: a 32-byte seed,
`storageMode`, `withBasicWalletComponent()`, `withNoAuthComponent()`, the
Upgrade Manager (`pub use {upgrade} from miden::standards::account_upgrade`,
compiled with `compileAccountComponentCode` and `AccountComponent.compile`,
with one empty value slot `…::authority::authority_config`), then the counter
from its package with an empty `counter_account::count_map`, each with
`withSupportsAllTypes()`, then `build()`. Committed with an empty transaction,
as `commitMockAccount` does, then incremented by a transaction script linked
against the package that `call`s the procedure's digest.

| Step                    | Code commitment | Nonce | Counter |
| ----------------------- | --------------- | ----- | ------- |
| commit                  | `0xf9d67e6438…` | 1     | 0       |
| v1 increment            | `0xf9d67e6438…` | 2     | 1       |
| upgrade to `add.5`      | `0xe18cff0074…` | 3     | 1       |
| increment (new package) | `0xe18cff0074…` | 4     | 6       |

The same table, commitments included, for a public and for a private account.
Point by point:

1. The account builds and deploys with the Upgrade Manager and No Auth.
2. A first empty transaction commits it (nonce 1); the increment then works.
3. The same component list on a second builder, with seed 7 instead of 1, two
   entries in the count map and `[1, 1, 0, 0]` in the authority slot, gives
   `0xf9d67e6438…`, the deployed account's code commitment.
4. `buildAccountCodeUpgrade(throwaway.code())`, submitted from the account,
   then a proven block and a sync: the stored account has the throwaway's
   commitment, the count is kept, and the next increment adds 5. A script
   linked against the old package then fails with `procedure with root digest
   0x245e9599… could not be found`. `code.hasProcedure` is false for the old
   `increment_count` root and true for the new one. With No Auth, nothing but
   the transaction itself authorised the upgrade.
5. The Upgrade Manager's one procedure, `upgrade`, has root
   `0xb3178e4f59112b68ed6c6b878146e886040c4e1e5500b5aaecbc91d790c50612`
   (`getProcedures()`, `isAuth` false). api-compile gives the same digest for
   the same line in a package named `upgrade-manager`, path
   `::upgrade_manager::upgrade`, signature two words in, nothing out, marked
   `@account_procedure`, `readOnly` false. That package's commitment is
   `0x480f5bcba0b55340a0a8e76f05c39a2de0f8e601b45794a3fc129ffab929d50b`.
   (The basic wallet built-in's stored commitment, `0xf2e5b2d0…`, was no longer
   what api-compile gives its MASM, `0xfd8ca0d1…`, and the same held for every
   built-in component, all set on 2026-10-07 and never checked since; their
   digests all still matched. Since then the built-in components carry no
   commitment, the Upgrade Manager included: they're assembled in the
   browser, not packages.)
6. `storage().getSlotNames()`, on the deployed account, the throwaway and the
   upgraded account alike: `counter_account::count_map`,
   `miden::standards::access::authority::authority_config`,
   `miden::standards::inspection::storage_schema::commitment`. `build()` adds
   the last one, so both sides of a comparison carry it, and a comparison by
   names holds.
7. A private account: the same rows, the same commitments.
8. Testnet: run through the app once PR B ran locally, as
   `example-counter-contract.spec.ts` (local web app and API against Testnet,
   2026-12-04): the example's account, funded by the faucet and so paying
   fees, incremented to 1, upgraded to the `add.5` build from the dialog, kept
   its count and went to 6 on the next increment. The code commitment changed;
   the commitments themselves weren't recorded. Same day, the MockChain
   sandbox through the wasm build (`mockchain-sandbox.spec.ts`): the same
   counts, nonce 3 after the upgrade.
   Also on the mock chain: the basic wallet, No Auth, the Upgrade Manager and
   the counter added in three different orders give the same code commitment, so
   the order of `account.components` doesn't matter to the rebuild.

9. `RpcClient.getStatus()` from the Node binding (the browser's was
   refused until SDK 0.19.1, S17 in `spec/upstream-sdk-issues.md`): Mainnet's node is `0.18.3`, Testnet's `0.18.4`.
   `miden-client` 0.19.0, which SDK 0.19.0 wraps, builds its protos from
   `miden-node-proto-build` 0.18.4 and depends on `miden-protocol` 0.19, so a
   0.18 node runs protocol 0.19. That Mainnet's 0.18.3 runs the same protocol
   is inferred from the shared minor version, and from the app's 0.19.0
   client working there; the node's protocol crate version was not read.

### 2026-11-29: the standard path, SDK 0.18.2

A Node script against `MidenClient.createMock()`, run from `apps/web` so the
SDK resolves. The account is public, Falcon auth (`contracts.deploy`'s
default), with one MASM component compiled by the SDK:

```masm
use miden::protocol::active_account
use miden::protocol::native_account
use miden::core::sys

pub use {upgrade} from miden::standards::account_upgrade

const COUNT_SLOT = word("upgradable::count")

@account_procedure
pub proc get_count() -> felt
    push.COUNT_SLOT[0..2] exec.active_account::get_item
    exec.sys::truncate_stack
end

@account_procedure
pub proc increment_count()
    push.COUNT_SLOT[0..2] exec.active_account::get_item
    add.1
    push.COUNT_SLOT[0..2] exec.native_account::set_item
    dropw
    exec.sys::truncate_stack
end
```

and two value slots, both empty: `upgradable::count` and
`miden::standards::access::authority::authority_config` (the empty word is
`AuthControlled`). Version 2 has the same slots, increments by 10 and adds a
`reset_count` procedure.

```js
const slots = () => [
  StorageSlot.emptyValue("upgradable::count"),
  StorageSlot.emptyValue(
    "miden::standards::access::authority::authority_config",
  ),
];
const v1 = await client.compile.component({
  code: v1Masm,
  namespace,
  slots: slots(),
});
const { account, seed, auth } = await client.contracts.deploy({
  components: [v1],
});

// A first transaction: a new account can't upgrade.
// … v1 increment, proveBlock(), sync() …

// The new code: an account built like the deployed one, never deployed.
const v2 = await client.compile.component({
  code: v2Masm,
  namespace,
  slots: slots(),
});
const newCode = new AccountBuilder(seed)
  .withAuthComponent(AccountComponent.createAuthComponentFromSecretKey(auth))
  .withComponent(v2)
  .build()
  .account.code();

const request = new TransactionRequestBuilder().buildAccountCodeUpgrade(
  newCode,
);
await client.transactions.submit(account.id(), request);
await client.proveBlock();
await client.sync();
```

| Step         | Code commitment | Nonce | Counter |
| ------------ | --------------- | ----- | ------- |
| v1 increment | `0x1a0a7b6e21…` | 1     | 1       |
| upgrade      | `0x2f2b60d456…` | 2     | 1       |
| v2 increment | `0x2f2b60d456…` | 3     | 11      |

After the upgrade `client.accounts.get` returns the new commitment, which is
the commitment of the throwaway account's code, the storage is kept, and a
script linked against version 2 runs. No advice map, no transaction script and
no byte handling on our side.

**A package and the source give the same code.** The same version 1, as a
`miden-project.toml` project assembled by the verifier's `miden-assemble`
(`miden-assembly` 0.36.5, `miden-protocol` 0.18.0, what api-compile runs),
then loaded with `compile.component({ package })`: its three procedure roots
equal the three of the component compiled from source by the SDK, the
re-exported `upgrade` included. So a playground script, which is a package,
can carry the upgrade procedure and can be the new code. The upgrade
transaction itself was run with source-compiled components only.

### 2026-11-23: the bare procedure, SDK 0.18.0

The first run used a component with its own
`pub proc upgrade exec.native_account::upgrade end`, no `Authority`, and the
two workarounds of the appendix. It showed the same three rows, and that a
script calling a procedure the upgrade removed fails with `procedure with
root digest 0x…`. Still true, no longer the way to do it.

## What is not verified

Step 0 (2026-12-04) settled 0.19.0, the playground's way of building an
account, No Auth and a private account, on the mock chain.

- **A private account on Testnet.** The private run was on the mock chain only.
- **Mainnet.** Its node is 0.18.3, so protocol 0.19 by inference only (step
  0.9). The feature stays off there, by decision (2026-12-04), although an
  upgrade has now been seen on Testnet (step 0.8).
- **A synced update**: another client learning of the new code of a public
  account through sync. The playground's own client is the one that submits,
  so this matters for an account imported by address elsewhere.
- **An external signer** (Bread, Para, a Guardian multisig). Their wallets
  never carry the upgrade procedure, so the feature doesn't reach them.
- **A storage layout that doesn't match.** The kernel doesn't check it; what
  the account then does was not tried.
- **Size limits.** No large code was tried. The code travels in the advice
  map, so the limit is the request's.
- **`OwnerControlled`** and anything that upgrades from a note.

## What the playground does today

Read 2026-12-04 at `968005e5`. Paths are under `apps/web` unless they start
with `apps/api`.

- **An account stores script ids, nothing else about its code's origin.**
  `Account.components: string[]` (`lib/types/account.ts`) holds built-in ids
  (`basic-wallet`, `auth-no-auth`) and package ids. No package commitment, no
  slot values, no seed and no key are kept from the deploy. `Account.code` is
  the code commitment.
- **A recompile overwrites the script in place** (`SCRIPT_COMPILED`,
  `components/global-context/reducer/script.ts`; one row per package in the
  API). So after the scenario's edit, the Components tab lists the new build's
  procedures and digests, Invoke links against the new package
  (`procedureCallScript`, `lib/web-client.ts`) and calls a root the account
  doesn't have: the preview fails with `procedure with root digest 0x…`.
  Nothing warns about it. The only "stale" notion is between scripts, in the
  Simulate tab (`lib/simulation/foreign-accounts.ts`).
- **`components` is copied forward**, never re-derived, by sync
  (`hooks/use-app-state.ts`, `wasmAccountToAccount({ components:
  previousAccount.components })`) and by `recordTransaction`
  (`hooks/use-transactions.ts`). `code` does refresh. Components are derived
  from code only when none are given (`verifyAccountComponents`,
  `lib/web-client.ts`: a script matches when every export digest is in the
  code), which is the import path, project links included.
- **The deploy dialog sends one auth component and one account component**
  (`components/accounts/deploy-account-dialog.tsx`). `deployAccount`
  (`hooks/use-accounts.ts`) and `clientDeployAccount` take any list.
  `deployAccount` funds the account, which on MockChain is an empty
  transaction (`commitMockAccount`), so a deployed account has nonce 1 and may
  upgrade.
- **The example's auto-deploy** is `loadExample` in `hooks/use-examples.ts`:
  `auth-no-auth` plus the counter with `schemaStorageSlots(metadata.storage)`,
  public, on Testnet. The stored list is `["basic-wallet", "auth-no-auth",
  <counter id>]`. The MockChain and Mainnet sandboxes and tutorials 6, 9 and
  10 get the same packages through `counterExampleStarter` without the
  account.
- **Built-in account components are MASM assembled in the browser**
  (`lib/types/default-scripts`, `assembledFromMasm`), with hand-written
  `procedureExports`, `commitment` and a schema in `storage-schemas.ts`.
  `basic-wallet.ts` and `fungible-faucet.ts` already re-export standards
  procedures with `pub use`, the form the Upgrade Manager needs.
  `deployableAccountComponents` (`lib/utils/account-components.ts`) leaves
  built-in account components out of the deploy form.
- **The submit path to reuse** is `submitNewTransaction`
  (`hooks/use-transactions.ts`): execute, deliver, `proveMockBlock` and `sync`
  on MockChain, then `recordTransaction`. The Invoke dialog previews with
  `client.executeTransaction`, which writes nothing, then submits through
  `TransactionPreviewForm`.
- **The account page**: `components/account/account-information-table.tsx`
  has the Code commitment row (#869); `account.tsx` mounts the page's
  dialogs; `account-components.tsx` and `procedures-table-row.tsx` render the
  Components tab and the Invoke button. Dialogs open through a reducer flag
  and an id (`OPEN_VERIFY_ACCOUNT_COMPONENT_DIALOG` is the pattern).
- **Verification after a deploy** is `verifyAccountComponentsFromPackageIds`
  (`hooks/use-accounts.ts`), skipped on MockChain and in tutorials. The
  account page reads the registry by code commitment
  (`["verifiedAccountComponents", networkId, account.code]`).

## Implementation

Three steps. One PR each for A and B; step 0 produces no PR. Work in the main
checkout on a new branch per PR.

### Step 0: a spike on 0.19.0

A Node script against `MidenClient.createMock()`, kept in the scratchpad and
run from `apps/web` so the SDK resolves (the 2026-11-29 run above is the
model). Its results go into this spec. If a point fails, stop and report: the
design below rests on each of them.

1. Build the account as `clientDeployAccount` does:
   `new AccountBuilder(seed).storageMode(public).withBasicWalletComponent()`,
   `.withNoAuthComponent()`, then the Upgrade Manager compiled from MASM

   ```masm
   pub use {upgrade} from miden::standards::account_upgrade
   ```

   with one empty value slot,
   `miden::standards::access::authority::authority_config`, then the counter
   from the example's **package** (`AccountComponent.fromPackage`, compiled by
   a local api-compile or taken from a launched example), each with
   `withSupportsAllTypes()`, then `build()`.

2. Commit it (an empty transaction, as `commitMockAccount` does), increment
   once.
3. Build the same component list again on a second builder with another seed
   and other slot values: the code commitment must equal the deployed one.
   This is the invariant the dialog's "Already up to date" rests on.
4. Recompile the counter with `add.5`, build the throwaway, submit
   `buildAccountCodeUpgrade(code)`, prove a block, sync. Expect: new
   commitment, count kept, the next increment adds 5, a script linked against
   the old package fails.
5. Record the root of `upgrade` (`getProcedures()` on the compiled component):
   the built-in's `procedureExports` and the `upgradable` check need it. Record
   the component's commitment the way the other built-ins' were obtained.
6. Record `storage().getSlotNames()` of the throwaway and of the deployed
   account, to see what `build()`'s schema commitment component adds and
   whether a layout comparison by names is sound.
7. Repeat 1 to 4 with a private account.
8. One upgrade by hand on Testnet, through the app once PR B runs locally or
   with the script against a Testnet client: a real node, fees.
9. Find which protocol version Mainnet runs.

### PR A: the Upgrade Manager component, upgradable deploys

- **The built-in.** `lib/types/default-scripts/upgrade-manager.ts`, id
  `upgrade-manager`, type `account-component`, the one-line MASM above, its
  `procedureExports` (the `upgrade` root from step 0) and `commitment`.
  Register it in `default-scripts/index.ts` (and `defaultScriptIds`). Schema
  `upgradeManagerStorage` in `storage-schemas.ts`: one value slot,
  `miden::standards::access::authority::authority_config`, default the empty
  word, described as "0 = the account's auth procedure alone authorises an
  upgrade". Title "Upgrade Manager" in `builtInComponentTitles`
  (`lib/utils/account-components.ts`). It stays out of
  `deployableAccountComponents`.
- **The deploy dialog.** An "Upgradable" checkbox, off by default, with one
  line of help ("Adds the Upgrade Manager component, so the account's code
  can be replaced later"). Hidden when the auth component is Network Account
  and on networks where upgrades are off. When checked, `components` gains
  `{ scriptId: "upgrade-manager", storageSlots:
  schemaStorageSlots(upgradeManagerStorage) }`. The slot is not editable in
  the form.
- **The example.** `loadExample` (`hooks/use-examples.ts`) adds the same entry
  to the Counter Contract's auto-deploy. Only that path: the sandboxes'
  starters and the tutorials deploy as before.
- **One builder path.** Split the builder part of `clientDeployAccount` into
  `accountBuilderFor({ client, storageMode, components, scripts,
  networkNoteFee })`, returning the `AccountBuilder`. `clientDeployAccount`
  becomes that plus `build()` and `newAccount`. PR B builds the throwaway
  with it.
- **The Components tab.** The Upgrade Manager is listed with the built-ins
  (`account-components.tsx` sorts `basic-wallet` last; put it next to it). Its
  `upgrade` row gets no Invoke button (`canInvokeProcedure`,
  `procedures-table-row.tsx`): the procedure takes a commitment and needs the
  code in the advice map, which only the upgrade action provides.
- **Imports.** Check that `verifyAccountComponents` lists the built-in for an
  account imported by address or from a project link, and add it if built-in
  account components are skipped there.
- **A network gate.** `supportsAccountUpgrades(networkId)` in an SDK-free
  util: true on `mmck`, `mtst`, `mdev` and `mlcl` (Local, added on the user's
  decision 2026-12-04), false on `mm`: kept off by decision 2026-12-04, after
  step 0.8 saw an upgrade on Testnet.

### PR B: the out-of-date state and the upgrade action

**The state of an account's code.** A hook, `hooks/use-account-code-status.ts`,
modelled on `hooks/use-script-target-accounts.ts` (which already asks
`code.hasProcedure` per root through `clientAccountMissingProcedures` and
caches by `account.code` and the roots). For an account it returns:

- `upgradable`: the code has the `upgrade` root, the account has no
  `auth-network-account` component, `isAuthorized(account)`
  (`hooks/use-accounts.ts`) and `supportsAccountUpgrades(networkId)`;
- `staleComponents`: the ids of non-built-in components with an export digest
  that is not in the code;
- `missingRoots`: those digests, for the procedures table.

The pure part (which components are stale given a set of missing digests)
goes in `lib/utils`, SDK-free, with a unit test. The account page isn't in
the shell's static graph, but check `vite build`.

**The account page.**

- `account-information-table.tsx`: an "Upgrade" button in the Code commitment
  cell, after the copy button, shown when `upgradable`. It opens the dialog
  with `openUpgradeAccountDialog(account.id)`. Below `sm` the commitment must
  not push the button out of reach: wrap the hex or put the button under it,
  and keep the page from overflowing down to 320 px.
  `e2e/mobile/mobile-sandbox.spec.ts` (the "Code commitment" assertion near
  line 257) matches that cell's text against `^0x[0-9a-f]{64}$` and has to
  follow.
- Stale state, worded from the account's side (the account is behind, not
  the script; changed 2026-12-04 from an "Out of date" badge on the
  component): a notice above the account page's tabs, "This account runs an
  older build of `<script>`", with an "Upgrade account" button when
  `upgradable`, else "deploy a new account to run the new build"; on the
  Components tab a neutral "Changed since deploy" badge with "The account runs
  the build from before your last compile"; and a procedure whose root is in
  `missingRoots` shows "Not on the account" in place of Invoke, instead of
  failing in the preview with `procedure with root digest`. Don't parse that
  error's text. When the registry has a verified copy of the build the account
  runs, it replaces the workspace's script of the same name on the
  Components tab (the notice links to the newer build); a registry component
  with no workspace script carries "Running on the account".

**The dialog.** `components/accounts/upgrade-account-dialog.tsx`, mounted in
`components/account/account.tsx` with the page's other dialogs, opened by
`OPEN_UPGRADE_ACCOUNT_DIALOG` / `CLOSE_…` and an account id in state
(`lib/types/state.ts`, `reducer/account.ts`). It shares pieces with the deploy
dialog, extracted from it, rather than being the same component: the
component `Select`, the dialog shell (`modal={false}`,
`disablePointerDismissal`, `grid-cols-[minmax(0,1fr)]
max-h-[calc(100dvh-2rem)] overflow-y-auto`). An upgrade has no name, no
storage mode and no storage editor, since storage is untouched.

Its content, top to bottom:

- the auth component, read-only;
- the account component: a select defaulting to the account's current
  non-built-in component, with the options of `deployableAccountComponents`.
  The Upgrade Manager and the basic wallet stay in the list implicitly;
- the storage layout check: the throwaway's slot names against the account's,
  and value or map where the app knows the kind (`account.storage`). A
  mismatch names the slots and disables the button. One line says the check
  compares names and kinds, not types, and that a mismatched layout leaves an
  unusable account;
- the current and the new code commitment. Equal: "Already up to date",
  button disabled;
- for a No Auth account, a notice: anyone can submit this upgrade for this
  account;
- a preview, then "Upgrade", as the Invoke dialog does with
  `TransactionPreviewForm`.

A failed preview is read with `executionError(error)`. On error the dialog
resets its loading state, shows a toast and stays open.

**The logic.**

- `clientAccountUpgradeCode({ client, account, components, scripts })` in
  `lib/web-client.ts`: `accountBuilderFor` with the account's storage mode and
  the new component list, slot names and kinds taken from the account's
  storage with empty values, `build()`, no `newAccount`. Returns the
  `AccountCode` and the slot names.
- `upgradeAccount({ accountId, components })` in `hooks/use-accounts.ts`:
  `new TransactionRequestBuilder().buildAccountCodeUpgrade(code)`, then
  `submitNewTransaction`. It already proves the mock block and syncs; don't
  add a second path. The request must carry no own output notes and no
  expiration delta.
- `recordTransaction` takes an optional `components` and writes it in the same
  dispatch as the new `code`, so the page never shows the new code with the
  old list. Sync keeps copying the list forward, which is then the new one.
- After success, `verifyAccountComponentsFromPackageIds` for the new list,
  under the deploy's conditions (not MockChain, not a tutorial).
- Analytics: `upgrade_account` with `{ network_id, outcome }`, appended to
  `lib/analytics-events.ts`, `analytics-events.test.ts`,
  `scripts/analytics-report.ts` and `spec/product-analytics-events.md`. No
  account id, script name or error text.

### Docs

- This spec: step 0's results, then "what shipped" once A and B are merged.
- `docs/claude/account-upgrades.md` and a line in `CLAUDE.md`'s area guides.
  The rules worth keeping: the throwaway is built with `accountBuilderFor`,
  never a second builder; an upgrade replaces `account.components`; staleness
  is `hasProcedure` on the code, never a stored commitment; the counter's
  source must not gain the re-export.
- `docs/claude/examples.md`: the Counter Contract's auto-deploy carries the
  Upgrade Manager.
- Tutorial copy: grep `apps/web/components/tutorials` for steps that describe
  the deploy dialog and the account page (tutorials 6, 7, 9, 10, 12). No
  change is expected: the checkbox is off, and the button and the badge only
  show on an upgradable or stale account. Tutorial 7 recompiles the counter
  template before deploying, so its account isn't stale; check tutorial 12,
  which edits and recompiles after a deploy.
- `pnpm exec oxfmt` on every edited Markdown file.

### Tests

- Unit (`node --test`): the stale helper, the layout comparison, the reducer's
  dialog flag, the analytics event list, `deployableAccountComponents` still
  leaving the built-in out.
- e2e, with the web app on 3000 and the API on 3001:
  - `mockchain-sandbox.spec.ts`: deploy a counter with "Upgradable", increment
    to 1, change the increment to 5 (`increaseIncrementEdits` in
    `lib/utils/tutorial-code.ts` is that edit), compile, see the notice, "Changed
    since deploy" and "Not on the account" on `increment_count`, upgrade from
    the notice, see the code commitment
    change and the badge go, increment to 6;
  - `example-counter-contract.spec.ts`: the scenario on the example's Testnet
    account;
  - the `e2e/mobile` projects (`mobile-safari`, `mobile-chrome`,
    `mobile-small`) for the account page and the dialog;
  - tutorials 6, 7, 9, 10 and 12 unchanged.
- `pnpm lint`, the typecheck, `vite build`.
- `pnpm templates:check` is expected to pass unchanged: no template or example
  source is edited.

## What an upgrade changes elsewhere

- **Scripts linked to the old code.** A note or transaction script compiled
  against the old build calls roots the account no longer has. They are stale
  in the existing sense (their dependency's commitment changed) and need a
  recompile; the Simulate tab already says so. The example's `increment-note`
  also asserts that the count went up by one, so it fails by design against a
  counter that adds 5.
- **Simulate targets.** `useScriptTargetAccounts` checks roots against the
  code and caches by commitment, so it follows an upgrade without a change.
- **Saved projects and project links.** A saved project keeps
  `account.components` and the store, both updated. A project link carries a
  name and an address; the importer derives components from the code.
- **Verification.** The registry answers by code, and an upgraded account has
  other code: PR B verifies again. How the verifier's viewer shows an account
  whose code changed was not looked at.
- **Accounts that can never be upgraded.** Every account deployed without the
  Upgrade Manager: all existing ones, Bread and Para wallets, tutorial
  accounts. For those, a stale component gets the badge and no button; the
  way out is a new deploy.
- **The Upgrade Manager's slot.** An upgradable account has one more component
  and one more storage slot than the same account without it. Specs and
  tutorial steps that count slots or components only see it on the example's
  account and on checkbox deploys.

## Issues to file upstream

Search the trackers first. A search of `0xMiden/web-sdk` for "upgrade account
code" on 2026-11-23 found nothing; the builder shipped in 0.18.1 regardless,
so search again.

### `0xMiden/web-sdk`

1. **A way to get an `AccountCode` without building an account.** _Gap._
   `AccountCode` exposes `commitment()` and `hasProcedure()`, and the only
   source of one is `account.code()`. Asking for
   `AccountCode.fromComponents(...)` (the Rust `AccountCode::from_components`),
   and `serialize()` / `deserialize()`. The throwaway account works, but it
   makes the caller reproduce the deploy exactly, auth component and seed
   included.
2. **`UpgradeNote` and `AccountCodeUpgradeAttachment`.** _Gap._
   `NoteScript.upgrade()` returns the script, but nothing builds the note: its
   storage, the code chunks (scheme 7) and the `NetworkAccountTarget`. Needed
   for network accounts. With 1's `serialize()` an app could build it by hand.
3. **Factories for `UpgradeManager`, `Authority`, `Ownable2Step`.**
   _Improvement_ (was a gap). An account built from MASM gets the standard
   roots by re-export, so this only helps an app that builds accounts without
   compiling anything, and spares it knowing the authority slot's name and
   encoding.
4. **Documentation of the account side.** _Improvement._ The skill documents
   the builder and says the account "needs the `UpgradeManager` component with
   `AuthControlled` authority", and the SDK has no such component to add. One
   paragraph with the re-export line and the slot would close it.

Done since the first version: `withAccountCodeUpgrade` and
`buildAccountCodeUpgrade` (0.18.1). Dropped: the domain-separated hash, which
only the old workaround needed, and the Rust contract SDK's missing binding,
which no longer concerns the playground.

### Worth asking, not an issue yet

- When storage upgrades are planned (`TODO(storage_upgrades)` in the kernel).
  Until then an upgrade cannot add a slot, which rules out most real changes to
  a contract's state.

## Left out

- **Owner-controlled upgrades.** The only real protection for a No Auth
  account on a public network: `OwnerControlled` authority, the account owned
  by the connected wallet (`Ownable2Step`, slot
  `miden::standards::access::ownable2step::owner_config`), upgraded by a note
  the wallet sends and the account consumes in a transaction that carries
  `withAccountCodeUpgrade(code)`. Nothing of it was run. It needs a spike
  first.
- **Network accounts.** They only run allowlisted scripts, so they need the
  standard `UPGRADE` note, whose code travels in attachments (scheme 7) built
  from the serialized `AccountCode`. `NoteAttachment.fromWords` and
  `NetworkAccountTarget.toAttachment` exist, `AccountCode.serialize` doesn't,
  so the note would rest on the byte cut of the appendix. Wait for upstream's
  `UpgradeNote`.
- **Changing the auth component, adding or removing components.** The second
  needs a deploy dialog with several account components first.
- **Storage changes.** Not possible in the protocol yet.
- **Mainnet**, until its protocol version is known and one upgrade has been
  seen on Testnet.
- **A dry run in the Simulate tab.** The dialog's preview on the app's client
  covers a missing procedure, a frozen authority and a bad code build.
- **A tutorial.** A natural follow-up once the feature is on Testnet: proposed in `spec/upgrade-tutorial.md`.

## Appendix: the 0.18.0 workarounds

Not needed since 0.18.1. Kept because the first is still the only way to get
an account's code as bytes in the web SDK, which a hand-built `UPGRADE` note
would need.

### Workaround 1: the bytes of the new code

There is no way to get an `AccountCode` from components, or its bytes. Build a
throwaway account with the same auth component and the new components, serialize
it and cut the code out. `Account` serializes as version, id, vault, storage,
code, nonce, seed, and the code starts with the MAST forest's `MAST` magic.

```js
const accountBytes = v2Account.serialize();
const magic = [0x4d, 0x41, 0x53, 0x54]; // "MAST"
let start = -1;
for (let i = 0; i + 4 <= accountBytes.length && start < 0; i++) {
  if (magic.every((b, j) => accountBytes[i + j] === b)) start = i;
}
const tail = 8 + 1 + 32; // nonce, Some(seed): the account is new
const codeBytes = accountBytes.slice(start, accountBytes.length - tail);

const elements = [];
const chunks = Math.ceil(codeBytes.length / 7);
for (let c = 0; c < chunks; c++) {
  const chunk = codeBytes.slice(c * 7, c * 7 + 7);
  const buf = new Uint8Array(8);
  buf.set(chunk);
  if (c === chunks - 1) buf[chunk.length] = 1;
  elements.push(new DataView(buf.buffer).getBigUint64(0, true));
}
while (elements.length % 4 !== 0) elements.push(0n);
```

This is the fragile part. It depends on the serialization layout of `Account`,
and the first `MAST` match is only the code as long as the id, vault and storage
before it don't contain those four bytes. A real implementation should build
the throwaway account with empty storage values where it can, and check the
result: the host rejects code whose commitment differs from the one asked for
(`AccountCodeUpgradeCommitmentMismatch`), so a bad cut fails the transaction
instead of corrupting the account. The check can also be done before submitting,
in the Simulate client.

The throwaway account must be built exactly like the deployed one
(`clientDeployAccount`: basic wallet component, auth component, the same
`build()` with its schema commitment component), or the commitment is for
different code.

### Workaround 2: the advice map key

The SDK cannot compute `hash_elements_in_domain`. Put the elements in the
request's advice map under any other key, and let the transaction script copy
them to memory and insert them again under the right key, as the standard
`UPGRADE` note script does (`miden-standards`, `asm/standards/notes/upgrade.masm`).

```js
const stagingKey = Poseidon2.hashElements(
  new FeltArray(newCommitment.toFelts()),
);
const adviceMap = new AdviceMap();
adviceMap.insert(stagingKey, new FeltArray(elements.map((e) => new Felt(e))));
```

```masm
use playground::counter
use miden::core::crypto::hashes::poseidon2

@transaction_script
pub proc main
    # copy the encoded code from the advice map into memory at START
    push.<stagingKey> adv.push_mapval dropw
    push.<START> push.<elements.length>
    dup neq.0
    while.true
        swap adv_push
        dup.1 mem_store
        add.1 swap sub.1
        dup neq.0
    end
    drop drop

    # insert it under hash_in_domain(commitment, 0x020002 = 131074)
    push.<START + elements.length>
    push.<newCommitment>
    push.0.0.131074.4
    exec.poseidon2::init_with_capacity
    dropw movupw.2
    exec.poseidon2::permute exec.poseidon2::squeeze_digest
    push.<START> movdn.4
    adv.insert_mem
    dropw drop drop

    padw push.<newCommitment>
    call.counter::upgrade
    dropw dropw
end
```

`<START>` was 1048576. The script is linked against the deployed component
(`libraries: [{ component }]`) and submitted with
`new TransactionRequestBuilder().withCustomScript(script).extendAdviceMap(adviceMap)`.
The loop costs a few cycles per element. The test code was 1,007 bytes (144
elements). `adv_pipe`
would be cheaper if it matters.
