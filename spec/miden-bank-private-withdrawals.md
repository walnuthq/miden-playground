# Miden Bank: private withdrawals

Status: built on 2026-12-01 (branch `feat/bank-private-withdrawals`), with
decisions 1 to 3 taken as recommended. What differs from the plan below is in
"What was built", at the end. The plan was written 2026-11-27 at `83e2d107`.
Reviewed 2026-12-01 at `ac5faeb5` (SDK 0.18.2, Bread 1.18.3): none of the files
named here changed, and the review's findings are marked "2026-12-01" below.
For an agent that hasn't seen the bank's MASM rewrite (#896): everything it
needs is below.

## Why

The Rust Miden Bank let the depositor choose whether the bank pays a
withdrawal back in a public or a private P2ID note. The MASM rewrite
(#896, deployed 2026-11-27) pays only in a public note: nothing in the app
delivers a private note the bank creates, so a private payment would never
reach the depositor's wallet. The user wants the choice back, in a version
where a private payment actually arrives.

A private note's details never go on chain, only its commitment. Whoever
creates it must hand the details to the recipient off chain: on Miden, through
the note transport service, `https://transport.miden.io` on testnet. Here the
bank's transactions run in the playground's own client (the bank is a No Auth
account the playground tracks), so the playground has to send the note.

## What exists today

- **The bank** (`apps/api/examples/miden-bank`, docs in
  `docs/claude/examples.md`):
  - `bank-account/bank_account.masm`: `withdraw(asset: Asset)` takes the
    amount from the sender's balance and moves the asset to a P2ID note
    built with `p2id::prepare_note`. The note's tag comes from
    `note_tag::create_account_target` on the depositor's prefix, and its
    serial number is the request's plus one.
  - The note type is the bank's constant `NOTE_TYPE_PUBLIC = 1`.
  - `withdraw-request-note/withdraw_request_note.masm`: 3 storage items,
    the faucet id (prefix, suffix) and the amount. It builds the asset with
    `fungible_asset::create` and calls `withdraw`.
  - Its typed storage is in `apps/api/examples/schemas.ts`. It holds while
    the source is the shipped one (`metadata.template =
    "bank-account/withdraw-request-note"`, `lib/package-metadata.ts`).
- **Note types in protocol 0.18:** `Private = 0`, `Public = 1`
  (`miden-protocol-0.18.0/src/note/note_type.rs:29-30`; MASM:
  `NOTE_TYPE_PRIVATE` and `NOTE_TYPE_PUBLIC` from
  `miden::protocol::note`).
  - The standards' `p2id::prepare_note` doc comment says "2 = private":
    that's stale. Don't trust it.
- **The app sends no private notes.**
  - The commented-out `clientSendPrivateNote` in
    `apps/web/lib/web-client.ts:633` explains why, and names the SDK's
    way: `useTransaction({ privateNoteTarget })`, then on a
    `PrivateNoteDeliveryError` resend the undelivered notes with
    `useResendPrivateNotes`.
  - Since SDK 0.17.2 a failed send is final: `sync()` doesn't retry it.
- **Every transaction the app submits** goes through
  `useTransaction().execute({ accountId, request })` in
  `submitNewTransaction` (`apps/web/hooks/use-transactions.ts:224`). The preview's
  `transactionResult` is there too.
  - `ExecuteTransactionOptions.privateNoteTarget` (`@miden-sdk/react`
    0.18 `dist/lazy.d.ts:620`) takes one target per transaction.
  - It's checked before anything executes. After the transaction
    commits, the hook delivers its private output notes to that target.
  - 2026-12-01, read in `dist/lazy.mjs`: with a target, the hook waits up
    to 10 s for the commit before it relays (`waitForTransactionCommit`). If
    the commit takes longer it rejects with a `PrivateNoteDeliveryError`
    (`commitment: "unknown"`, every note undelivered). So the Resend path of
    decision 3 isn't only for a transport outage.
  - It relays with `client.sendPrivateOutputNote(noteId, address)`, from the
    store: a note the store holds no details for fails with "output note has
    no details to relay" (step 0, question 1).
- **Bread can take a note file directly** (2026-12-01):
  `adapter.importPrivateNote(bytes)`, already used in
  `hooks/use-consume-notes.ts:58` for notes imported from a file. It's a
  way around the transport if step 0's question 2 fails, at the cost of a
  click and a wallet popup. Not planned here.
- **The app receives private notes:** `client.fetchPrivateNotes()` in
  `apps/web/hooks/use-app-state.ts:293`. Tutorial 3 ("Private transfers") has
  Bread send a private P2ID note to a Para wallet in the app.
- **Bread 1.18.3, the pinned version, likely receives them too.** Its bundle
  (`.bread-wallet/extension`) configures `https://transport.miden.io` for
  testnet and calls `fetchPrivateNotes`. Nothing in this repo has tested
  Bread receiving a private note: step 0 checks it.
- **e2e:** `apps/web/e2e/example-miden-bank.spec.ts` initializes the bank,
  deposits 1 USDCX from a new Bread wallet (the `bread` fixture,
  `e2e/bread.ts`), withdraws it with a withdraw request note, and checks
  that the balance entry is gone and the vault empty.
  - It doesn't check that Bread received the payment.

## Step 0: spike (no PR)

Answer these before writing anything. Stop and report if any answer is no.

1. **Can the app send the bank's private P2ID note in full?** The app needs
   the note's details, not only its header.
   - `p2id::prepare_note` stores the recipient's preimage in the advice map
     (`note::compute_and_store_recipient`), so the executor should be able
     to rebuild the whole note.
   - Check: from a withdrawal executed with a private note type, does
     `transactionResult.executedTransaction().outputNotes()` give a full
     note rather than a partial one?
2. **Does Bread receive a private P2ID note sent to it through the
   transport?** Do it by hand in the browser: send a note from an app
   account to the Bread wallet with `client.sendPrivateNote`, then check that
   Bread shows the note or the balance.
   - The recipe is in `docs/qa` and the memory notes on Bread in agent-browser.
   - If Bread doesn't fetch the note, stop: the feature can't work
     end to end, whatever the app does.
3. **Does `privateNoteTarget` work with the hex id of an account the app
   tracks only as a connected wallet** (the "Bread Wallet" row)? Or does it
   need a bech32 address with routing parameters?
   - Answered 2026-12-01 by reading the SDK: a hex id is accepted, and
     becomes `Address.fromAccountId(id, "BasicWallet")` (`parseAddress`). The
     account needn't be in the store. Whether Bread listens on that address
     is question 2.

## Decision 1: how the request says private

- **a. A `bool` field, `private`** (recommended). The withdraw request's
  storage grows to 4 items: the faucet id, the amount, and `private` (0 or 1;
  the form's `bool` type, label "Bool, 0 or 1"). The note script turns it
  into a note type, `1 - private`.
  - Hard to get wrong in the form.
  - Its description says the payment then reaches the depositor only
    through the note transport.
- **b. A `u8` field, `note-type`**, with the protocol's values (0 private,
  1 public). It's closer to the protocol and to the Rust version. But it
  takes any value up to 255, and `output_note::create` panics on an unknown
  type, so the bank must assert 0 or 1.

Either way, `withdraw` takes the note type next to the asset:
`withdraw(asset: Asset, note_type: felt)`, 9 inputs. The bank checks it's
`NOTE_TYPE_PRIVATE` or `NOTE_TYPE_PUBLIC`, imported from
`miden::protocol::note`; that replaces its own constant.

## Decision 2: who the app delivers private notes to

The target must be known before the transaction executes.

- **a. Read it from the transaction's own output** (recommended). In
  `submitTransaction`, before `execute`:
  - list the preview's private output notes whose script root is P2ID's;
  - read each one's target from its storage, `[suffix, prefix, salt, salt]`;
  - if there's exactly one target, pass it as `privateNoteTarget`.

  This is generic: any transaction that creates private P2ID notes gets
  them delivered. Examples are a bank withdrawal, or an invoked procedure
  that sends a private note. The rule lives in one small helper with unit
  tests.

- **b. The sender of the consumed note**, when the transaction consumes one
  note and creates private notes. It's simpler, but it's right only for
  request-and-reply notes like this one.

With several targets in one transaction, `privateNoteTarget` can't express
it: deliver nothing, and warn in the log. That's out of scope until
something needs it.

## Decision 3: what a failed delivery does

**Recommended: a toast that stays, with a Resend action.**

- The action calls `useResendPrivateNotes().resend` with the error's
  `{ transactionId, notes: undelivered }`, as
  `EXAMPLE_DEPLOY_FAILED_TOAST` does for a failed example deploy
  (`hooks/use-examples.ts`).
- The transaction is already committed: the funds are in the private note,
  so the user must not lose the way to send it.
- Also log the note's id and the target in the console.

## Shape: one PR, after the spike

1. **MASM** (`apps/api/examples/miden-bank`):
   - `withdraw` takes the note type and asserts it.
   - The withdraw request reads its fourth storage item and passes the
     note type.
   - Update the headers and the stack comments.
2. **Schema:** add the field to `examples/schemas.ts`.
3. **Check:** run `pnpm templates:check`. It launches the bank and fails if
   the withdraw note loses its typed storage.
4. **Web:**
   - the delivery in `submitTransaction` (decision 2);
   - the failed-delivery toast (decision 3);
   - unit tests for the target helper (`lib/utils`, plain node, no SDK
     import: pass it felts).
5. **Copy:**
   - the bank's description (`apps/web/lib/examples/meta.tsx`): withdrawals
     are paid publicly or privately;
   - the Miden Bank section of `docs/claude/examples.md`: it says
     withdrawals are public only.
6. **e2e:** add a private withdrawal to `example-miden-bank.spec.ts`:
   - deposit 2 USDCX;
   - withdraw 1 publicly and 1 privately;
   - assert that Bread's USDCX balance goes back up both times, which the
     spec doesn't check today.
   - Read the balance as `bread.fund()` waits for one (`e2e/bread.ts`).
   - The deposit limit is 1,000,000 base units per deposit: use two deposit
     notes, or raise the limit and update the docs.

## Tests and verification

- `pnpm lint`, `pnpm typecheck`, and `pnpm --dir apps/api test` /
  `pnpm --dir apps/web test`.
- `pnpm templates:check` against the local API (`apps/api`, port 3001).
- The bank spec on testnet with local servers: web on 3000, API on 3001.
  - The local API refuses more than 30 requests a minute: run the spec
    alone.
  - `bread.fund()` sometimes times out on the testnet faucet: rerun.
- After the deploy, the bank spec against
  `PLAYWRIGHT_BASE_URL=https://playground.miden.xyz`.
- By hand on production: a private withdrawal arrives in Bread. Also check
  a failed delivery: block `transport.miden.io` with the browser's request
  blocking, then check that the toast's Resend delivers the note.

## Out of scope

- **Private deposit notes:** Bread sending the deposit note privately to the
  bank. The app already fetches private notes for its accounts
  (`use-app-state.ts:293`). Whether the bank then finds them consumable is a
  separate check.
- **Private withdrawals on the MockChain sandbox (`mmck`):** it has no
  wallet to pay. Its mock client is created with a transport
  (`createMockClient(chain, transport)`, `lib/miden-client.ts`); what that
  transport does is unchecked. Make sure the delivery code is a no-op there,
  and doesn't fail the run (`docs/claude/mockchain-sandbox.md`).
  - 2026-12-01: that means passing no `privateNoteTarget` on the mock
    client. With one, the hook waits for the commit before
    `submitNewTransaction` proves the block, so it would hang 10 s and then
    reject.
- **Several private targets in one transaction** (decision 2).

## Sizing (coarse)

Spike: half a day, most of it in Bread. PR: a day, including the e2e work.

## What was built (2026-12-01)

- **Step 0 was run through the real flow**, the bank spec on testnet with a
  new Bread 1.18.3 wallet, rather than by hand. All three answers are yes:
  the store holds the bank's private note in full, Bread fetches it from the
  transport and consumes it by itself, and a hex id is enough as the target.
- **Decision 1a:** the `private` bool. `withdraw` takes a `NoteType`, which
  the Invoke form labels.
  - Revised 2026-12-03 to the protocol's values: the request stores
    `note-type` (0 private, 1 public), a field type of its own that the form
    bounds at 1 and labels as the Invoke form labels a `NoteType`
    (`NoteType (0 PRIVATE, 1 PUBLIC)`). 1a's reason, a value the form can't
    get wrong, holds without `1 - private` and two opposite encodings of one
    setting.
- **Decision 2a, stricter:** `privateNoteTarget` gives a target only when
  every private output note is a P2ID note to the same account. The SDK
  sends all of a transaction's private notes to the one target, so a private
  note of another kind next to a P2ID one would have gone to the wrong
  account. Otherwise nothing is sent, with a warning in the console.
- **Decision 3:** the toast with Resend. The transaction is still recorded
  and its dialog closes.
- **e2e:** one deposit of 1 USDCX, withdrawn in three notes: 0.5 publicly,
  0.25 privately, and 0.25 privately with the first `SendNoteWithProof`
  request aborted, then resent from the toast. Bread's balance is checked
  after each. That covers the failed delivery the plan left to a hand check.
- **Not checked:** a private withdrawal on the MockChain sandbox, where the
  code passes no target. After the deploy, the bank spec against production.
