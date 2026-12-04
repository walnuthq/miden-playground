# Miden Bank: private withdrawals

Status: shipped. Written 2026-11-27 at `83e2d107`, built 2026-12-01 with
decisions 1 to 3 as recommended, as #904 (merged and deployed 2026-12-01,
`b9b51998`). Decision 1's encoding was revised by #911 (merged 2026-12-03,
`069219d2`). The bank spec passed against production on 2026-12-01 (with
`--trace=off`, see below). Never checked: a private withdrawal on the
MockChain sandbox.

## Why

The Rust Miden Bank let the depositor choose a public or a private P2ID note
for a withdrawal. The MASM rewrite (#896) paid only publicly, because nothing
in the app delivered a private note the bank creates. A private note's details
never go on chain, only its commitment: its creator hands the details to the
recipient off chain, through the note transport (`https://transport.miden.io`
on testnet). The bank's transactions run in the playground's own client (a No
Auth account it tracks), so the playground has to send the note.

## Decisions

1. **The request says which note type.** First built as a `private` bool
   (`1 - private` in the note script). Revised 2026-12-03 (#911) to the
   protocol's values: the request stores `note-type` (0 private, 1 public), a
   field type the form bounds at 1 and labels like the Invoke form's
   `NoteType (0 PRIVATE, 1 PUBLIC)`. The reason for the bool, a value the form
   can't get wrong, holds without two opposite encodings of one setting.
   `withdraw` takes the note type and asserts it is `NOTE_TYPE_PRIVATE` or
   `NOTE_TYPE_PUBLIC` (`output_note::create` panics on an unknown type).
2. **The app reads the delivery target from the transaction's own output**,
   generically, before `execute`: any transaction whose private output notes
   are P2ID notes gets them delivered through `privateNoteTarget`, not just a
   bank withdrawal. Stricter than planned: a target is given only when
   _every_ private output note is a P2ID note to the same account, because
   the SDK sends all of a transaction's private notes to the one target, so a
   private note of another kind would go to the wrong account. Otherwise
   nothing is sent, with a console warning. Rejected: the consumed note's
   sender (right only for request-and-reply notes).
3. **A failed delivery gives a toast that stays, with Resend**
   (`useResendPrivateNotes`), as for a failed example deploy. The transaction
   is already committed and the funds are in the private note, so the user
   must not lose the way to send it. The transaction is still recorded and its
   dialog closes.

## Findings

- Protocol 0.18: `Private = 0`, `Public = 1`. The standards'
  `p2id::prepare_note` doc comment saying "2 = private" is stale.
- Since SDK 0.17.2 a failed private-note send is final: `sync()` doesn't retry
  it.
- With a target, `useTransaction` waits up to 10 s for the commit before it
  relays; a slower commit rejects with a `PrivateNoteDeliveryError`
  (`commitment: "unknown"`, every note undelivered). So Resend isn't only for
  transport outages.
- The client's store holds the bank's private note in full
  (`p2id::prepare_note` stores the recipient's preimage), so
  `sendPrivateOutputNote` can relay it. A hex account id is enough as the
  target (the SDK makes it a `BasicWallet` address); the account needn't be in
  the store.
- Bread 1.18.3 fetches a private note from the transport and consumes it by
  itself. Bread can also take a note file directly
  (`adapter.importPrivateNote`), a fallback if the transport ever fails us.
- The transport's send request is
  `/miden.note_transport.v1.NoteTransportService/SendNoteWithProof`: aborting
  it with `page.route` forces a failed delivery. The bank spec uses that to
  test Resend (one 1 USDCX deposit withdrawn as 0.5 public, 0.25 private, and
  0.25 private with the send aborted then resent), checking Bread's balance
  after each.
- Production 2026-12-01: the bank spec failed twice only at teardown
  (`browserContext.close: ENOENT … .trace`, the body having run to the end)
  and passed with `--trace=off` (3.7 min). Unknown whether the `page.route`
  abort makes that teardown flake likelier.
- The MockChain sandbox must get no `privateNoteTarget`: with one, the hook
  would wait for a commit that only comes after `submitNewTransaction` proves
  the block, hang 10 s and reject. The code passes none there.

## Left out

- A private withdrawal on the MockChain sandbox: never checked, and what its
  mock transport does is unknown.
- Private deposit notes (Bread sending the deposit privately to the bank):
  whether the bank finds them consumable is unchecked.
- Several private targets in one transaction: `privateNoteTarget` can't
  express it; nothing is delivered until something needs it.
