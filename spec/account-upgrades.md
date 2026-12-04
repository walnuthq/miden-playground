# Upgrading the code of a deployed account

Status: explored, not scheduled, nothing implemented in the playground.
Explored 2026-11-23 on SDK 0.18.0, where an upgrade took two workarounds.
Rewritten 2026-11-29 at `39380821` for MASM scripts and SDK 0.18.2, and run
again on the SDK's mock chain: the standard path now works end to end with no
workaround. Nothing was run against testnet or mainnet.

The playground deploys an account from a list of components and never changes
that list afterwards. The question is whether it can replace the code of an
account that is already on chain.

Answer: yes, and it is now a small feature. Three limits still shape it: an
account must be deployed with the upgrade procedure to be upgradable, the
storage layout cannot change, and network accounts are out of reach from the
web SDK.

## What changed since the first version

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
  protocol 0.18.0 now, the version the SDK runs.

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
(`~/.cargo/registry/src`), the versions api-compile and the SDK are both on.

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

## What the web SDK 0.18.2 exposes

Read in the installed types (`miden_client_web.d.ts`).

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

- **A real node.** Testnet runs protocol 0.18, and the Rust client's
  integration tests upgrade accounts on a node
  (`bin/integration-tests/src/tests/code_upgrade.rs` in `0xMiden/rust-sdk`), but
  both runs here were on the mock chain. Fees were not involved either.
- **Mainnet.** Not checked which protocol version it runs.
- **An account built the way the playground builds one.** `clientDeployAccount`
  (`apps/web/lib/web-client.ts`) adds the basic wallet component and builds
  with `build()`; the run used `contracts.deploy`. The throwaway account must
  be built by the same code path as the deploy, or its code is other code.
- **A No Auth account**, which is what a Testnet sandbox mostly deploys. It
  should work, and is the case that needs a decision (see Authorisation).
- **A private account**, and **a synced update**: another client learning of
  the new code of a public account through sync. The playground's own client
  is the one that submits, so the second matters for an account imported by
  address elsewhere.
- **An external signer** (Bread, Para, a Guardian multisig). The run signed
  with a local Falcon key.
- **A storage layout that doesn't match.** The kernel doesn't check it; what
  the account then does was not tried.
- **Size limits.** No large code was tried. The code travels in the advice
  map, so the limit is the request's.
- **`OwnerControlled`** and anything that upgrades from a note.

## Shape of a playground feature

Not designed; these are the constraints, redrawn for MASM.

- **Opt in at deploy, in the source or by a component.** Two ways to get the
  procedure into an account, both giving the standard root:
  - the user's own component re-exports it (the line above). It costs nothing
    to build: it works today for anyone who writes it, and the deploy form
    lists the procedure. What it lacks is the authority slot, which the
    source doesn't declare (`metadata.slotNames` only finds `word("…")`
    constants), so the user has to add it by hand in the deploy form;
  - an "Upgrade Manager" component the playground ships, next to the other
    standard components in `lib/types/default-scripts`, with the authority
    slot in its hand-written schema (`storage-schemas.ts`), defaulting to
    `AuthControlled`. Recommended: it is a checkbox at deploy, and it keeps
    the slot out of the user's hands. Built-ins are assembled in the browser,
    and the SDK's assembler resolved the re-export in the run above.

  Accounts deployed without it stay as they are: every account that exists
  today, Bread and Para wallets, the tutorial accounts.

- **The upgrade action.** On the account page, for an account that has the
  `upgrade` procedure: choose the new component list, check the storage
  layout against the current one (same slot names and kinds; new components
  may only bring procedures), build the throwaway account, show the old and
  new code commitments, submit `buildAccountCodeUpgrade(code)`, then replace
  the account's stored components. The account page already shows the code
  commitment (#869), which is the visible proof.
- **The layout check has less to go on than it had.** A MASM package has no
  storage schema. The check can compare slot names (the account's, against
  what the new sources declare) and, for a value or a map, what the account
  holds; it can't compare types. Say so in the dialog rather than promise a
  safe upgrade.
- **Dry run first.** The Simulate tab's mock client can run the upgrade on a
  copy of the account before anything is submitted, which catches a missing
  procedure, a frozen authority and a bad code build.
- **MockChain.** The transaction needs `proveMockBlock` and a sync after it, as
  any new submit path (`docs/claude/mockchain-sandbox.md`). It is also where
  the feature is easiest to try: local keys, no fees, and the run above is
  that sandbox's client.
- **Authorisation.** `AuthControlled` leaves the account's auth procedure as
  the only gate. With a signing auth component the signature is the gate.
  With `auth-no-auth`, anyone who can submit a transaction for the account
  can replace its code, and on Testnet and Mainnet a sandbox deploys No Auth
  accounts almost exclusively. Three options: refuse the combination; allow
  it with a warning, as a teaching setup; or make such an account
  `OwnerControlled`, owned by the connected wallet, upgraded by a note the
  wallet sends and the account consumes in a transaction that carries
  `withAccountCodeUpgrade(code)`. The third is the only real answer for a
  public sandbox and is the part that needs a spike: `Ownable2Step`'s slot
  (`miden::standards::access::ownable2step::owner_config`) and its
  procedures come from MASM the same way, but the note is a custom one whose
  script calls `upgrade`, and nothing here was run.
- **Network accounts.** They only run allowlisted scripts, so they need the
  standard `UPGRADE` note, whose code travels in attachments (scheme 7) built
  from the serialized `AccountCode`. `NoteAttachment.fromWords` and
  `NetworkAccountTarget.toAttachment` exist, `AccountCode.serialize` doesn't,
  so the note would rest on the byte cut of the appendix. Leave them out until
  upstream ships `UpgradeNote`.
- **Scripts linked to the old code.** A script compiled against a removed or
  changed procedure fails after the upgrade with `procedure with root digest`.
  The Invoke button, the Simulate tab's targets and saved scripts need the
  account's current components.
- **Verification.** The registry answers by code, and an upgraded account has
  other code: its components must be verified again (the playground verifies
  on deploy, `verifyAccountComponentsFromPackageIds` in
  `hooks/use-accounts.ts`; the upgrade action should do the same). How the
  verifier's viewer shows an account whose code changed was not looked at.
- **Tutorial copy.** A new button on the account page: grep
  `apps/web/components/tutorials` for the steps that describe that page.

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

## Decisions left open

1. **Build it or not.** The cost dropped from "a built-in component, a custom
   transaction script and a fragile byte cut" to "a component with one line,
   one SDK call and a dialog". What it buys is a teaching feature: a contract
   whose code changes under a fixed address and storage. The storage limit
   keeps it from being how real contracts evolve for now.
2. **No Auth accounts** (see Authorisation): refuse, warn, or owner-controlled.
   This decides whether the feature is useful outside the MockChain sandbox
   and tutorials.
3. **Where it starts.** Recommended: the MockChain sandbox first, where local
   keys make `AuthControlled` meaningful and a run costs nothing, then Testnet
   once decision 2 is taken and one upgrade has been seen on a node.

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
