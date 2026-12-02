# Tutorial 5 on a signer key the playground holds

Status: both PRs built on 2026-12-02. PR A (guardian wallets without Bread) is
#906 on `feat/guardian-local-signer`. PR B (the tutorial) is on
`feat/guardian-tutorial-local-signer`, stacked on it. Neither is merged. Written at `d6c78240` (SDK 0.18.2,
multisig client 0.20.0, Bread 1.18.3). Decisions 4, 5 and 7 were taken by the
user on 2026-12-02; 1, 2, 3 and 6 are recommendations the plan assumes. The
spike ran on 2026-12-02 and every check passed: "Step 0: spike results" has
what it showed. It changed one recommendation (decision 1, now ECDSA) and
settled decision 5 (hidden on Mainnet). "What shipped" lists where the build
differs from the plan.

## Why

Tutorial 5 ("Wallet backup using Miden Guardian") has been `unavailable` since
2026-11-22. Its guardian wallet has one signer, the connected Bread Wallet, and
the multisig client asks Bread for every signature through
`signBytes(bytes, "word")`. Bread refuses that since 1.18.1
(`0xMiden/wallet#2139`), on purpose.

On 2026-12-01 a wallet collaborator answered `0xMiden/wallet#2491`: Bread has
no dApp request for Guardian cosigning, the refusal stays, and the choice is
between new dedicated requests in Bread or documenting the flow as unsupported.
Dedicated requests would also need OpenZeppelin's signer to adopt them
(`OpenZeppelin/guardian#611`, no answer since 2026-11-22). Neither is coming
soon, so the tutorial stops depending on Bread: the signer becomes a key the
playground generates and keeps.

## What the tutorial keeps teaching

None of the lessons depends on who holds the signer key:

- **Backup.** A private account's state lives off chain; Miden Guardian keeps
  its latest copy.
- **Co-signing.** Every transaction is a proposal that needs the signer's
  signature and Guardian's. Guardian can't move funds alone.
- **Recovery.** With the signer key, the wallet comes back from Guardian after
  its state is lost.

What it stops showing is a real wallet as the signer. Step 7 already says that
wallets like Bread do all of this for the user; that paragraph carries the link
to real use.

It gains one thing: the user holds the signer key in their hands (copies it,
pastes it back to restore), which makes "as long as you still control the
signing key" concrete. And the blind-signing paragraph of step 2 goes away: it
tells users to approve opaque requests, the very thing Bread now blocks.

## What exists today

- `apps/web/hooks/use-multisig.ts`: builds
  `new MidenWalletSigner({ signBytes }, commitment, scheme)` in two places
  (`createMultisig`, `loadMultisig`). `commitment` and `scheme` come from
  `useMidenWallet` (`hooks/use-miden-wallet.ts`), used nowhere else. The cache
  scope key is `workspaceRun:networkId:commitment:scheme`.
  `isMultisigSigner(account)` compares the wallet's commitment with
  `account.multisig.config.signerCommitments`; four components call it to show
  or enable the guardian wallet's actions.
- The multisig client runs on its own `MidenClient`
  (`createMidenClient(networkId)`, `lib/miden-client.ts`), next to the app's.
- `components/accounts/create-account-dropdown-menu.tsx`: "Deploy guardian
  wallet" and "Restore guardian wallet", hidden on `mmck`, disabled without a
  connected private wallet.
- `components/accounts/deploy-multisig-dialog.tsx`: a name, threshold 1.
- `components/accounts/import-account-dialog.tsx` in its multisig mode: a name
  and an address, `importMultisig`.
- `components/account/account-multisig-information-table.tsx`: lists the signer
  commitments and the Guardian commitment.
- `components/tutorials/wallet-backup-using-miden-guardian/`: 7 steps (connect
  Bread, deploy, mint, propose, sign and execute, restore, done) and
  `guardian-info.tsx`, which step 7 renders: it asks Bread whether the
  connected account is itself backed up by Guardian (`requestGuardianInfo`,
  read-only).
- `components/tutorials/meta.ts`: `requiresWallet: true` and `unavailable`.
- `e2e/tutorial-5-wallet-backup-using-miden-guardian.spec.ts`: on the Bread
  fixture, `test.fixme`. `e2e/tutorial-unavailable.spec.ts` and a case in
  `components/tutorials/meta.test.ts` ("5 is skipped") cover the flag.
- `deleteAccount` (`hooks/use-accounts.ts`) only removes the account from the
  app state. The client store keeps it, which is how step 6 still finds the
  address to show.

## Read in the code

`@openzeppelin/miden-multisig-client` 0.20.0, `dist/`:

- `signers/falcon.js` and `signers/ecdsa.js`: `FalconSigner` and `EcdsaSigner`
  take an `AuthSecretKey` and sign everything locally (request authentication,
  proposals, lookups, session grants). No wallet, no prompt.
- `client.js`: `create` and `load` call `signer.bindAccountKey(midenClient,
  accountId)`, which inserts the secret key in the client's keystore under the
  guardian wallet's id. It returns early when the key is already bound to that
  account and throws when it is bound to another one. So a sandbox wallet's key
  can't double as the signer; the signer gets its own key.
- `signers/miden-wallet.js`: the `localAuthSigner` delegate covers request
  authentication, lookups and sessions only. `signCommitment` (proposals) still
  goes to the wallet. It is not a way around Bread's refusal, and the earlier
  notes that named it as one were wrong.
- `client.d.ts`: `recoverByKey(signer)` asks Guardian's `/state/lookup` for the
  accounts a key authorizes and returns `{ accountId, state }[]`.

`@miden-sdk/miden-sdk` 0.18.2:

- `AuthSecretKey.rpoFalconWithRNG()`, `.ecdsaWithRNG()`, `.serialize()`,
  `.deserialize(bytes)`.
- `client.keystore`: `insert`, `get(commitment)`, `getCommitments(accountId)`,
  `getAccountId(commitment)`, `remove`.

Guardian's own `examples/web` (v0.20.0, `src/lib/initClient.ts`) starts in
"Local" mode: it generates a Falcon and an ECDSA key in memory and defaults to
Falcon. That is the path this plan takes, with ECDSA (decision 1).

The playground's side:

- A saved project and a tutorial snapshot are the app state plus the client
  store dump, secret keys included (`docs/claude/saved-projects.md`). A key in
  the keystore therefore follows Save, Open and Resume with no new code.
- Project links carry no keys (`spec/project-links.md`).

## Design

### The signer key

- One key per guardian wallet, generated at deploy:
  `AuthSecretKey.ecdsaWithRNG()`, wrapped in an `EcdsaSigner`. The scheme
  passed to `guardianClient.getPubkey` and to `create` (`signatureScheme`) is
  `"ecdsa"`.
- It lives in the client keystore and nowhere else, put there by
  `bindAccountKey`. It never goes in `State`: the state is persisted in clear
  and feeds project links.
- To sign later, the app reads it back:
  `keystore.getCommitments(guardianWalletId)`, then `keystore.get(commitment)`,
  then `new EcdsaSigner(key)`.
- The account in `State` gains nothing secret. `isMultisigSigner` needs a
  synchronous answer, so `AccountMultisig` gets a `signerKeyHeld: boolean`,
  set at deploy and at restore. A guardian wallet from an older state (signed
  by Bread) has it unset: its actions stay hidden, as for any non-signer
  today.
- The cache scope key becomes `workspaceRun:networkId`.

### Showing the key

The Guardian tab of a guardian wallet's page gets a "Signer key" row, next to
the signer commitments: a "Copy signer key" button and one line saying that
whoever has this key controls the wallet. The key is copied as the hex of
`serialize()`: 33 bytes for ECDSA, so 66 characters. The row doesn't render
it; step 6's fallback does. The row shows only when `signerKeyHeld`.

### Restore

"Restore guardian wallet" asks for a name and the signer key, no address. The
app builds the signer from the pasted key, calls `recoverByKey`, and loads the
account it returns (`multisigClient.load`, then the existing
`importMultisig` path). No match: "No guardian wallet is backed up for this
key." Several matches: restore each one not already in the workspace, named
"Name", "Name 2"…

### Menu

Both items lose `disabled={!connectedWallet?.isPrivate}`. They stay hidden on
`mmck` (no Guardian there) and become hidden on Mainnet (`mm`): the endpoint
serves Testnet only (decision 5).

### What is removed

`MidenWalletSigner`, `hooks/use-miden-wallet.ts`, the `useWallet` import in
`use-multisig.ts`, and the commented-out signer inputs in the deploy dialog.

## The tutorial, step by step

Seven steps, as now, so `stepCount` doesn't move. `requiresWallet` and
`unavailable` go. The initial state keeps the MDN faucet account only.

1. **Deploy a guardian wallet.** The current introduction (what Guardian is,
   why a private account needs a backup), then: a guardian wallet has a signer
   key, which the Playground generates for you, and Guardian's key. Create new
   account, "Deploy guardian wallet", name it, open its page. Done when the
   path is the guardian wallet's page (today's step 2 check).
2. **Save the signer key.** Open the Guardian tab, click "Copy signer key",
   keep it somewhere. This key is the one thing Guardian doesn't hold and
   can't give back. Done when the Guardian tab is open: the copy itself can't
   be observed.
3. **Mint.** Unchanged.
4. **Propose.** Unchanged minus the Bread prompts.
5. **Sign and execute.** Unchanged minus the Bread prompts. The sentence about
   Guardian's signature and yours stays. "Next step" deletes the guardian
   wallet from the Playground; it no longer disconnects a wallet.
6. **Restore.** "You lost your device." Create new account, "Restore guardian
   wallet", paste the signer key. The fallback the step offers today for the
   address becomes one for the key: "If you didn't save it, here it is", read
   from the keystore (`getCommitments` on the guardian wallet the client store
   still holds, found by `GUARDIAN_WALLET_CODE`). The simulated loss is as soft
   as today's, where the address is offered the same way (decision 4).
7. **Done.** The three lessons, with "Signer" reworded to "signer key". The
   closing paragraphs stay, and so does `GuardianInfo`: without Bread connected
   it invites to connect it, which is now optional.

Someone who resumes a run saved before this change holds a Bread-signed
guardian wallet, or is on a step that no longer matches. Steps 2 to 6 show a
"Restart the tutorial" alert when the workspace has a guardian wallet without
`signerKeyHeld`, on the model of `missing-scripts-alert.tsx`.

Copy rules: `docs/claude/tutorial-copy.md` (`ButtonName` for "Create new
account", `<em>"…"</em>` for menu items and labelled buttons, no reference to
a place that only exists on desktop).

## Decisions

"Decided" marks the ones the user took on 2026-12-02. The others are
recommendations, which the plan above assumes.

1. **Scheme: ECDSA.** Changed by the spike, where both schemes passed every
   check. A serialized Falcon secret key is 1282 bytes, 2564 hex characters to
   copy, paste and show in step 6; an ECDSA one is 33 bytes, 66 characters.
   Falcon's only argument was matching the sandbox wallets, which the user
   never sees here.
2. **The key lives in the keystore only.** The alternative, a copy in `State`,
   would leak it through `localStorage` and project links.
3. **Restore by key alone**, through `recoverByKey`. The alternative is address
   plus key: two things to save, and a weaker lesson. The spike showed the
   hosted Guardian's lookup works, from a fresh profile too.
4. **Decided: the simulated loss keeps the key in the keystore**, so step 6 can
   offer it back to a reader who skipped the copy. Removing it would be more
   honest and would strand them.
5. **Decided: on Mainnet, the two guardian menu items follow the endpoint.**
   The app has one `VITE_GUARDIAN_ENDPOINT_URL`. Until now the items needed a
   connected private Bread account, which kept them out of reach in practice;
   without that gate they would be one click away on a network the endpoint
   may not serve. The spike checked: `https://guardian.openzeppelin.com/status`
   reports `"environment": "testnet"`, so PR A hides them on `mm`. If a
   Mainnet endpoint is configured one day, they come back with it.
6. **Existing Bread-signed guardian wallets stay listed, without actions.** No
   migration, no deletion.
7. **Decided: two PRs** (below), so the sandbox change can be checked before
   the tutorial is turned back on.

## For the agent implementing this

Read first, in this order:

- `CLAUDE.md`, then the area guides it points to for this work, all in
  `docs/claude/`: `tutorial-copy.md`, `phone-layout.md`, `ui-components.md`,
  `saved-projects.md`, `upgrading-miden.md` (its tutorial 5 paragraph).
- `apps/web/e2e/README.md` for how the specs run.
- `spec/upstream-sdk-issues.md`, finding M5, for the history of the break.

Running it locally:

- The web app on port 3000 (`pnpm dev` in `apps/web`) and the API on 3001
  (`pnpm dev` in `apps/api`, Docker services up). Tutorial 5 itself needs no
  API, but the full tutorial run in PR B does.
- The Guardian endpoint is `VITE_GUARDIAN_ENDPOINT_URL`, set in
  `apps/web/.env.development.local`. That file is gitignored: a git worktree
  doesn't have it, and without it the app falls back to
  `http://localhost:3002`, where nothing listens.
- The specs run on Testnet for real: minutes per test, and the prover or the
  RPC time out now and then (one retry is built in).
- Don't edit `apps/web` or stash while a Playwright run is going: Vite reloads
  the pages under test.
- Before a PR: `pnpm lint` (it also checks Markdown formatting; fix with
  `pnpm exec oxfmt <files>`), `pnpm typecheck`, the unit tests, then the e2e
  runs each PR lists. CI runs lint, typecheck and unit tests only.

Rules of this repo that apply here:

- `packages/ui/src/components` is stock shadcn: never edit it. Layout goes in
  `className` at the call site.
- Below 768 px the app has a phone layout: after a layout change, run the
  `e2e/mobile` projects and keep every page from overflowing down to 320 px.
- The app shell's static module graph imports nothing from `@miden-sdk/*`:
  `meta.ts` is in it, the tutorial's steps are not.
- An address the app shows comes from `accountAddress` (`lib/web-client.ts`),
  not `normalizeAccountId`. Step 6 uses the latter today; it stops showing an
  address, so the call goes.
- Analytics events never carry an id, an address or an error text. The signer
  key goes in no event, no log and no toast.
- Work on a branch in the main checkout, one PR per section below, opened
  against `walnuthq/miden-playground`. Don't merge: a merge deploys to
  production.

## Step 0: spike results

Run on 2026-12-02 against Testnet and `https://guardian.openzeppelin.com`
(server 0.20.0): a throwaway module imported from the dev server into a blank
page on the app's origin, driven by headless Chromium, once with a
`FalconSigner` and once with an `EcdsaSigner`. It used the app's own
`createMidenClient("mtst")`, `initMultisigClient` and `requestTokens`. Both
runs passed every check.

1. **Deploy.** `create` then `registerOnGuardian` succeed, in 1 to 2 s.
2. **The key is in the shared store.** The multisig client's `MidenClient`
   opens `MidenClientDB_mtst`, the database the app's client uses. A second
   client read the same key back (`getCommitments` + `get`), again after a
   page reload, and `load` worked with a signer rebuilt from it. `MidenClient`'s
   keystore calls `getPublicKeyCommitmentsOfAccount` and
   `getAccountAuthByPubKeyCommitment` on its `WasmWebClient`, the type the
   React SDK hands the app, so the app's client can read it the same way.
3. **Save and Open.** The key is in the `exportStore` dump (tables
   `accountAuth` and `accountKeyMapping`) and is read back after
   `importStore`.
4. **Fund, propose, sign, execute.** The faucet's note is consumable after
   about 10 s; propose and sign take under a second each, execute 4 to 5 s.
   The wallet ends at nonce 1 with 9.999874 USDCx: the fee came out of the
   note, as step 5's copy says. The client ran in the default worker mode, so
   the multisig client's `useWorker: false` advice doesn't apply to us.
5. **Recover by key.** `recoverByKey` returns the account, on the same store
   and in a fresh browser profile, where `load` then binds the key.
6. **Networks.** The endpoint's `/status` reports `"environment": "testnet"`.

Two things to know when building:

- **A restore on a fresh profile lags an execution by a few seconds.** Asked
  right after `executeProposal` returned, Guardian still served the previous
  state (nonce 0, empty vault); 3 s later it served the new one. On the same
  store the local copy is ahead and wins, which is the tutorial's case (the
  client store keeps the account). So step 6 and PR A's sandbox e2e are not
  affected, but a test that restores into a new browser context must wait for
  the nonce, not assume it.
- **Two clients on one store log a warning** ("Store "MidenClientDB_mtst" is
  already open in client #1"). The app already runs this way today (its client
  plus the multisig client's); nothing new, and nothing failed because of it.

The spike's files are not in the repo. It left two throwaway guardian wallets
on Testnet.

## PR A: guardian wallets without Bread

- `hooks/use-multisig.ts`: the signer from the keystore, a new key at deploy,
  `signerKeyHeld`, the scope key, `importMultisig` by key.
- `lib/types/account.ts`: `signerKeyHeld` on `AccountMultisig`.
- `lib/multisig-signer.ts` (new): generate, read back, parse a pasted key
  (hex, with or without `0x`, surrounding spaces trimmed; a clear error on
  anything `AuthSecretKey.deserialize` refuses).
- The menu (no wallet gate, hidden on `mmck` and `mm`), the restore dialog (a "Signer key" field in
  place of "Address"), the "Signer key" row, the removals.
- Unit tests for the key parsing. An e2e in a sandbox on Testnet: deploy, copy
  the key, delete the account, restore by key.
- `e2e/mobile` projects, and the Guardian tab read at 320 px with the new row.
- Tutorial 5 stays `unavailable` in this PR.

## PR B: the tutorial

- The seven steps and the restart alert.
- `meta.ts`: drop `requiresWallet` and `unavailable`, and reword the tagline or
  description if they still read as "your Bread Wallet".
- `e2e/tutorial-5-…spec.ts` on plain `@playwright/test` (no Bread fixture, no
  `test.fixme`), reading the key from the clipboard or from step 6's fallback.
  Delete `e2e/tutorial-unavailable.spec.ts`; `meta.test.ts` keeps its
  mechanism test on a made-up flag, and its "as shipped" case changes.
- Docs: `docs/claude/tutorial-copy.md` (5 leaves the `requiresWallet` list),
  `docs/claude/upgrading-miden.md` (the tutorial 5 paragraph: what to check on
  a multisig client bump is now the local signers, not Bread),
  `spec/upstream-sdk-issues.md` (M5: no longer blocks anything here), the
  `apps/web/e2e/README.md` (5 leaves the list of Bread specs, and its
  "skipped for now" paragraph goes), the `tutorials-qa` skill if it lists 5 as
  a Bread tutorial.
- Local e2e for tutorials 1 to 12, then prod after the deploy.

## Out of scope

- Several signers, thresholds above 1, signer changes.
- A wallet as the signer. If Bread ships dedicated Guardian requests and the
  multisig client adopts them, it can come back as an option next to the local
  key.
- Guardian sessions: without prompts there is nothing for them to save.
- Guardian on MockChain.

## Upstream

`0xMiden/wallet#2491` still deserves an answer: that dedicated requests are
what a dApp would need, and that the playground no longer waits for them.

## What shipped

Where the build differs from the plan above:

- The key's hex parsing is in `lib/utils/signer-key.ts`, not
  `lib/multisig-signer.ts`: the unit tests run on plain node, which can't load
  the SDK. It also checks the length (66 hex characters), for a clearer error
  than `AuthSecretKey.deserialize`'s.
- The app's client reads the key back (`getPublicKeyCommitmentsOfAccount`,
  `getAccountAuthByPubKeyCommitment`), not the multisig client's
  `MidenClient`: opening the Guardian tab then calls no Guardian endpoint.
- The account page's tabs row wraps: a guardian wallet now shows "Create new
  transaction" next to its three tabs, wider than a 320 px phone. The Guardian
  tab's labels and commitments wrap too, so the "Copy signer key" button stays
  in view there.
- The send path of the transaction dialog asked for Bread before reaching the
  guardian wallet branch: the check moved to Bread's own branch.
- `e2e/guardian-wallet.spec.ts` is PR A's sandbox spec (about 15 s on
  Testnet), with the Guardian tab read at 320 px through `atPhoneWidth`.
- The `e2e/mobile` run on 2026-12-02: `mobile-chrome` and `mobile-small` pass;
  `mobile-safari` fails every test with "WebClient worker failed: the worker
  script failed to run", on `main`'s code too (local Vite on port 3010).
- PR B: the steps from 2 to 6 show the restart alert
  (`signer-key-alert.tsx`). The e2e for tutorial 5 copies the key in step 2,
  checks that step 6 offers the same key, and restores with it (about 30 s on
  Testnet). The `meta.ts` tagline says "a private wallet", not "your private
  wallet". No e2e reaches the restart alert: it needs a state saved before the
  change.
