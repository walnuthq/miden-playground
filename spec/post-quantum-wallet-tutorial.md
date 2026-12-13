# Tutorial 14: upgrade a wallet's authentication component, ECDSA to Falcon

Status: planned 2026-12-08, step 0 (spike) run. PR A (Create wallet with a scheme and Upgradable) merged 2026-12-08 (#939). PR B (the auth component example, and upgrading to it) merged 2026-12-09 (#940). PR C (Change signing key) merged 2026-12-09 (#942). PR D (the tutorial) merged and deployed 2026-12-09 (#943); tutorial 13 and 14's specs pass against production. The series is done. Copy revisions after it: 2026-12-11 (checked against the roadmap article), 2026-12-13 (Bread accounts are guarded by default).

What PR A found:

- The checkout was on `main` with the tutorial 1 and 2 moves merged (#937, #938): nothing to wait for.
- The Components tab showed no slot description (only the deploy dialog's storage editor did), so naming the ids in the schema wasn't enough: `componentStorageSlots` now carries a schema slot's `description` and `StorageSlotsTable` prints it under the name. The Upgrade Manager's slot gains its description there too.
- In the browser client the upgradable ECDSA wallet's first transaction (nonce 1), a consume and a send are signed by the ECDSA key, and the key survives a reload (`e2e/mockchain-sandbox.spec.ts`). Its code commitment read `0x1fcde6e60044…` in a run of the phone spec, the spike's value; no spec asserts it. A saved project and a resumed tutorial are still PR C's to check.
- The scheme select shows on every network where the dialog opens; the Upgradable box where `supportsAccountUpgrades`. "Create new wallet" itself is only offered on `mmck`.

What PR B found and decided:

- The template is `auth-single-sig-rotatable` ("Rotatable Single Sig" in the dialog). Compiled through the API it has step 0's two roots (`auth_tx` `0xef78e050…7565`, `set_public_key` `0xc9d1e9af…9ea6`), and in the browser client the ECDSA wallet's code goes from `0x1fcde6e60044…` to `0xf9b031097460…` on the upgrade, step 0's values, signed by the ECDSA key. No spec asserts the hex values.
- **`set_public_key` doesn't start with `exec.authority::assert_authorized`.** Run in `spike-note.mjs` (mock chain, Node binding): a note whose script calls `set_public_key`, consumed by the wallet, replaces its key with one the holder never chose, and the wallet's own key no longer signs. With `assert_authorized` the result is the same under `AuthControlled` (a no-op there), and on an account without the Upgrade Manager's slot the procedure fails (`storage slot with the provided name does not exist`). So the check buys nothing for the tutorial's wallet, ties the component to upgradable accounts and changes the root: left out. The exposure is the one of any account procedure a note may call (the basic wallet's `move_asset_to_note` included): the account's signature on the consuming transaction. The template's doc comment says so; tutorial 14's ending should too.
- The Authentication Component type needed a blank template (`authentication-component.masm`: an `@auth_script` that accepts everything, to be replaced), and the Auth No Auth example moved to it from Account Component. Rows created earlier keep their type.
- The manifest of an exported authentication component says `account-component`, so the import reads the type from the source (an `@auth_script` procedure).
- "Not on the account" only showed where a row had an Invoke button, which an authentication component's never has: it now shows on any procedure the code lacks.
- The Create script dialog's two selects overflowed a phone with the new type's label: they stack below `sm`.
- The Deploy dialog offers the user's authentication components, as it was written to. One built from the template deploys like the built-in Single Sig there: the user types a key commitment, and the Playground holds no key for it. Unchanged, and not what the tutorial uses.
- `pnpm templates:check` went over the local API's 30 requests a minute with the two new templates: it waits out a 429.

What PR C found and decided:

- `SET_PUBLIC_KEY_PROCEDURE_ROOT` is pinned by assembling the template with the SDK's Node binding in a unit test (`auth-single-sig.test.ts`, about 40 ms): it gives the same two roots as api-compile.
- The key-change script calls the root (`call.0xc9d1…`) and links no package: on the mock chain the procedure runs from the account's code. So the action doesn't depend on which workspace script, if any, brought it.
- The new key goes in the keystore just before the submit, not at the preview: the preview is signed by the old key and never needs the new one. A preview left or failed adds nothing; a submit that fails after the insert leaves an unused key next to the old one, which still signs. No key is removed.
- In the browser client, a key added with `addAccountSecretKeyToWebStore` signs the next transaction, and both keys survive a saved project left and opened again (e2e, `mockchain-sandbox.spec.ts`). A resumed tutorial is the same snapshot path, unchecked until PR D's spec.
- The action is a "Change signing key" button in a new "Signature scheme" row of the Information table, which every Single Sig account shows ("ECDSA" or "Falcon"): tutorial 14's steps 5 and 6 can name it.
- The analytics event `change_signing_key` carries `network_id` and `outcome` only, not the scheme picked.

What PR D found and decided:

- The tutorial's id is `post-quantum-wallet`, its title the working one. Its wallet and script are found by `postQuantumWallet` (`components/tutorials/post-quantum-wallet/wallet.ts`, SDK-free, unit-tested): the user's Authentication Component the upgradable wallet runs, else the first compiled one exporting `set_public_key`'s root (so a second script made from the example replaces an edited first one, as step 3's hint says), else the first; the wallet, the upgradable account running that script, else an upgradable ECDSA wallet on the built-in Single Sig. Step 1's hint names a Single Sig wallet created with another scheme or not upgradable; step 4's, a wallet upgraded to a build whose `set_public_key` isn't the example's (no e2e covers it).
- Completion: step 1 the wallet exists; 2 and 6 its page is open; 3 the script is compiled with the root; 4 the wallet runs the script and `useAccountCodeStatus` finds the root in its code; 5 that, and `scheme` = Falcon. Step 6 completes on a visit alone, so the change back to ECDSA its ending invites (signed by the Falcon key) leaves it done.
- **Keys survive a left and resumed tutorial** (`tutorial-14-post-quantum-wallet.spec.ts`): left for tutorial 1 after step 4 and resumed, the "Change signing key" button shows (the keystore holds the ECDSA key in `pub_key`) and the ECDSA key signs step 5's change; left for tutorial 2 after step 5 and resumed, the Falcon key signs a second change, back to ECDSA (nonce 4). Checked by hand too (agent-browser, 2026-12-09, local dev): the full tutorial at 1440 px, left for tutorial 1 after step 4 and for tutorial 2 after step 5, the ECDSA key signing the change to Falcon after the first resume and the Falcon key the change back after the second, and the wallet page and key-change preview at 320 px (no page overflow).
- Its phone spec found two layout bugs, fixed here: the "Change signing key" button kept its label on one line (stock `Button`: `shrink-0 whitespace-nowrap`) and widened the Information table past 320 px, taking the button and the code commitment's end off screen; and a storage change's tooltip (`AccountStorageDeltaTable`) let its full word run past its `max-w-xs` popup and the screen, so the phone zoomed out (Playwright's mouse left it open over the preview, about half the mobile-chrome runs). Both now wrap. The tooltip one predates this series: any preview with storage changes had it.
- Tutorial 13 now ends on "Next tutorial", which starts tutorial 14 (both its specs). PR C's signing-key e2e helpers moved to `e2e/signing-key.ts` and tutorial 13's `leaveAndResume` to `e2e/mock-chain.ts`, shared by both tutorials' specs and `mockchain-sandbox.spec.ts`.
- Copy left out the narrative's "Blake3-based" hash and "Partner Mainnet": nothing public to check them against. The ending names Falcon "designed to resist quantum computers", resting on lattice problems, and puts the weight on changing scheme again.
- Since 2026-12-11 steps 1 and 6 link to [Miden's Post-Quantum and Post-AI Roadmap](https://www.miden.xyz/blog/miden-pqai-roadmap) (`post-quantum-wallet/links.ts`) and were checked against it. Step 1 no longer says the Transaction is "proven on your side" (Bread delegates proving by default, and the operator then receives the signature): the chain only verifies the proof. It calls Falcon "designed to resist quantum computers", not "a post-quantum scheme": the article uses both "post-quantum" and "plausibly post-quantum", and the softer one sits better next to its lattice-attack paragraph. The ending says what the key change doesn't cover (validators' ECDSA block signatures, encryption on elliptic curves, bridges) and closes on an invitation to check one's Bread Wallet scheme and, on a guarded account, switch to Falcon: optional, with a link to the article's demo video and no Bread button named. That last paragraph dates when Bread changes its default scheme or drops the Guardian from its default onboarding.
- Since 2026-12-13 (fix/t14-bread-guardian-wording) the ending no longer calls Bread's single-signature accounts "next on Miden's roadmap" (the article's wording): Bread 1.19.1's onboarding asks the user to choose a Guardian provider, and only a developer setting offers "No guardian". It says "a Guardian", not "Miden Guardian" (OpenZeppelin and others run them), and that a guarded account can switch if its Guardian supports it (Bread: "available for eligible Guardian accounts").

## Context

Miden accounts choose how they authorise transactions: the check is account code (the authentication component), and the key and scheme are account storage. That lets a deployed account move from ECDSA to Falcon (post-quantum) without a new address and without a network upgrade. The team wants a tutorial that shows this in the Playground, timed with the current interest in post-quantum migration.

Research material: `~/Downloads/miden-pq-tutorial-narrative.md` (background only; see "Copy" for what may and may not be taken from it).

### Decisions taken with the user (2026-12-08)

1. **Mechanism: upgrade the auth component, then rotate the key.** The wallet starts with built-in Single Sig on an ECDSA key, plus the Upgrade Manager. The user compiles an authentication component that is Single Sig plus a key-change procedure, upgrades the account to it (signed with the ECDSA key), then calls the procedure to install a Falcon key. Two transactions.
2. **Position: tutorial 14**, after "Upgrade a contract". Nothing is renumbered.
3. **The ECDSA wallet comes from the Create wallet dialog**, which gains a "Signature scheme" select and an "Upgradable" checkbox, in tutorials and sandboxes alike.
4. **Chain: MockChain (`mmck`).**

### Why the mechanism has two transactions (facts, SDK and protocol 0.19.0)

- ECDSA and Falcon are the same component. Built-in `auth-single-sig` (`apps/web/lib/types/default-scripts/auth-single-sig.ts`) reads `miden::standards::auth::singlesig::scheme` (1 = `ecdsa_k256_keccak`, 2 = `falcon512_poseidon2`) and `…singlesig::pub_key` with `get_initial_item`, so the key in force when a transaction starts is the one that signs it.
- Standard Single Sig exports only `auth_tx`: no procedure changes its key. Only multisig has one (`update_signers_and_threshold`, `miden-standards-0.19.0/asm/standards/auth/multisig.masm:185`).
- An upgrade replaces code only. The kernel asserts the storage upgrade commitment is empty (`miden-protocol-0.19.0/asm/kernels/transaction-core/src/account.masm:958-1005`, `ERR_ACCOUNT_UPGRADE_STORAGE_UPGRADES_UNSUPPORTED`), and a new account can't upgrade (`ERR_ACCOUNT_UPGRADE_NOT_ALLOWED_FOR_NEW_ACCOUNT`: the nonce-1 transaction of `fundAccount` matters).
- `native_account::set_item` checks only that the slot exists and is a value slot, not which component declared it: a procedure added to the auth component rewrites both `singlesig` slots (step 0).
- The Upgrade Manager's authority slot is deployed empty (`AuthControlled`): the account's auth procedure alone authorises an upgrade (`docs/claude/account-upgrades.md`).

### What the Playground lacks today

- No local ECDSA wallet: `newWallet` hard-codes `AuthScheme.Falcon` (`apps/web/hooks/use-accounts.ts:117`), the dialog has Name and Storage mode only (`components/accounts/create-wallet-dialog.tsx`), and the SDK factory adds no Upgrade Manager.
- The upgrade dialog swaps only the account's one non-built-in account component; the auth component is read-only text (`components/accounts/upgrade-account-dialog.tsx:104-110, 226-230`; `upgradeComponents` in `lib/utils/account-code-status.ts`). `spec/account-upgrades.md` decision 3 says "The auth component is fixed": this plan revisits it.
- The Create script dialog hides the Authentication Component type (`components/scripts/create-script-dialog.tsx:~130`), and the API has no template for one (`apps/api/lib/templates.ts`: `"authentication-component": ""`).
- Invoke refuses auth-component procedures and state-changing ones on signed accounts (`canInvokeProcedure`, `components/account/procedures-table-row.tsx:21`), and nothing generates a key or puts one in the keystore outside the guardian signer (`lib/multisig-signer.ts`).

## Before any code

- The checkout is on `feat/mockchain-tutorial-1` with another session's uncommitted work (tutorial 1 to `mmck`, `use-tutorial-setup.ts`, edits to `meta.ts`, `meta.test.ts`, the tutorial 13 spec). Don't touch it. Branch from `main` once it has landed, or ask the user; `meta.ts`, `meta.test.ts` and the tutorial 13 specs will conflict otherwise.
- Read `docs/claude/account-upgrades.md`, `tutorial-copy.md`, `mockchain-sandbox.md`, `script-templates.md`, `phone-layout.md`, and `spec/account-upgrades.md`, `spec/upgrade-tutorial.md`, `spec/mockchain-tutorials.md`.
- Every code change: `mattpocock-skills:tdd`, then `mattpocock-skills:code-review` against `main`, then `mattpocock-skills:pr` (repo `CLAUDE.md`). No worktrees. No merge without an explicit request.

## Step 0: spike, run 2026-12-08 (SDK 0.19.0 Node binding, mock chain): the mechanism holds

Scripts, next to this file in `spec/post-quantum-wallet-tutorial/`: `spike.mjs` (source-compiled), `compile.mjs` (builds the package through api-compile on `localhost:8080`, run it before the next one) and `spike-package.mjs` (the compiled package as the new auth component). Run them with `node` from that directory. `MockWasmWebClient.createClient()` imported from `apps/web/node_modules/@miden-sdk/miden-sdk/js/node-index.js`; the account built as `accountBuilderFor` builds it (seed, public, `withBasicWalletComponent()`, `withAuthComponent`, the Upgrade Manager with an empty `authority_config`, each `withSupportsAllTypes()`); every submit followed by `proveBlock()` and `syncState()`.

| Step                                      | Signed by | Nonce | Code commitment   | `scheme` | `pub_key`       |
| ----------------------------------------- | --------- | ----- | ----------------- | -------- | --------------- |
| commit (empty transaction)                | ECDSA     | 1     | `0x1fcde6e60044…` | 1        | ECDSA key's     |
| empty transaction                         | ECDSA     | 2     | same              | 1        | same            |
| upgrade to the rotatable auth component   | ECDSA     | 3     | `0xf9b031097460…` | 1        | same            |
| empty transaction                         | ECDSA     | 4     | same              | 1        | same            |
| `set_public_key(falcon commitment, 2)`    | ECDSA     | 5     | same              | 2        | Falcon key's    |
| empty transaction, twice                  | Falcon    | 7     | same              | 2        | same            |
| `set_public_key(new ECDSA commitment, 1)` | Falcon    | 8     | same              | 1        | new ECDSA key's |

What it settles:

1. **ECDSA works on the mock chain.** `AuthSecretKey.ecdsaWithRNG()` (33 bytes serialized, first byte 1; Falcon is 1282, first byte 2), `pub_key` = `key.publicKey().toCommitment()`, `scheme` = the word `[1, 0, 0, 0]`, registered with `client.newAccountWithSecretKey(account, key)`.
2. **The procedure** (appended to the built-in Single Sig source, nothing else changed):

   ```masm
   #! Inputs:  [PUB_KEY, scheme_id, pad(11)]
   #! Outputs: [pad(16)]
   #!
   #! Invocation: call
   @account_procedure
   pub proc set_public_key(pub_key: word, scheme_id: felt)
       push.PUBLIC_KEY_COMMITMENT_SLOT[0..2] exec.native_account::set_item
       dropw
       dup exec.signature::assert_supported_scheme
       push.0.0.0 movup.3
       push.SCHEME_ID_SLOT[0..2] exec.native_account::set_item
       dropw
   end
   ```

   Roots: `auth_tx` `0xef78e050e8a0086115519fc1440ef6f26d94b63292a4d55f0aa1cd3451777565` (unchanged: the built-in's), `set_public_key` `0xc9d1e9af5b13cbfb242e1330037ac5d3986e8436ca218b88262ec7199b859ea6`. Scheme 3 is refused (`invalid signature scheme id`).

3. **The package.** Local api-compile (`miden-assembly 0.36.6, miden-protocol 0.19.0`) builds it with `kind = "account-component"`, same two roots, `auth_script` and `account_procedure` markers in the manifest, parameters `pub_key: word, scheme_id: felt`, both not read-only. `kind = "authentication-component"` is refused (`invalid target type`): the Playground's type is its own label. Today `POST /scripts` stores such a script as `account-component` (`apps/api/routes/scripts.ts:~249`), so no user script ever reaches `authComponents()`.
4. **The upgrade** with the package as auth component (`AccountComponent.fromPackage`) gives the same code commitment as the source-compiled one, the same four slot names as the account's, and executes signed by the ECDSA key. The account keeps signing.
5. **The rotation.** The Falcon key goes in with `client.addAccountSecretKeyToWebStore(id, key)` before the transaction; the script is the app's own form (`invokeProcedureCustomTransactionScript`: `@transaction_script pub proc main(args: word)`, the inputs pushed scheme first then the word's felts 3 to 0, `call.<digest>`, `exec.sys::truncate_stack`), linked with `Package.asLibrary()`. A bare `begin … end` script is refused on 0.19. The transaction that changes the key is checked against the old one; the next ones against the new one. Rotating back, signed by Falcon, works: that is the e2e's proof.

Not run:

- Removing the old key from the keystore (the mock client's proxy exposes no `keystore` in Node). Not needed: the kernel checks the signature against the stored commitment. The Playground leaves old keys in place.
- A note script calling `set_public_key`. Under `AuthControlled` the standard `upgrade` has the same exposure and the same answer: the account's signature covers the storage change (`authority.masm:100-106`). The account already has the `authority_config` slot (the Upgrade Manager's), so the procedure may start with `exec.authority::assert_authorized` without a new slot; that ties the component to upgradable accounts. Implementer's call, to state in the PR; the copy's "left out" mentions it either way.
- Save and resume of the keys on `mmck`: check in PR C's e2e (leave and resume between the upgrade and the rotation).

## PR A: Create wallet with a scheme and Upgradable

- `create-wallet-dialog.tsx`: a "Signature scheme" select (Falcon, the default; ECDSA) and the "Upgradable" checkbox, shown where `supportsAccountUpgrades(networkId)` (`lib/utils/account-upgrades.ts`). Reuse the deploy dialog's checkbox wording and `account-dialog-parts.tsx`.
- `newWallet` (`hooks/use-accounts.ts`): Falcon and not upgradable keeps today's `createWallet` path. Otherwise build through `accountBuilderFor` / `clientDeployAccount` (`lib/web-client.ts`) with `auth-single-sig` (slots from a generated key) and `upgradeManagerComponent()`, and register the key. One builder only: the upgrade rebuilds the code from the same function.
- The scheme ids (1, 2) get one SDK-free home, shared with `lib/utils/signer-key.ts` (`FALCON_SCHEME_BYTE`), and the `scheme` slot's schema description names them (`lib/types/default-scripts/storage-schemas.ts`) so the Components tab reads "1 = ECDSA, 2 = Falcon".
- Check: `account.components` lists `basic-wallet`, `auth-single-sig`, `upgrade-manager`; the account page's Upgrade button rules still hold; phone layout of the dialog down to 320 px.

## PR B: the auth component example, and upgrading to it

- API template `apps/api/templates/auth-single-sig-rotatable.masm` (name to settle): the built-in Single Sig source plus step 0's `set_public_key`, with its `.schema.ts` (the two slots, same names), registered in `lib/templates.ts`; `pnpm templates:check` (its `HIDDEN_TYPES` lists the type). Offered in the Create script dialog as an Authentication Component example: unhide that type there.
- Make the type real end to end: the row keeps `authentication-component` (already in the enum of `apps/api/db/schema.ts`: no migration) and only the manifest's `kind` is mapped to `account-component` (`generateMidenProjectToml`, `apps/api/lib/toml.ts`). Check what else assumed the old rewrite (`routes/scripts.ts:~249`, forks, shared links, `lib/package-sources.ts`).
- `upgradeComponents` takes the auth component as a replaceable id; the upgrade dialog's Auth Component row becomes a select (`authComponents(scripts)`, `lib/utils/account-components.ts`) when the account has a signature auth component. The No Auth notice and the layout check stay. An account with no component of the user's can now upgrade its auth component alone (today: "The account has no component of yours to upgrade.").
- `useAccountCodeStatus` and the Components tab must treat a user auth component like a user account component ("Changed since deploy", "Not on the account").
- Update `spec/account-upgrades.md` decision 3 and `docs/claude/account-upgrades.md`.

## PR C: Change signing key

- A known root, `SET_PUBLIC_KEY_PROCEDURE_ROOT` (`0xc9d1e9af…9ea6`, step 0), next to `UPGRADE_PROCEDURE_ROOT`: an unedited copy of the template has it, as a re-export of `upgrade` has the upgrade root. A unit test pins it to the template, as the built-ins' roots are.
- An action on the account page, shown when the code has the root (`hasProcedure`, through `useAccountCodeStatus`), the Playground holds the account's key, and `isAuthorized`. Its dialog: scheme select, then Preview and Submit through `TransactionPreviewForm` / `submitNewTransaction` (which proves the mock block and syncs). It generates the key, inserts it in the keystore before executing, and passes its commitment and scheme id to the procedure through `procedureCallScript`.
- A failed or abandoned preview must not leave the account unable to sign: the old key stays in the keystore.
- Analytics: a new allowlisted event (append-only fields, no id, address or error text; `lib/analytics-events.ts`).

## PR D: tutorial 14

Wiring: `lib/types/tutorial-id.ts`, `components/tutorials/meta.ts` (number 14, `advanced`, `networkId: "mmck"`, `requiresWallet: false`, `initialRoute: "/accounts"`), `loaders.ts`, `meta.test.ts` (`nextTutorialMeta(13)`), a folder modelled on `components/tutorials/upgrade-a-contract/` (per-step `useCompleted`, a `use-…` hook that finds the wallet from its components, never a stored id). Working title "Upgrade a wallet to post-quantum signatures".

Steps and what completes them:

1. **Create an ECDSA wallet.** Create wallet, ECDSA, Upgradable. Done: an account with `auth-single-sig`, `upgrade-manager` and `scheme` = 1.
2. **See how it signs.** Components tab: Single Sig's two slots, and no procedure to change them. Done: its page is open.
3. **Compile an auth component that can change its key.** Create script, Authentication Component, the example; compile unchanged (with a `hint`, as tutorial 13 step 1). Done: compiled, exports the rotation root.
4. **Upgrade the wallet to it.** Upgrade button, pick the script as Auth Component, layout check, the two code commitments, Preview, Upgrade. The ECDSA key signs. Done: the account's components include the script and the code has the root.
5. **Switch to Falcon.** Change signing key, Falcon, Preview (the two slot changes), Submit. Done: `scheme` = 2.
6. **Check the result.** Same address, new `pub_key`, `scheme` 2. Done: its page is open. The ending lists what was left out.

### Copy

- Style: tutorial 13's steps and `docs/claude/tutorial-copy.md` (one wording for desktop and phone, `ButtonName`, `CodeBlock` with `script`, MockChain wording: no fee, no proof wait).
- Step 1 opens on the lasting problem, not on the news: signature schemes age, so an account that can't change its scheme has to move to a new address. No dates, no events, no names, no quotes.
- Every claim is a protocol fact the reader can check in the tutorial or the docs: authorisation is account code; the scheme and key are storage; the signature is verified inside the transaction, which is proven on the user's side, and the chain verifies the proof; an upgrade keeps address, storage and assets; the old key signs the change to the new one; no network upgrade is involved.
- Don't claim Falcon is safe for good: it is lattice-based. The point is the ability to change scheme.
- Verify before use, or leave out: the narrative's "Blake3-based" core hash, "Partner Mainnet", and the Bread Wallet switch (a link at most, if a public page documents it). The SDK says `RpoFalcon512`, the protocol `falcon512_poseidon2`: copy says "Falcon".
- Left out (ending): hybrid and multisig setups, Guardian, wallets whose key the Playground doesn't hold, storage layout changes, and the spike's finding on who can call the procedure.

### Tests and docs

- `e2e/tutorial-14-….spec.ts` on the model of `tutorial-13-upgrade-a-contract.spec.ts` (`expectMockChainBadge` after `startTutorial`, a leave-and-resume after steps 4 and 5: the user's choice, 2026-12-09, so each key is resumed before it signs), ending with a second key change to prove the Falcon key signs. A phone spec on the three mobile projects; add it to `mobile-small` in `playwright.config.ts`.
- Tutorial 13's two specs: "Back to tutorials list" becomes "Next tutorial".
- Docs: `docs/claude/tutorial-copy.md`, `account-upgrades.md`, `mockchain-sandbox.md` (tutorials on `mmck`), `docs/qa/README.md` (row 14, count), `e2e/README.md`. Run `pnpm exec oxfmt` on edited Markdown.

## Verification

- Per PR: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm templates:check` (PR B), `vite build` (the app shell's static graph imports nothing from `@miden-sdk/*`).
- Local e2e with web on 3000 and api on 3001 (`env -u DATABASE_URL pnpm dev`), under `caffeinate -dims`, no edits to `apps/web` during a run: the new specs, tutorial 13's, `account-upgrades`/example specs touched by PR B, and `e2e/mobile` on the three projects with no overflow at 320 px.
- By hand, once: the full tutorial in a browser, then leave and resume after step 4 and after step 5, and confirm the wallet still signs.
