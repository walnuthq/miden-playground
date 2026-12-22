# Bread Wallet as the signer of guardian wallets, again

Status: plan, nothing implemented (user's decision, 2026-12-22: spec first, no
build yet). Written 2026-12-22 at `7bb3d004`, after a spike run the same day
on the local branch `spike/bread-guardian-signer` (Bread 1.19.7, multisig
client 0.22.0, hosted Miden Guardian 0.22.0, Testnet). The spike's code is a
reference, not a base: none of it merges as is.

The plan comes first ("What to build" to "Left out"). The evidence follows,
from "Versions tested" on: what the spike ran, what each Bread prompt shows,
and the answers to the eight questions it was asked.

All paths below are under `apps/web` unless they start with `spec/`, `docs/`
or `.bread-wallet`.

## What to build

In a Testnet sandbox, "Deploy guardian wallet" lets the user choose who signs:
the Playground's key (today's behaviour, and still the default) or the
connected Bread Wallet. A Bread-signed guardian wallet is used like the
others, from the same menus, and each signature is asked of Bread. "Restore
guardian wallet" can restore what the connected Bread account signs for. A
Guardian session keeps the prompts down to the ones that matter.

Tutorial 5 doesn't change, and neither does anything about the Playground's
key.

## Why, and why not more

- It works: the spike ran the whole flow on an ECDSA and a Falcon Bread
  account, with private and public guardian wallets
  ([Results](#results)).
- Bread's "Cosign multisig proposal" popup is the best view of a proposal the
  playground can show: a real wallet naming the assets, the fee and the notes
  it is about to cosign.
- Next to the key, not in place of it. Bread costs 5 prompts for tutorial 5's
  flow with a session (11 without) against none. Its key belongs to one Bread
  install and Bread rotates it, which orphans the guardian wallet
  ([question 6](#6-what-recovery-means)). And every Bread release could break
  tutorial 5 again, as 1.18.1 did.
- It is optional. Nothing is broken without it; the gain is the demonstration.

## Decisions for the maintainer

Each has a recommendation. 1 to 3 decide whether and when; the others shape
the build and can be taken as recommended.

1. **Build it at all?** Recommended: yes, as below. "No" means deleting the
   spike branch and keeping this file as the record.
2. **Now, on `window.midenWallet`, or once the wallet adapter exposes the two
   requests?** `@miden-sdk/miden-wallet-adapter` 0.19.2 has neither. Recommended:
   now. The provider is the object the adapter connects, the app already reads
   it (`window.d.ts`), and the calls sit in one module that moves to the
   adapter in a few lines when it catches up.
3. **A Guardian session by default?** It is what brings 11 prompts down to 5,
   and nine of the eleven are raw JSON nobody will read. But its grant covers
   "every account this signer cosigns on this Guardian, now or later", for up
   to 8 hours, signed by a key kept in the browser. Recommended: yes, always,
   on Testnet; asked for 1 hour rather than the 8-hour maximum
   (`ttlSeconds`), with an "End Guardian session" action. Revisit before any
   Mainnet endpoint.
4. **How the scheme is found.** A page can't read it from Bread
   ([question 2](#2-which-bread-accounts-work)). Recommended: one lookup the
   first time a Bread key is used, trying ECDSA then Falcon on the signer's
   "select falcon" error (1 prompt on an ECDSA account, 2 on a Falcon one, so
   a first deploy is 3 prompts and tutorial 5's flow 6), and remembering the scheme per key
   commitment in `localStorage`. A deployed wallet's scheme is read from its
   state, never guessed. The alternative, asking the user to pick, puts a
   question in the dialog that most users can't answer.
5. **Where the choice shows.** Recommended: sandboxes on Testnet only. Hidden
   in tutorials (tutorial 5 teaches the key), on Mainnet and MockChain (no
   Guardian there, as today). Offered but disabled, with the reason, when Bread
   isn't connected or is too old.
6. **Storage mode.** Recommended: private, as today. The spike's public run
   passed with the same prompts; a switch in the dialog is a follow-up nobody
   has asked for.
7. **Older Bread-signed guardian wallets** (listed without actions since
   #906). With the signer check below they get their actions back by
   themselves when the connected Bread key is still their signer and Miden
   Guardian still holds them. Recommended: accept that, add no migration, and
   keep tutorial 5's "This tutorial has changed" alert for runs saved before
   #907.
8. **The warning.** Recommended: one sentence in the deploy dialog when Bread
   is chosen, and on the Guardian tab: "Only this Bread Wallet account can use
   this guardian wallet. If Bread Wallet changes its key, the guardian wallet
   can no longer be used."
9. **Tutorial 5.** Recommended: no change. A closing sentence pointing at the
   Bread option is PR 4, optional.
10. **Analytics.** Recommended: none. An event would need a new allowlisted
    name and field for one bit of information.

## Design

### Who signs for a guardian wallet

Today `isMultisigSigner` is `multisig.signerKeyHeld`. It becomes a question
with three answers, decided by a pure function on the state and the connected
Bread key, with no new field:

- `"key"`: `signerKeyHeld` is set.
- `"bread"`: it isn't, and the connected Bread account's key commitment is one
  of `multisig.config.signerCommitments`.
- `null`: neither. The wallet stays listed without actions, as today.

The spike's `AccountMultisig.breadSigner` field goes: the signers are already
in the state, with their schemes (`config.signers`, `SignerSpec[]`; a state
saved by an older client may lack it, and then the scheme is found as in
decision 4). This is also what gives older Bread-signed wallets their actions
back (decision 7), and what makes a project link opened by someone else show
the wallet without actions.

### Modules

- `lib/utils/guardian-signer.ts`, SDK-free and unit tested on plain node, like
  `lib/utils/signer-key.ts`:
  - `guardianSigner(multisig, breadCommitment)`: the three answers above.
  - `signerScheme(multisig, commitment)`: the scheme stored for a signer, or
    null.
  - `toCosignature(answer)` and `toHex(bytes)`: Bread's byte arrays to the hex
    strings the multisig client takes.
  - `breadSupportsGuardian(provider)`: both functions are there.
  - `breadGuardianError(error)`: the sentence for the user
    ([Messages](#messages)).
  - `rememberedScheme` and `rememberScheme(commitment, scheme)`: decision 4's
    memory, over a `Storage` passed in.
- `lib/bread-guardian-signer.ts`: `breadSigner(scheme)` builds the multisig
  client's `MidenWalletSigner` on `window.midenWallet`, with the mapping
  above, and `discoverScheme(lookup)` runs decision 4. It imports the multisig
  client, so it is only reached from `hooks/use-multisig.ts` and stays out of
  the app's entry graph, like `lib/multisig-signer.ts`.
- `hooks/use-bread-signer.ts`: the connected Bread account's key commitment,
  or null, and whether Bread supports the requests. It must be reactive: read
  from the adapter on its `connect`, `disconnect` and `accountChange` events
  (the removed `hooks/use-miden-wallet.ts` at `2a28ba8f^` shows the events),
  not from `window.midenWallet` at render as the spike does.
- `hooks/use-multisig.ts`:
  - `createMultisig({ name, threshold, signer: "key" | "bread" })`.
  - `loadMultisig` picks the signer with `guardianSigner`, and the scheme from
    the state.
  - `importMultisig` takes `{ name, signerKey }` or `{ name, fromBread: true }`.
  - `isMultisigSigner` keeps its name and its callers, and answers from
    `guardianSigner`.
- `lib/multisig-cache.ts` and `lib/multisig-client.ts`: the cached `Multisig`
  is keyed by account and signer commitment, since a cached one keeps the
  signer it was loaded with. Miden Guardian's key is asked per scheme
  (`getPubkey(scheme)`) when a wallet is deployed, and memoized per scheme in
  the scope, instead of once per scope in the one scheme the scope was created
  with: the Playground's key is Falcon and Bread's default is ECDSA.
- `window.d.ts`: the provider's `address`, `signBytes`, `requestGuardianAuth`
  and `requestMultisigProposalApproval`, the last two optional.

### The session

- Started right after `registerOnGuardian` on a deploy, never before: a
  session started first fails the registration with a 403
  ([question 4](#4-do-sessions-bring-that-down)).
- Resumed, or started, before `load` when a Bread-signed wallet is loaded, and
  before the reads of `recoverByKey`'s matches on a restore.
- Stored with the multisig client's `IndexedDbSessionKeyStore`, so a reload
  costs no prompt. `confirm: () => true`: Bread shows the grant itself.
- `onEnded` with `expired`, `revoked` or `rejected` shows a toast; the next
  action asks for a new grant.
- "End Guardian session" on the Guardian tab calls `endSession` (no prompt).
  Disconnecting Bread ends it too.
- One session per Bread key, shared by the guardian wallets it signs for, as
  the grant's scope says.

### The UI

- **Deploy dialog** (`components/accounts/deploy-multisig-dialog.tsx`): a
  "Signer" choice, "Playground key" (default) or "Bread Wallet", shown per
  decision 5. The description follows the choice, and Bread's carries
  decision 8's warning. Today's description names the Playground's key: change
  it only when Bread is chosen, and grep `components/tutorials` for it.
- **Restore dialog** (`components/accounts/import-account-dialog.tsx`): the
  same choice in the guardian variant. With Bread chosen the "Signer key"
  field is gone and nothing is pasted.
- **Guardian tab** (`components/account/account-multisig-information-table.tsx`):
  a "Signer" row for a Bread-signed wallet, in place of the "Signer key" row:
  "Bread Wallet", the warning, and "End Guardian session" while one is
  running. For a wallet nobody here signs for: "Connect the Bread Wallet
  account that signs for this guardian wallet." when Bread could be the
  signer.
- Nothing else moves: the proposals table, the consume menu and the send
  dialog already go through `loadMultisig` and `isMultisigSigner`.
- The dialogs are non-modal and must fit a phone: check both at 320 px
  (`docs/claude/phone-layout.md`).

### Messages

`breadGuardianError` maps what the spike saw; anything else is shown as is.

| What happened                                 | What Bread or the signer says                                    | What the user reads                                                             |
| --------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| A prompt was rejected, or its popup closed    | `NOT_GRANTED`                                                    | "You declined the request in Bread Wallet."                                     |
| Bread's key changed since the site connected  | `NOT_GRANTED: … everyday key changed after this site connected…` | "Bread Wallet's key has changed. Disconnect Bread Wallet and connect it again." |
| Another Bread account is connected            | `… does not match the connected account key`                     | "The connected Bread Wallet account doesn't sign for this guardian wallet."     |
| Bread has neither request (1.19.5 and before) | none: found before any call                                      | "Update Bread Wallet to 1.19.7 or later to sign for a guardian wallet."         |
| Nothing is backed up for the key              | an empty `recoverByKey`                                          | "No guardian wallet is backed up for this Bread Wallet account."                |
| The session ended                             | `onEnded`                                                        | "Your Guardian session has ended. Bread Wallet will ask to start a new one."    |

Bread 1.19.6 has both functions and fails every `requestGuardianAuth`: it
can't be told from 1.19.7 and gets whatever error it gives. The extension
updates itself, so this fades.

Branch on Bread's `NOT_GRANTED` prefix and on the two phrases above. They are
Bread's wording at 1.19.7 (`src/lib/miden/back/dapp.ts`): the unit tests pin
them, and a Bread bump re-reads them.

## PR 1: who signs, without Bread

No behaviour change for a wallet on the Playground's key; older Bread-signed
wallets don't get actions yet, since nothing can sign for them.

- `lib/utils/guardian-signer.ts` with `guardianSigner`, `signerScheme`,
  `toCosignature`, `toHex`, `breadSupportsGuardian`, and their unit tests,
  written first.
- `lib/multisig-cache.ts`: the signer's commitment in the cache key.
  `lib/multisig-client.ts`: Miden Guardian's key per scheme.
- `hooks/use-multisig.ts`: `isMultisigSigner` through `guardianSigner`, with a
  Bread commitment of null for now.
- Checks: `pnpm test`, `guardian-wallet.spec.ts`, the tutorial 5 spec.

## PR 2: Bread signs

- `lib/bread-guardian-signer.ts`, `hooks/use-bread-signer.ts`, the rest of
  `lib/utils/guardian-signer.ts` (`breadGuardianError`, the scheme's memory),
  `window.d.ts`.
- `hooks/use-multisig.ts`: the three entry points take Bread; the session.
- The deploy dialog, the restore dialog, the Guardian tab.
- `e2e/bread-guardian-wallet.spec.ts`, from the spike's spec: deploy with
  Bread, mint, propose, sign, execute, reload, delete, restore from Bread,
  with the count of Bread prompts asserted for each step (3 for the deploy on
  a new key: the lookup, the registration, the grant; then 0, 1, 0, 0, and the
  restore's). A second test rejects a prompt and reads the message. The
  spike's popup recorder moves into `e2e/bread.ts` as `bread.answerAll`,
  which returns what each popup showed.
- Checks: the new spec, `guardian-wallet.spec.ts`, the tutorial 5 spec, the
  other Bread specs (the fixture changed), `e2e/mobile`, `quick-run.spec.ts`
  (the new spec takes its `test` from `./bread`), `vite build`.

## PR 3: docs

- `docs/claude/upgrading-miden.md`: the Guardian bullet. On a Bread bump, read
  `src/lib/adapter/midenWindowObject.ts` and the two requests in
  `src/lib/miden/back/dapp.ts` at the new tag, and run the new spec; on a
  multisig client bump, read `dist/signers/miden-wallet.js` too.
- `apps/web/e2e/README.md`: the new spec in the list of Bread specs, and
  `bread.answerAll`.
- `spec/guardian-tutorial-local-signer.md`: "Left out" points here.
- `spec/upstream-sdk-issues.md`, M5: shipped.
- This file, condensed once it ships: status, decisions, what was left out,
  the findings.

Can ride with PR 2 if it stays small.

## PR 4, optional: tutorial 5's last step

One sentence on the "done" step: a sandbox can deploy a guardian wallet signed
by Bread Wallet. `docs/claude/tutorial-copy.md` first.

## Tests

Unit, on plain node (`pnpm test`), written before the code:

- `guardianSigner`: key held; Bread's commitment among the signers, in either
  case of hex; among the signers but the key is held too (the key wins); not
  among them; no Bread connected; a wallet with no signers.
- `signerScheme`: from `config.signers`; missing from an older state.
- `toCosignature`: bytes to `0x` hex, the public key kept only when present.
- `breadSupportsGuardian`: no provider, one function, both.
- `breadGuardianError`: each row of the messages table, and an unknown error
  passed through.
- The scheme's memory: remembered per commitment, another commitment unknown.

E2E, on Testnet with the Bread fixture: the two tests of PR 2. Guardian
proposals and wallet approvals are never retried in place
(`e2e/README.md`, "Failures and retries").

Not automated: the key rotation (it takes Bread's scheme switch, 19 to 37 s
and a funded wallet; the spike's test stays in its local branch as a recipe), a
session's expiry, an older Bread.

## Checks before merging PR 2

- By hand in a browser with a real Bread: deploy with Bread, read each popup,
  sign and execute a proposal, reload, end the session, and act again.
- Lock Bread and act: the spike couldn't lock it from the fixture
  ([question 5](#5-rejections-a-locked-wallet-another-account-an-older-bread)).
  Add its message to the table if it isn't `NOT_GRANTED`.
- A single-key Bread account, if one can be made: not run by the spike.
- The built app (`vite build`, then serve it): the multisig client's chunk
  still loads only when a guardian action runs.

## Left out

- Replacing the Playground's key, and any change to tutorial 5 beyond PR 4.
- Several signers, thresholds above 1, signer changes. A second signer is what
  would protect a Bread-signed wallet from a key rotation; it is its own
  project.
- Mainnet and MockChain, as today.
- `revokeAllSessions` (wallet-signed, to run twice 10 minutes apart): a UI for
  a compromised session key isn't worth it on Testnet.
- A public guardian wallet (decision 6).
- The other wallets the multisig client has signers for (Para, Ledger).
- Posting the upstream drafts at the end of this file: the maintainer's call.

## Versions tested

| Piece                                 | Version                                                          |
| ------------------------------------- | ---------------------------------------------------------------- |
| Bread Wallet                          | 1.19.7 (`.bread-wallet/version`), SDK 0.19.2, Playwright fixture |
| `@openzeppelin/miden-multisig-client` | 0.22.0                                                           |
| Miden Guardian (hosted)               | 0.22.0, commit `9adf3e17b563`, `environment: testnet`            |
| `@miden-sdk/miden-sdk`                | 0.19.2                                                           |
| `@miden-sdk/miden-wallet-adapter`     | 0.19.2 (exposes neither request)                                 |

No newer release of Bread or of the Guardian packages existed on 2026-12-22.

## What the spike is

Its code is on the local branch only, `spike/bread-guardian-signer` (commit
`5d40fbb9`), which isn't pushed: the paths below exist there, not on `main`.

- `apps/web/lib/spike/bread-guardian-signer.ts`: a `MidenWalletSigner` built on
  `window.midenWallet`, with the mapping from the multisig client's README
  (`requestMultisigProposalApproval` to `requestProposalApproval`, byte arrays
  to hex). It logs each request made to Bread in `window.__breadGuardianLog`,
  never a signature.
- `apps/web/hooks/use-multisig.ts`: with `localStorage`
  `spike:bread-guardian-signer` set to `ecdsa` or `falcon`, "Deploy guardian
  wallet" signs with Bread, a wallet deployed that way loads with Bread, and
  "Restore guardian wallet" takes `bread` in place of a key.
  `spike:bread-guardian-session` = `1` starts or resumes a Guardian session,
  `spike:bread-guardian-storage` = `public` deploys a public guardian wallet.
  Without the flag nothing changes.
- `AccountMultisig.breadSigner` (`lib/types/account.ts`): the key commitment
  that signs, so the actions show only while that Bread account is connected.
- `apps/web/e2e/spike-bread-guardian.spec.ts`: four tests, skipped unless
  `SPIKE_BREAD_GUARDIAN=1`. It answers Bread's two new confirmation pages and
  records what each showed.

```sh
cd apps/web
SPIKE_BREAD_GUARDIAN=1 pnpm test:e2e --project=chromium spike-bread-guardian
# variants: SPIKE_SESSION=1, SPIKE_STORAGE=public,
#           SPIKE_BREAD_FALCON=1 SPIKE_SCHEME=falcon
```

## Results

Every row was run, one run each, on a new Bread wallet (the fixture's default:
a Guardian-backed private account). "Prompts" are Bread confirmation popups.
"Time" is the app's wait with a script confirming each popup in about half a
second: a person adds their own reading time per prompt.

### By action

| Action                                    | Prompts, no session                         | Prompts, session       | Time         |
| ----------------------------------------- | ------------------------------------------- | ---------------------- | ------------ |
| Deploy (create, register, sync)           | 2: register, read state                     | 2: register, the grant | 2.4 to 3.4 s |
| Open the Guardian tab                     | 0                                           | 0                      | none         |
| Propose to consume a note                 | 1: push the proposal                        | 0                      | 0.7 to 1.6 s |
| Sign a proposal                           | 2: approve the proposal, push the signature | 1: approve             | 1.5 to 2.6 s |
| Execute a proposal                        | 2: read, push the delta                     | 0                      | 3.3 to 6.0 s |
| Reload, then propose a send (P2ID)        | 2: read state, push the proposal            | 0                      | 4.9 to 5.9 s |
| Restore in a new sandbox                  | 4: lookup, then 3 reads                     | 2: lookup, 1 read      | 3.0 to 4.2 s |
| **Tutorial 5's flow** (deploy to restore) | **11**                                      | **5**                  |              |

The playground's key does all of it with no prompt. The session's restore could
be 1 prompt: the spike resumes the session after `recoverByKey`, which reads
each account it found.

### By account type

| Bread account                                 | Guardian wallet | Result                                                                                                                                      |
| --------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Guardian-backed, private, ECDSA (the default) | private         | Full flow passed, with and without a session                                                                                                |
| Same                                          | public          | Full flow passed, same prompts                                                                                                              |
| Guardian-backed, private, switched to Falcon  | private         | Full flow passed, same prompts (the switch itself: 19 to 37 s in Bread)                                                                     |
| Single-key (not Guardian-backed)              |                 | Not run: the onboarding the fixture drives only makes Guardian-backed accounts. Read: Bread signs with the account's own key, either scheme |
| Public Bread account                          |                 | Not run. Read: nothing on Bread's path depends on its account's storage mode                                                                |

## The 8 questions

### 1. Does the full flow work?

Yes, run end to end on Testnet with Bread 1.19.7: create, register on Miden
Guardian, sync, a consume-notes proposal, a P2ID proposal, sign, execute, and
`recoverByKey` in a new sandbox of the same browser. The smallest case (connect,
build the signer, one authenticated lookup) passed on the first try.

Confirmed from the brief's known facts:

- Connecting through the adapter sets `address` and `publicKey` on
  `window.midenWallet`, the same object: no second connection.
- `publicKey` is a 32-byte key commitment. On a Guardian-backed account it is
  the "everyday" (hot) key's, which is what both requests check.
- The provider has `requestGuardianAuth` and `requestMultisigProposalApproval`,
  and no `requestProposalApproval`: the mapping is needed.
- With `requestProposalApproval` present the client calls `signProposal`, never
  `signCommitment`.
- ECDSA: Bread's answer carries the compressed public key, and the signer
  checks it against the commitment and keeps it. The spike passes no public key
  and never needed one.

### 2. Which Bread accounts work?

See the table above. What a page can't learn before a first signature is the
**scheme**: the connect answer is a commitment, the same 32 bytes for ECDSA and
Falcon, and `requestGuardianInfo` doesn't say. Deploying needs it up front (the
account stores each approver's scheme, and Miden Guardian's own key is asked
for in that scheme). A wrong guess costs one prompt and gives a clear error:
"MidenWalletSigner: the wallet signed with ecdsa but this signer is configured
for falcon; select ecdsa." So a real build guesses ECDSA (Bread's default),
retries on that error, or first makes a lookup, which also tells the user what
is already backed up for their key. A deployed wallet's scheme is in its state
(`config.signers`), so loading never guesses.

### 3. How many prompts, and what does each show?

Counts are in the first table. Every authenticated Guardian request prompts,
reads included. Three kinds of popup, all with the requesting site, the network
and the Guardian endpoint:

- **"Cosign multisig proposal"** (`requestMultisigProposalApproval`): the
  multisig account, the proposal commitment, and a readable summary: "You
  Receive 10 USDCX" or "You Send 1 USDCX", the fee, each input and output note
  with its type and id, the storage slots changed. This is the good one: the
  user sees what they sign.
- **"Authorize Guardian request"** (`requestGuardianAuth`, an account request):
  the target account, a timestamp and the request's payload as raw JSON, for
  instance `{"account_id":"0x…"}` for a read, or the same with
  `delta_payload`, `signature` or a base64 account for a write. Nothing says
  "read" or "write" in words. Nine of the eleven prompts are this one.
- **"Look up Guardian account"** (a lookup): the signer commitment and a
  timestamp. **"Delegate Guardian session"** (a grant): the session key, its
  validity, and its scope in full.

Each prompt is its own popup window. Unattended they add about half a second
each; the cost is the user's attention, and after the third identical "Authorize
Guardian request" they will stop reading them.

### 4. Do sessions bring that down?

Yes: one grant, then the session signs reads, proposal pushes, signature pushes
and delta pushes. What is left is one prompt per approval (the point of the
wallet), the registration, the grant and the lookup. After a reload the session
resumes without a prompt.

- **Lifetime**: the server's maximum, 8 hours (`max_ttl_seconds: 28800`); the
  client asks for the maximum by default.
- **Scope**: "Every account this signer cosigns on this Guardian, now or later,
  until this grant expires". Wider than one guardian wallet.
- **Storage**: a non-extractable WebCrypto P-256 key in IndexedDB
  (`IndexedDbSessionKeyStore`), per origin. A saved project or a project link
  doesn't carry it.
- **Revocation**: `endSession` ends this one without a prompt;
  `revokeAllSessions` is wallet-signed (one prompt) and, per the README, should
  be run again 10 minutes later. Neither was run.
- **A trap**: a session started before the wallet is registered fails the
  deploy with "GUARDIAN HTTP error 403: You're not an authorized signer for
  this account", after the grant prompt only. Started right after
  `registerOnGuardian` it works. Draft report below.

### 5. Rejections, a locked wallet, another account, an older Bread

- **Reject a prompt** (run): the request fails with `NOT_GRANTED`, and the app
  shows it raw: "Guardian wallet couldn't be restored. NOT_GRANTED". The dialog
  stays open. It needs a sentence of its own.
- **Wrong scheme** (run): the error quoted in question 2, after one prompt.
- **Bread's key changed since the site connected** (run, after a scheme
  switch): refused before any prompt, "NOT_GRANTED: This Guardian account's
  everyday key changed after this site connected. Reconnect the site, then try
  again." A reload isn't enough: disconnect and connect.
- **Another Bread account** (read, plus the run above): the provider follows
  the account, so `publicKey` becomes the new account's. The spike hides the
  guardian wallet's actions when the connected commitment isn't its signer's
  (seen after the reconnect). A request made anyway with the old commitment is
  refused: "Guardian signer commitment does not match the connected account
  key".
- **Locked wallet** (not run: no way found to lock Bread from the fixture).
  Read: Bread's popup asks to unlock, then shows the request. `e2e/bread.ts`
  notes that a popup that has to unlock first closes without handling its
  request, which would surface as `NOT_GRANTED`.
- **Older Bread** (read at the tags): 1.19.5 has neither function, so checking
  for the two functions detects it. 1.19.6 has both and fails every
  `requestGuardianAuth` (not run), so the check can't tell it from 1.19.7; the
  extension updates itself, so few users stay on it.

### 6. What recovery means

With the playground's key, the user copies the key and anything that has it can
restore the wallet. With Bread there is nothing to copy: restoring means
connecting the Bread account whose current everyday key is the signer. That key
belongs to one Bread install, and Bread replaces it.

Run: a guardian wallet deployed on Bread's ECDSA key; then Bread's own
"Switch signature scheme" (to Falcon). After a reconnect the connected
commitment is a new one, the guardian wallet has no actions, and the lookup
answers "No guardian wallet is backed up for this key." The wallet and what it
holds are out of reach from the playground.

Read, not run: Bread's types say a seed-phrase recovery leaves a Guardian
account without its old everyday key ("the on-chain hot signer's secret is
unrecoverable"), and another device can rotate it. Bread can export and import
the everyday key as a private-key pair, which would be the user's backup.

The way out is a second signer or a signer change before the rotation, and the
playground offers neither. So "wallet backup using Miden Guardian", tutorial
5's lesson, is weaker with Bread as the one signer: Miden Guardian keeps the
state, but access depends on a key the user never sees.

### 7. Reloads, saved projects, the multisig cache

- **Reload** (run): works. Bread reconnects by itself, the wallet loads again
  on the next action: 2 prompts without a session, none with one.
- **Saved project** (run): saved, left for a new sandbox, opened again: the
  guardian wallet has its actions once Bread is connected. The state carries
  what is needed (the signer's commitment); no key is involved, so a project
  link opened by someone else shows the wallet without actions, which is right.
- **Cache** (read): `lib/multisig-cache.ts` is scoped by workspace and network.
  Two things break with a second kind of signer. The scope's client is created
  with one scheme, used to ask for Miden Guardian's key, and Falcon (the local
  key) and ECDSA (Bread's default) need different ones: the spike adds the
  scheme to the scope key, a real build would ask for the key per deploy. And a
  cached `Multisig` keeps its signer: after an account switch it would sign
  with the old commitment and be refused, so the cache key needs the signer's
  commitment too.

### 8. Replace, offer next to it, or leave out?

The second row is the plan above.

| Option                       | Code                                                                                                                                         | Tests                                                                                             | Tutorial 5                                                            | Maintenance                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Replace the playground's key | The signer, sessions, error messages, a migration for wallets on the local key                                                               | Both guardian specs move to the Bread fixture (a wallet onboarded per test, popups)               | Rewritten again: no key to copy, step 2 and step 6 lose their subject | Every Bread release can break the tutorial, as on 2026-11-22; recovery depends on Bread's device key     |
| Offer it next to the key     | The signer module, a signer choice in the deploy dialog, "Restore from Bread Wallet", sessions, messages, cache keyed by signer: about 3 PRs | One Bread spec (the spike's, trimmed) and unit tests on a fake provider; the two local specs stay | Unchanged; at most a closing sentence                                 | One more Bread-dependent spec; direct use of `window.midenWallet` until the adapter exposes the requests |
| Leave it out                 | Delete the spike                                                                                                                             | None                                                                                              | Unchanged                                                             | None; the doc line in `upgrading-miden.md` stays as it is                                                |

**Older Bread-signed guardian wallets**: in principle yes. Their state holds
`config.signerCommitments`, so the same check (is the connected commitment a
signer?) would give them their actions back, with no migration. Not run: none
was at hand. It only helps if Miden Guardian still holds the account and Bread
still holds that key; a wallet deployed before Bread 1.18.1 on a since-rotated
key stays without actions.

## What was run and what was only read

Run: everything in the two results tables but the two rows marked "Not run";
the rejection, the wrong scheme, the changed key, the reload, the saved
project, the session's failure before registration, the key rotation.

Read only: a single-key and a public Bread account, a locked wallet, an account
switch without a rotation, Bread 1.19.5 and 1.19.6, seed recovery and the
everyday key's export, `endSession` and `revokeAllSessions`, older Bread-signed
guardian wallets. Sources: the multisig client's `dist/signers/miden-wallet.js`,
`dist/client.d.ts` and README; Bread at `v1.19.7` (`b46b579e`):
`src/lib/adapter/midenWindowObject.ts`, `src/lib/miden/back/dapp.ts`,
`src/lib/miden/back/vault.ts`, `src/lib/miden/guardian-auth/digest.ts`,
`src/lib/shared/types.ts`.

The runs left about ten throwaway guardian wallets on Testnet and on the hosted
Miden Guardian.

## Drafts for upstream (not posted)

1. **0xMiden/wallet: tell a dApp the signer's scheme.** "After `connect`,
   `publicKey` is a 32-byte commitment, the same for ECDSA and Falcon. A dApp
   building a `MidenWalletSigner` for `requestGuardianAuth` has to pick the
   scheme before the first signature, and a wrong pick costs the user a prompt
   that ends in an error. Could the permission (or `requestGuardianInfo`) carry
   the account's signature scheme, and the ECDSA public key?"
2. **0xMiden/wallet: the account-request prompt.** "`requestGuardianAuth` with
   `kind: 'accountRequest'` shows the payload as raw JSON under 'Action:
   Account request', for a state read and for a delta push alike. One guardian
   wallet deploy, proposal, signature and execution is 7 such prompts without a
   session. A line naming the operation (read state, push proposal, push
   delta), or no prompt for reads, would make them readable."
3. **0xMiden/web-sdk: the wallet adapter.** "`@miden-sdk/miden-wallet-adapter`
   0.19.2 exposes neither `requestGuardianAuth` nor
   `requestMultisigProposalApproval`, which Bread's provider has since 1.19.6.
   A dApp has to call `window.midenWallet` beside the adapter."
4. **OpenZeppelin/guardian: a session started before registration.** "With
   multisig client 0.22.0 against server 0.22.0: `startSession(signer)` on a
   new client, then `create` and `registerOnGuardian`, fails with HTTP 403
   'You're not an authorized signer for this account'; the wallet is asked for
   the grant only. Starting the session after `registerOnGuardian` works. The
   README says registration always uses the wallet: is the order unsupported,
   or is a pre-registration request signed by the session?" Not traced further.
5. **OpenZeppelin/guardian: the 0.22.0 release notes** say the wallet side of
   the dedicated requests is unreleased. Bread 1.19.7 has it, and the flow
   passes against the hosted Guardian.
