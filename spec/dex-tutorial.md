# Tutorial 15: trade assets with swap orders (the standard PSWAP note)

Status: planned 2026-12-18, spike run the same day on `main` at `0dd19d57` (SDK `@miden-sdk/miden-sdk` 0.19.2, protocol 0.19.0). PR A (orders are read as orders) built on `feat/pswap-notes`, PR #959 opened 2026-12-18, not merged. PR B (place, fill and cancel) built on `feat/pswap-orders`, PR #960 stacked on #959, opened 2026-12-18, not merged. PR C (match two orders) built on `feat/pswap-match`, PR #961 stacked on #960, opened 2026-12-18, not merged. PR D (the tutorial) built on `feat/swap-tutorial`, PR #963 stacked on #961, opened 2026-12-18, not merged. The series is built, not merged. The spike's code is on the local branch `spike/dex-tutorial` (two commits, never to be merged), in the worktree `.claude/worktrees/dex-spike`. Four stacked PRs, in order, one agent each, merged together at the end. The decisions at the end were all settled as recommended by the user on 2026-12-18, matching included.

What PR A found:

- **Exports for PR B.** `StandardNote` (`lib/types/note.ts`) is now `PaymentNote | SwapOrderNote`. `SwapOrderNote` is `{ kind: "pswap"; creatorId; requestedFaucetId; requestedAmount; orderId; depth; paybackType }`: ids written as `senderId` is, `requestedAmount` in base units and `orderId` as decimal strings, `depth` the SDK's `parentDepth()` (0 for the order as placed), `paybackType` a `NoteType`. The offered side is the note's one fungible asset. Tell an order in the app state with `swapOrder(note)` (`lib/utils/swap-order.ts`, SDK-free), which takes any note with `standard` and `fungibleAssets` (an `InputNote`, or a `TransactionNote` of a transaction's inputs or outputs) and returns a `SwapOrder` (`creatorId`, `offeredFaucetId`, `offeredAmount: bigint`, `requestedFaucetId`, `requestedAmount: bigint`, `orderId`, `depth`, `paybackType`) or undefined. The same module has `fillPayout({ offered, requested, fill })` (divides by `max(fill, requested)`, as the script does, so an over-fill pays the whole offered asset), `remainderOf({ offered, requested, fill })` (`{ offered, requested }` or undefined for a full fill), `matchFills(a, b)` (`{ fillA, fillB }`, each order's `note_fill`, or undefined), `mayFillOrder(order, accountId)`, `mayCancelOrder(order, accountId)`, `mayExecuteMatch(a, b, accountId)`, `SwapOrderLineage` with `swapOrderStatus(order, lineage, format)` ("Open: 60 TKA for 15 TKB", "Filled", "Cancelled"), and `SWAP_ORDER_CONSUME_ERROR`. In `lib/web-client.ts`: `isSwapOrderRecord(record)` and `clientGetSwapOrderLineage({ client, orderId })` (null for an order the client didn't create). `hooks/use-swap-order-lineage.ts` reads it for a page, again whenever a note of the order changes state; `lib/utils/note.ts` has `offersPlainConsume(note)`, which the note page and the Notes table use.
- **The built-in.** `lib/types/default-scripts/pswap.ts` holds `pswap.masm` at v0.19.0 verbatim, with the basic wallet as its one dependency, as `p2id`. No test pinned the built-ins' roots before: `note-roots.test.ts` now loads the SDK's Node binding (1.7 s) and checks `p2id`, `pswap`, `fee-sponsorship` and `tx-fee` against `NoteScript.*().root()` (`upgrading-miden.md` says what to do when it fails).
- **The generic consume.** Done in `clientGetConsumableNotes`, which feeds the dialog from all three of its entries (the account page's menu, the accounts table, the dialog's own select step): `select-consumable-notes-combobox.tsx` is unchanged. The note page's "Consume note with …" and the Notes table's "Consume note" are hidden for an order too. Not covered: `useTutorialSetup` consumes whatever `client.getConsumableNotes` lists for its Wallet A; harmless today (no order exists during a setup), but PR D's setup should skip orders.
- **The lineage line** links to the tip whenever this note isn't it: "current note" while open, "last note" once filled or cancelled.
- **Checked on the SDK's Node binding**, with a real order on a mock chain (the calls of `decodeSwapOrder`, `isSwapOrderRecord`, `clientGetSwapOrderLineage`): the decode from a note and from an input note record, the note still usable after it, the order listed as consumable for its creator and for the holder of the requested asset and filtered out for both, a remainder decoded at depth 1 with the creator unchanged, the lineage open at 60 for 15, and `undefined` for an untracked order. The Node binding's objects have no `free()`; the browser's do, which is what the app calls. **Not checked in a browser**: no UI can place an order before PR B, so the note page of an order, its lineage line and the hidden Consume were never seen rendered, on desktop or at 320 px (the order id and addresses wrap, `break-all` and `wrap`). PR B's e2e and phone specs are the first to show them.

What PR B found:

- **UI names for PR D's copy and e2e.** A wallet's transaction menu, on its page ("Create new transaction", icon-only below `lg`) and in the Accounts table's row menu ("Open menu"), has the item **"New swap order"** (on `mmck`, for accounts with `basic-wallet`). It opens the Create Transaction dialog titled **"Configure swap transaction"**, with the fields **"Offered asset"** (a dropdown of the account's assets, "Select asset" until picked, items "MDN · 1,000"), **"Offered amount"**, **"Requested asset"** (the workspace's faucets by symbol, the offered one left out) and **"Requested amount"**, a line "The order is a public note holding the offered asset, and its paybacks are public notes too.", a refusal in an `alert` under them, and **"Preview"**; then **"Preview swap transaction"** and **"Submit"**. An order's note page has, next to the Information tab, **"Fill order"** and **"Cancel order"** (icon-only below `lg`, like "Consume note with …": name them with `ButtonName`). "Fill order" shows while the order is open (`isOpenOrder(note, spentNoteIds(transactions))`, `lib/utils/note.ts`: not consumed as the notes list says, nor by a transaction of the app state, which the notes list shows a sync later) and a wallet other than the creator exists; it opens **"Configure fill transaction"** with **"Filling account"** (wallets but the creator; the first holding the requested asset is picked) and **"Amount of GLD"** (the requested symbol), the line "You pay 10 GLD and receive 40 MDN; 60 MDN for 15 GLD stays open." (`data-testid="fill-order-summary"`; "…; the order is filled." for a full fill), then **"Preview fill transaction"**. "Cancel order" shows while the order is open and the creator is in the workspace, and goes straight to **"Preview cancel transaction"**. `TransactionType` gained `swap` ("Swap order"), `fill` ("Fill order") and `cancel` ("Cancel order"); they aren't offered in the dialog's own select step. Refusals read "The offered and requested assets must be different.", "The offered amount must be above 0.", "The requested amount must be above 0.", "The account holds only 1,000 MDN.", "The amount must be above 0.", "This order asks for 25 GLD at most.", "This fill is too small to receive anything.", "This order is no longer open." (the note was consumed while the dialog was open), and the parser's own messages. Back from either preview finds its form as it was left.
- **For PR C.** `hooks/use-transactions.ts`: `newSwapOrderTransactionRequest`, `newFillOrderTransactionRequest`, `newCancelOrderTransactionRequest` (each builds and executes, for the preview). `lib/utils/swap-order-form.ts` (SDK-free but for the amount helpers, unit-tested): `SwapToken`, `validateSwapOrder`, `validateFill`, `swapOrderFailure(error)` (assertion `644413868907058392` → `FILL_BALANCE_ERROR`, else `executionError`'s message: add `4544980346559459778` there), and `previewFailure(transactionType)`, which the dialog passes as `TransactionPreviewForm`'s `describeError` so the Submit of a swap order describes its failure as its Preview does (add `match` to its set). `lib/utils/swap-order.ts`: `spentNoteIds(transactions)` and `SWAP_ORDER_GONE_ERROR`; `hooks/use-transactions.ts`: `orderNote`, which fill and cancel read their note through and which refuses one the store has consumed or is consuming: use both for a match. `swapToken(faucetId, token)` (a `FaucetToken` as the checks take it). The dialog's per-type forms (`SwapOrderForm`, `FillOrderForm`) own their state and render `id="create-transaction-configure-form"`, so a Match form slots in the same way (a `match` type, the note in `noteIds`, the dialog's `executingAccountId` as executor). Analytics: `place_swap_order`, `fill_swap_order`, `cancel_swap_order` (`network_id`, `outcome`), tracked by the dialog for its swap types (`swapOrderEvents` in `create-transaction-dialog/index.tsx`); a match is to count as `fill_swap_order`. The dialog now syncs `noteIds` from `openCreateTransactionDialog`.
- **e2e helpers** (`e2e/swap-orders.ts`): `openSwapAccounts` (MDN Faucet and GLD Faucet at 6 decimals, Wallet A with 1,000 MDN, Wallet B with 1,000 GLD, Wallet C empty, built through the UI by the first test of a run, then loaded from its saved state; `goToPage` and `openAccount` are in `projects-menu.ts` and `mock-chain.ts`), `assetAmount`, `expectBalances`, `consumeAllNotes`, `openSwapOrderForm`, `placeOrder`, `openOrderNote` (the one unconsumed `pswap` row of the Notes page), `orderStatus`, `openCurrentNote`, `openFillForm`, `pickFiller`, `fillOrder`, `cancelOrder`, `fieldButton`, `transactionPreview`, `openPreview` (a step that brings the dialog to its preview, through `act`), `previewAndSubmit`, `submitTransactionPreview` (through `submitDialog` with `MOCK_SUBMIT`). The specs start on the MockChain (`./mock-chain-start`) and on its empty sandbox: they need no counter packages.
- **Deviations.** The e2e is its own spec, `e2e/swap-orders.spec.ts`, not a part of `mockchain-sandbox.spec.ts` (which also runs against production, and is long already); the phone spec is `e2e/mobile/mobile-swap-orders.spec.ts`, in `mobile-small` too. The decoded storage table's value cell now wraps (`whitespace-normal`): the stock cell is `whitespace-nowrap`, so the order id's `break-all` and the creator's wrapping address never took effect, and the row ran off a 320 px and a 412 px screen (PR A's "not checked in a browser"); and `AccountAddress`'s `wrap` now also lets its link or button wrap (`whitespace-normal h-auto`): the button styles kept the label on one line, so the creator's address never wrapped. The swap and fill forms are their own components (`SwapOrderForm`, `FillOrderForm`) rather than branches of `create-transaction-configure-form.tsx`, kept mounted under the preview. Amount fields are text inputs (`inputMode="decimal"`) checked by the form, not number inputs, so a refusal is the form's sentence rather than the browser's tooltip.
- **Checked** in Chromium on a MockChain sandbox, in 6-decimal tokens: the worked example of "Spike findings, 2" with the same balances (A 900 MDN after placing; B 40 MDN and 990 GLD after a fill of 10; A 10 GLD after "Consume all notes", which consumed the payback only and left the remainder open; A 960 MDN after the cancel), the status line through it, the consume dialog listing nothing for Wallet B while the order is open, the refusals above in both forms, the creator missing from "Filling account"; a fill of 10.5 GLD (42 MDN, 58 for 14.5 left), a reload, a fill of 4.5 (18 MDN), a saved project left for a new sandbox and reopened, a fill of 2.5 and a cancel (A 930 MDN, B 70 MDN and 982.5 GLD). **Not checked**: the vault-short assertion through the UI (the form refuses it first; its mapping is unit-tested), a cancel or fill by order id (`buildPswapCancelByOrder` isn't used: a cancel is by note), an order whose faucet the workspace doesn't hold (none on `mmck`), private orders.

What PR C found:

- **UI names for PR D's copy and e2e.** An open order's note page has **"Match orders"** next to "Fill order" and "Cancel order" (icon-only below `lg`: name it with `ButtonName`). It shows only on `mmck`, while the note isn't consumed, when another open order offers what this one asks for and asks for what it offers **at the same price** (`matchFills` accepts it), and a wallet other than the two creators exists: an order at another price gets no button, and neither does an order with nothing on the other side. It opens the Create Transaction dialog titled **"Configure match transaction"**, with **"Other order"** (a dropdown of the orders at the same price, picked with the first; each reads "25 GLD for 100 MDN · Wallet B": what the other order offers, what it asks for, its creator) and **"Executing account"** (wallets other than the two creators; Wallet C in the tutorial's state), then the lines of what each creator receives (`data-testid="match-orders-summary"`, one `p` each): "Wallet A receives 25 GLD; the order is filled.", "Wallet B receives 100 MDN; the order is filled.", and "Wallet C pays nothing and receives nothing: each order fills the other."; for unequal orders "Wallet A receives 10 GLD; 60 MDN for 15 GLD stays open." The lines start with the order whose page opened the dialog. Then **"Preview"**, **"Preview match transaction"** ("2 notes will be consumed", "2 notes will be created", 3 with a remainder) and **"Submit"**. `TransactionType` gained `match` ("Match orders"), not offered in the dialog's select step. Refusals in the dialog's `alert`: "The other order is no longer open: pick another." (the picked order was consumed while the dialog was open), "No open order trades against this one at the same price." (none is left), "No wallet can execute this match: it must be neither creator.", "This order is no longer open."; a failed match whose assets don't balance reads "These orders don't settle against each other exactly." (assertion `4544980346559459778`, `swapOrderFailure`). Back from the preview finds the form as it was left. After the match the order's status line reads "Filled", and each creator's payback is a plain P2ID note that "Consume all notes" collects.
- **Code.** `lib/utils/swap-order.ts`: `matchCounterparts(noteId, openNotes)` (the open orders on the other side, each with its `fills` or undefined), `firstMatch(noteId, openNotes, walletIds)` (the button's decision and the dialog's first pick), `MatchFills`. `lib/utils/swap-order-form.ts`: `matchSummary`, `counterpartLabel`, `MATCH_SETTLE_ERROR`. `hooks/use-transactions.ts`: `newMatchOrdersTransactionRequest({ accountId, legs: [{ noteId, fill }] })` (the generic builder, note args `[0, fill, 0, 0]`, notes read fresh through `orderNote`). The form is `create-transaction-dialog/match-orders-form.tsx`, `noteIds` being `[this order, the other order]`. A match counts as `fill_swap_order`.
- **e2e helpers** (`e2e/swap-orders.ts`): `openOrderNoteOf(page, { creator, offers, count })` (the note page of one open order among `count`, by its Creator and Offers rows: the Notes table shows no assets and hides its Sender on a phone), `openMatchForm`, `pickCounterpart`, `pickExecutor`, `matchOrders(page, { counterpart, account, summary, created })`. The tests are "swap orders: match two orders through a third wallet" and "swap orders: remainders matched after a reload and a saved project" in `e2e/swap-match.spec.ts` (on `./mock-chain-start`, apart from `swap-orders.spec.ts` so that two workers share the four swap tests); the phone check is a step of `e2e/mobile/mobile-swap-orders.spec.ts`. `matchOrders` opens its preview through `openPreview` and submits through `submitTransactionPreview`, as PR B's helpers do.
- **Deviations.** The spec's design shows the button whenever an order on the other side exists and has the dialog say "These orders don't trade at the same price."; the button now waits for an order at the same price and a wallet that may execute it, so the tutorial never meets a dialog with nothing to pick (the review found the two readings at odds; the brief's "the button is absent when there is none" decided it). The executor's line in the summary is extra copy, for step 8's claim that its vault doesn't change.
- **Checked** in Chromium on a MockChain sandbox, in 6-decimal tokens, the spike's balances: equal orders (A: 100 MDN for 25 GLD; B: 25 GLD for 100 MDN) matched by Wallet C, then each creator's "Consume all notes": A 900 MDN and 25 GLD, B 100 MDN and 945 GLD (B also had a 30 GLD order open), C's vault empty; unequal orders (A: 100 MDN for 25 GLD; B: 10 GLD for 40 MDN), matched from B's order: A's remainder open at 60 MDN for 15 GLD, A +10 GLD and B +40 MDN after collecting, C still empty; the creators missing from "Executing account"; the 30 GLD order (another price) never offered, and no button with only it. The match dialog and its preview at 390, 412 and 320 px. Two remainders (A: 60 MDN for 15 GLD, B: 15 GLD for 60 MDN) matched after a reload and from a reopened saved project, each creator then collecting two paybacks. With the tab hidden, which stops the app's sync, an order cancelled a moment ago leaves the dialog's "Other order" list, and the last one leaves "Match orders", while their Notes rows still read unconsumed (`spentNoteIds`; with it taken out of either, the test fails). **Not checked**: the unbalanced-assets refusal through the UI (the dialog offers only orders that settle; its mapping is unit-tested), a match with Wallets A and B only (no button, by `firstMatch`, unit-tested), an order consumed while the dialog was open, a failed Submit of a match (`previewFailure` covers `match`, unit-tested).

What PR D found:

- **Wiring.** Tutorial 15, `swap-assets`, "Trade assets with swap orders", `advanced`, `mmck`, 8 steps (`components/tutorials/swap-assets/`); tutorial 14 now ends on "Next tutorial". Step titles: "Meet orders that live in notes.", "Place an order.", "Read the order.", "Fill part of it.", "Collect the payback.", "Cancel what is left.", "Place two opposite orders.", "Match them."
- **Completion** reads the app state only: `swap-assets/orders.ts` (SDK-free, unit-tested) finds Wallet A's orders, the fill that left a remainder (anyone but Wallet A consuming an order of Wallet A and creating one), its payback (`noteTargetId`), the cancel, an open pair and the match. The module orders transactions by `updatedAt` (their block, one per transaction on a MockChain), never by their place in `State.transactions`: a step that read the list's order once failed to complete after a resume.
- **The notes list lags a resume too.** The state saved on leaving can predate the sync that listed the remainder: right after the resume the Notes page lists the order as open and no remainder, until the next sync. The tutorial's links to a note page wait for the notes list (`note-link.tsx`); the e2e waits for both rows.
- **Setup.** `use-tutorial-setup.ts` takes a list per tutorial (`SETUPS`: faucets, then wallets, each funded from a faucet or not, committed or not); tutorial 15's is nine blocks. A funded wallet's consume skips swap orders (`isSwapOrderRecord`). Tutorials 1 and 2 build what they built before: their specs and the tests of `tutorial-setup.spec.ts` pass unchanged (its helpers now sit in `e2e/tutorial-setup.ts`). Tutorial 15's six setup tests are in `tutorial-15-setup.spec.ts`: in `tutorial-setup.spec.ts` they made it the longest file of the quick run (14 serial tests, 4.4 min on `chromium`).
- **Deviations.** Step 7 completes on two opposite open orders **at the same price** (`matchFills`), with a hint for opposite orders at another price: the spec's "each asking for the other's asset" would let a pair through that step 8's Match orders button never shows for. Step 6 also completes when the remainder was filled by someone else and Wallet A then cancels another order (its hint says so). Step 8 completes on a Wallet C transaction consuming two orders, and quotes what the pair's match creates (2 notes, or 3 when unequal orders at the same price leave a remainder) and, after it, whether an order stays open; step 7's hint quotes Wallet A's own price. Step 2 has no hint: other amounts are accepted and quoted. The ending also says which wallet earns nothing (Wallet C), and that the Playground's orders set no minimum fill step.
- **A phone fix outside the tutorial.** `AccountAddress`'s tooltip (left open by Playwright's mouse after the match, on the note page's asset row) didn't wrap the address and, at `max-w-xs`, was as wide as a 320 px screen: the page overflowed on `mobile-safari` and `mobile-small`. It now wraps (`break-all`) and is capped at the screen's width less 2 rem, at the call site.
- **Not checked**: the by-hand run at 1440 and 320 px, and a leave and resume by hand; a resume in the middle of a step's dialog; the hints of steps 4 and 6 in a browser (unit-tested only).

What the pass over the whole stack found (2026-12-18, after PR D, commits on `feat/pswap-match` and `feat/swap-tutorial`):

- **An order's actions lagged its consume by a sync.** The note page showed "Fill order" and "Cancel order" for about 3 s after a fill or a cancel (the notes list marks a note consumed a sync later), and a click then failed with the SDK's own message. Now `spentNoteIds(transactions)` (`lib/utils/swap-order.ts`) hides the buttons and drops the order from the match form as soon as the transaction is in the app state, and `orderNote` (`hooks/use-transactions.ts`) refuses a consumed or processing record with "This order is no longer open." (`SWAP_ORDER_GONE_ERROR`), for a fill, a cancel and a match. Seen in a browser before the buttons were hidden: a cancel clicked right after a fill says "This order is no longer open."
- **A match of two remainders, after a reload and from a saved project**: checked by the second test of `e2e/swap-match.spec.ts` (Wallet B fills part of Wallet A's order, Wallet A part of Wallet B's, reload, save, new sandbox, reopen, Wallet C matches the two round-1 notes; A ends at 860 MDN and 35 GLD, B at 140 MDN and 965 GLD, C empty).
- **Step 5 quoted one note when "Consume all notes" took more.** After a full fill (the path step 4's hint sends the reader down) Wallet A is owed two paybacks: the step now quotes the notes the consume takes and what they carry (`collection` in `swap-assets/orders.ts`), and keeps those numbers once collected. **Step 8 lost its note count after an unequal match** (3 before, 2 after): it now reads the match's own notes.
- **Walked at 1440 px with other amounts** (200 MDN for 40 GLD, a full fill then a 12.5 GLD fill, an order at another price at step 7, unequal orders at step 8): every step quotes the reader's numbers, and the hints of steps 4 and 7 show. Screenshots of the phone run at 320 px and of both resumes were read: nothing overflows; right after a resume step 8's note link is plain text until the notes list catches up, as designed.
- **The mock client panic of the spike** (`ForestOutOfBounds`, in "Not checked" below) was fixed on `main` by #962 after the spike ran; it came into the stack by a merge of `main` on 2026-12-20, and no run of the series hit it.
- **Still unit-tested only**: the two assertion codes' sentences (`644413868907058392`, `4544980346559459778`). No form reaches them: each refuses the case first. The dialog isn't modal, so a balance or an order can change under an open preview; a failed Submit then reads the same sentence as the Preview (`previewFailure`). The codes themselves were read in a browser by the spike. Step 6's hint (the rest filled by someone else) is unit-tested only too.

## Why

GitHub issue #278 ("Building a simple DEX in Miden tutorial") waited on `0xMiden/miden-client#1544`, closed 2026-06-23: the client and the web SDK now ship the standard PSWAP (partial-fill swap) note, with request builders and order tracking. No official step-by-step PSWAP tutorial was found, so this one fills a gap. Issues #279 (a dApp walkthrough) and #280 (videos or posts) could reuse it.

Miden has no DEX contract to deploy for this: an order is a note. It carries the offered asset, and its script hands that asset to whoever brings the requested one, in whole or in part. The tutorial teaches that script as it stands; learners don't write it.

## PSWAP in one page

Sources, by authority: the script at our protocol version (`crates/miden-standards/asm/standards/notes/pswap.masm` in `0xMiden/protocol`, tag `v0.19.0`), the installed SDK's types, the SDK's own test (`crates/web-client/test/pswap_transactions.test.ts` in `0xMiden/web-sdk`, tag `v0.19.2`), the request builders (`crates/rust-client/src/transaction/request/builder.rs` in `0xMiden/miden-client`, tag `v0.19.2`), and the protocol's script tests (`crates/miden-testing/tests/scripts/pswap.rs`).

- **The note.** One fungible asset (the offered one) and 7 storage items: the requested faucet's id (suffix, prefix), the requested amount, a minimum fill step (0 from the SDK's builder), the payback note type, the creator's id (suffix, prefix). Script root `0x8caafbeead87a70f6b95ad35caf01fb33ed84e8b05190af0fbd5f67719323fed` (`NoteScript.pswap().root()`, and the value commented out as `PSWAP_NOTE_CODE` in `apps/web/lib/constants.ts`).
- **Note args** `[account_fill, note_fill, 0, 0]`, element 0 on top of the stack. `account_fill` is paid from the consumer's vault; `note_fill` comes from another note consumed in the same transaction.
- **A fill** of `f` against an order of `offered` for `requested` pays the consumer `floor(offered × f / requested)`, creates a P2ID payback note of `f` for the creator, and, when `f < requested`, a remainder PSWAP note with what is left of both sides. The rounding favours the creator.
- **The creator consuming the note** takes the offered asset back, whatever the args: that is the cancel.
- **Both fills at zero** is a full fill for anyone but the creator (the script's fallback for network transactions, which carry no args).
- **Order id.** The second element of the note's serial number, the same for the order, its paybacks and its remainders. A remainder is a new note with a new id, sent by the account that filled its parent, with a depth one higher.
- **The SDK** (`WasmWebClient`, the client the app uses): `newPswapCreateTransactionRequest(creator, offeredFaucet, offeredAmount, requestedFaucet, requestedAmount, noteType, paybackNoteType)`, `newPswapConsumeTransactionRequest(note, consumer, accountFill, noteFill)`, `newPswapCancelTransactionRequest(note, creator)`, `buildPswapCancelByOrder(orderId)`, `getPswapLineage(orderId)`, `getPswapLineages()`, `getPswapLineagesFor(creator)`, and `PswapNote.tryFromNote(note)` to decode an order. `@miden-sdk/react` has matching hooks (`usePswapCreate`…): not used here, the app submits through `submitNewTransaction` (`hooks/use-transactions.ts`), which proves the mock block and syncs.
- **A lineage** is the client's record of an order it created: state (Active, FullyFilled, Reclaimed), current tip note, remaining amounts. It is written when the order's transaction is applied and advanced by syncs.

## Spike findings

Two runs, both on a mock chain, SDK 0.19.2:

- `spec/dex-tutorial/spike.mjs` on the spike branch: the SDK's Node binding (`MockWasmWebClient`), as `spec/post-quantum-wallet-tutorial/spike.mjs` did. Run with `node spec/dex-tutorial/spike.mjs`.
- `apps/web/e2e/spike-pswap.spec.ts` on the spike branch: Chromium on a MockChain sandbox of the local app, every transaction built on the app's client and submitted by the app's `submitNewTransaction`, accounts created by the app's `newFaucet` and `newWallet`, through a spike-only `window.__spike` handle (`components/lib/spike-handle.tsx`). It ran in full four times (31 s, 2.8 min on a bad connection, 1.0 and 1.1 min), with the same balances and nonces each time.

Amounts below are whole tokens of two faucets with 0 decimals, TKA and TKB. Alice and Bob start with 1,000 TKA and 1,000 TKB; Carol holds nothing.

### 1. Setup: works

- A MockChain workspace holds two faucets and three wallets the app signs for. In the app: a faucet in 0.4 to 0.6 s, a wallet in 0.4 to 0.6 s, a mint and its consume in 0.3 to 0.4 s together. All five accounts are public.
- **No fee.** Every preview read "This transaction will not pay any fees", and every balance below is exact: nothing was deducted in any asset.
- Start-up state for the tutorial: two faucets, a Wallet A holding the first asset, a Wallet B holding the second, an empty Wallet C. `useTutorialSetup` (`components/tutorials/use-tutorial-setup.ts`) builds tutorial 2's the same way; it needs a second faucet, a funded second wallet and a third wallet.

### 2. Core flow: works, and matches the worked example

Order of 100 TKA for 25 TKB, public note, public payback. In the app (the Node run gave the same numbers):

| Step                                      | Alice           | Bob             | Notes created                                     |
| ----------------------------------------- | --------------- | --------------- | ------------------------------------------------- |
| start                                     | 1,000 TKA       | 1,000 TKB       |                                                   |
| Alice places the order                    | 900 TKA         | 1,000 TKB       | PSWAP, 100 TKA for 25 TKB, depth 0                |
| Bob fills 10 TKB                          | 900 TKA         | 40 TKA, 990 TKB | P2ID of 10 TKB to Alice; PSWAP, 60 TKA for 15 TKB |
| Alice consumes the payback                | 900 TKA, 10 TKB | 40 TKA, 990 TKB | none                                              |
| Alice cancels (`buildPswapCancelByOrder`) | 960 TKA, 10 TKB | 40 TKA, 990 TKB | none                                              |

- The lineage followed: Active depth 0 (100 for 25), Active depth 1 with the remainder as tip (60 for 15), then Reclaimed.
- Cancel by note (`newPswapCancelTransactionRequest` on the remainder) works too (Node run).
- A fill that doesn't divide: 7 TKB against 100 TKA for 30 TKB pays 23 TKA (`floor(700 / 30)`) and leaves 77 TKA for 23 TKB (Node run).
- A reclaimed lineage reports a depth one higher than its last note's (2 after a cancel at depth 1, 3 at depth 2). Don't show a lineage's depth once it is terminal.

### 3. Matching: works, through a third account

Built with the generic builder, since `newPswapConsumeTransactionRequest` takes one note:

```ts
const args = (accountFill: bigint, noteFill: bigint) =>
  Word.newFromFelts([
    new Felt(accountFill),
    new Felt(noteFill),
    new Felt(0n),
    new Felt(0n),
  ]);
const request = new TransactionRequestBuilder()
  .withInputNotes(
    new NoteAndArgsArray([
      new NoteAndArgs(orderA, args(0n, 25n)), // A asks for 25 TKB
      new NoteAndArgs(orderB, args(0n, 100n)), // B asks for 100 TKA
    ]),
  )
  .build();
```

No expected output recipients were declared, and none were needed.

- **Equal orders** (Alice: 100 TKA for 25 TKB; Bob: 25 TKB for 100 TKA), executed by Carol: 2 notes consumed, 2 P2ID paybacks created (25 TKB to Alice, 100 TKA to Bob), both lineages FullyFilled. Carol's vault stays empty and her nonce goes up by one. After each creator consumes their payback: Alice +25 TKB, Bob +100 TKA.
- **Unequal orders** (Alice: 100 TKA for 25 TKB; Bob: 10 TKB for 40 TKA), args `(0, 10)` and `(0, 40)`: 3 notes created, a 10 TKB payback to Alice, a remainder of 60 TKA for 15 TKB, a 40 TKA payback to Bob. Alice's lineage stays Active at depth 1 and was later filled and cancelled.
- **The executor needs none of the traded assets.** Carol held nothing in every match.
- **The executor can't be one of the two creators.** Bob matching his own order against Alice's fails (`total number of assets in the account and all involved notes must stay the same`; in the browser only the code, `4544980346559459778`): for its creator the script takes the reclaim branch. A creator who wants the other order fills it from their vault and cancels their own, which worked.
- **Prices must agree.** Alice: 100 TKA for 25 TKB; Bob: 30 TKB for 100 TKA. Exact fills `(0, 25)` and `(0, 100)` leave 5 TKB with no owner and fail with the same assertion. Over-filling Alice with all 30 TKB `(0, 30)` works: she banks the surplus. An executor holding both tokens keeps the spread with no script by filling each order from its own vault (`(25, 0)` on Alice's, `(100, 0)` on Bob's: +5 TKB): ordinary fills, not tried here. The standard note pays a matcher no fee (`0xMiden/protocol#4041`, a draft, would add a `surplus` note argument).

### 4. Discovery: works, with three gaps in what the app shows

- The order reaches the app's notes list after a sync (3.7 s after the submit in one run), the payback and the remainder likewise (the payback 4.7 s after the fill). Both wallets are in one client, so there is one list.
- `getPswapLineage(orderId)` follows the order through fills, a match, a reload and a saved project.
- `client.getConsumableNotes(account)` lists an open order for its creator and for any wallet holding some of the requested asset (Alice and Bob; not Carol, who holds none).
- Gaps today: the Notes page reads "Unknown" in the Script column of an order, its note page reads "Unknown note script" with seven raw storage values and no action, and a remainder's Sender is the filler (Bob), not the creator. The payback is a plain P2ID note: "Consume note with Alice" shows on its page.

### 5. Generic consume: it fills the order in full

- **A non-creator, from today's dialog** (Bob's page, "New consume transaction"): the order is listed as "public note with assets 100 TKA (0x…)". The preview reads "1 note will be consumed", "1 note will be created", and vault changes of +100 TKA and −25 TKB. Submitted: Bob 300 → 400 TKA, 925 → 900 TKB, and a 25 TKB payback for Alice. So the spend isn't hidden from someone who reads the preview, but nothing says the note is an order, that the fill is the whole order, or that the amount can be chosen.
- **In code it is silent.** The Node run's clean-up consumed "all consumable notes" for Alice and filled Bob's order with 100 of her TKA.
- **A non-creator without the requested asset** fails at execution (`failed to remove the fungible asset from the vault…`; in the browser the code `644413868907058392`).
- **The creator's generic consume** reclaims the order: a cancel under another name.
- **"Consume all notes" is safe today.** An account's `consumableNoteIds` are the P2ID notes for it and the notes carrying its address tag (`hooks/use-app-state.ts`), so with a payback and an open remainder waiting, the button's preview consumed the paybacks only (2 notes, +35 TKB) and the remainder stayed open.

### 6. Persistence: works

- **Reload** with a filled order open: same balances, the lineage still Active at depth 1, 5 notes in the store and in the app state, and the next transactions (consume the payback, cancel) went through.
- **Saved project** with an open remainder (60 TKA for 15 TKB): saved, left for a new MockChain sandbox (no lineage there), reopened. Balances and all seven lineages came back; Bob then filled 5 TKB (remainder 40 for 10, depth 2) and Alice cancelled by order id.

### 7. Errors

| Case                             | Where it fails | What the app gets                                                                             |
| -------------------------------- | -------------- | --------------------------------------------------------------------------------------------- |
| Fill of 50 against 25 requested  | building       | `Fill amount 50 exceeds requested amount 25`                                                  |
| Fill of 0                        | building       | `Fill amount must be greater than 0`                                                          |
| Fill without enough balance      | executing      | `TRANSACTION_EXECUTION_FAILED`, assertion code `644413868907058392`, no text                  |
| Fill of a note already consumed  | executing      | `invalid transaction request: note with details commitment 0x… has already been consumed`     |
| Cancel by a non-creator          | building       | `PSWAP note can only be cancelled by its creator: expected 0x…, got 0x…`                      |
| Cancel by order id, order filled | building       | `Cannot cancel PSWAP order …: lineage is FullyFilled; only Active lineages can be cancelled.` |
| Cancel by note, note consumed    | executing      | the "already been consumed" message                                                           |
| A match that doesn't balance     | executing      | `TRANSACTION_EXECUTION_FAILED`, assertion code `4544980346559459778`, no text                 |

- The over-fill is the SDK builder's refusal, not the script's: through the generic builder a fill of 50 executes as a full fill (1 output note), and the creator keeps the surplus.
- The two assertion codes carry no text in the browser (`executionError`, `lib/utils/execution-error.ts`): the dialogs must check the balance and the amounts before the preview, and map both codes to a sentence.

### Not checked

- A phone, WebKit, a second tab. Private notes and private paybacks (reworked upstream, `0xMiden/protocol#3918`): the tutorial uses public ones.
- Faucets with decimals. The script works on base units, so only the forms' parsing and the floor matter; the 6-decimal MDN Faucet of tutorials 1 and 2 wasn't used.
- Testnet, fees on a real network, an order created by another client (no lineage is recorded for it: the tracking is the creator's).
- A resumed tutorial. It is the saved-project path, which was checked.
- **A mock client panic in one run of four**, outside PSWAP: in the 2.8 min run, made on a bad connection (a Para request and one resource timed out), the client panicked right after the switch from the saved project to a new MockChain sandbox (`mock.rs:643`, `ForestOutOfBounds(29, 0)`, during a `syncState`). The app restarted it, the project reopened with every balance and lineage, and the run passed. It is the crash `spec/mockchain-tutorials.md` describes for a switch in the middle of chain work; the other three runs had none. Not reproduced on purpose, and not tied to orders: the spike saved a 29-block project and switched at once.
- A reload between a transaction's execution and the save of its block: the known MockChain window (`docs/claude/mockchain-sandbox.md`), not PSWAP's.
- An ECDSA or upgradable wallet as creator or filler; a minimum fill step other than 0.

## Design

Smallest UI to place, fill, cancel and match, on the MockChain only: the Playground signs there (`networkId === "mmck"`), and nothing here goes through Bread Wallet or Para. Reading an order (the note page, the Notes list) works on every network.

### An order is a standard note

- `StandardNote` (`lib/types/note.ts`) gains a third kind, as a union: `{ kind: "pswap"; creatorId; requestedFaucetId; requestedAmount; orderId; depth; paybackType }`. Ids written as `senderId` is, amounts and the order id as decimal strings. `noteTargetId` (`lib/utils/note-target.ts`) answers `""` for it: an order has no target.
- Decoded in `lib/web-client.ts` where P2ID and P2IDE are (`standardNoteScriptRoots`, `decodeStandardNote`, `decodeStandardNoteRecord`), with `PswapNote.tryFromNote`, gated on the script root so no other note throws. Free the wasm objects as the P2ID path does.
- A built-in read-only script `pswap` (`lib/types/default-scripts/pswap.ts`, added to `index.ts`), on the model of `p2id.ts`: the MASM of `pswap.masm` at v0.19.0, so the Script row links to it and learners read it. Restore `PSWAP_NOTE_CODE` in `lib/constants.ts`. Read `docs/claude/upgrading-miden.md`, `examples.md` and `masm-highlighting.md` first: built-ins are refreshed on an SDK bump, and their roots are pinned by tests.
- SDK-free helpers in `lib/utils/swap-order.ts`, unit-tested: `fillPayout({ offered, requested, fill })` (the floor above), `remainderOf(...)`, `matchFills(orderA, orderB)` (below), and the rule for who may fill, cancel or match.

### The note page of an order

`components/note`: the Script row reads `pswap`; "Decoded Note Storage" (`DecodedNoteStorageTable`) lists Creator, Offers (the note's asset), Asks for (amount and faucet), Order ID, Fill round (the depth), Payback note type. One line under it, from `getPswapLineage`, when the client tracks the order: "Open: 60 TKA for 15 TKB", "Filled" or "Cancelled", with a link to the current tip when this note isn't it. A remainder's Sender stays the filler: the Creator row is what names the owner.

Buttons next to the tabs, where "Consume note with …" sits, while the note isn't consumed, on `mmck`:

- **Fill order**, when a wallet other than the creator exists. Dialog: the filling account (wallets other than the creator), the amount of the requested asset (at most the requested amount, at most the account's balance, above 0), and a line "You pay 10 TKB and receive 40 TKA; 60 TKA for 15 TKB stays open". Then the existing preview and submit.
- **Cancel order**, when the creator is an account the Playground signs for. Straight to the preview, built with `newPswapCancelTransactionRequest`.
- **Match orders**, when another open order asks for this one's asset and offers the asset this one asks for. Dialog: the other order (those only), the executing account (wallets other than the two creators), and what each creator receives. See "Matching" below.

All three reuse the Create Transaction dialog's preview step and `submitNewTransaction`, as `use-consume-notes.ts` does for a note page's consume (`openCreateTransactionDialog({ step: "preview", transactionRequest, transactionResult })`). Stock shadcn components only (`Dialog`, `Button`, `Input`, the existing account and asset dropdowns); layout in `className` at the call site.

### Placing an order

A wallet's transaction menu (`components/account/create-transaction-dropdown-menu.tsx`, `components/accounts/columns.tsx`) gains "New swap order", on `mmck`, for accounts with `basic-wallet`. `TransactionType` (`lib/types/transaction.ts`) gains `swap` ("Swap order"), and the configure form (`create-transaction-configure-form.tsx`) a branch: the offered asset among those the account holds (`SelectAssetDropdownMenu`) and its amount, the requested asset among the workspace's faucets and its amount. Public note, public payback, no choice offered. Refused before the preview: the same faucet on both sides (the builder's own error: "offered and requested assets must have different faucets"), an amount of 0, more than the balance. `isTutorial()`'s 100-token cap doesn't apply (it names tutorials 1 and 2).

### Matching

`matchFills(a, b)`, for an order `a` (offers X, asks Y) and `b` (offers Y, asks X): `fillA = min(a.requested, b.offered)`, `fillB = fillPayout(a, fillA)`, and the match is offered only when `fillB ≤ b.requested` and `fillPayout(b, fillB) === fillA`, so that nothing is left in flight. That covers equal orders and the unequal case seen in the spike; orders at different prices aren't offered: the app offers exact matches only, and "Match orders" shows only for an order with a counterpart at the same price and a wallet that may execute the match (`firstMatch`, see "What PR C found"). The request is the generic builder's, as in "Spike findings, 3". The executing account is neither creator.

### The generic consume

Rule: **an order never goes through a plain consume.** Its only ways out are Fill order, Cancel order and Match orders.

- `newConsumeTransactionRequest` (`hooks/use-transactions.ts`) refuses a note decoded as `pswap`, with "This note is a swap order: fill or cancel it from its page."
- The consume dialog's list (`select-consumable-notes-combobox.tsx`, fed by `clientGetConsumableNotes`) leaves orders out, on every network. This narrows "the consume dialog lists every note on purpose" by one script; see decision 2 for the alternative.
- "Consume all notes" needs no change (seen in the spike): add an e2e that keeps it so.
- Not covered: a script or another client consuming an order. That is the protocol's behaviour, and the tutorial's ending says it.

### Analytics

Three allowlisted events (`lib/analytics-events.ts`, fields appended, never an id, an address or an error text; `spec/product-analytics-events.md`): placing, filling or matching, cancelling, each with `network_id` and `outcome`.

## The tutorial

Id `swap-assets`, number 15, category `advanced`, `networkId: "mmck"`, `requiresWallet: false`, `initialRoute: "/accounts"`, 8 steps. Working title "Trade assets with swap orders"; tagline "Place, fill, cancel and match orders that live in notes." Tutorial 14 then ends on "Next tutorial".

Start-up state, built by `useTutorialSetup` when the tutorial opens (step 1 keeps Next disabled until the last account is in the app state): "MDN Faucet" and "GLD Faucet" (6 decimals, as tutorial 2's), "Wallet A" holding 1,000 MDN, "Wallet B" holding 1,000 GLD, "Wallet C" empty and committed. No testnet faucet in the state, no `store`.

| Step | Goal                      | The user                                                                                                                                                       | Done when (from the app state)                                                                         |
| ---- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1    | What an order is on Miden | Reads: no exchange contract, an order is a note holding the offered asset. Looks at the five accounts.                                                         | The setup is over (Next enabled).                                                                      |
| 2    | Place an order            | Wallet A, "New swap order": 100 MDN for 25 GLD. Preview: one note created, −100 MDN.                                                                           | A transaction of Wallet A has an output note of kind `pswap`, depth 0.                                 |
| 3    | Read the order            | Opens the order's note page: script, creator, what it offers and asks, order id.                                                                               | The path is that note's page.                                                                          |
| 4    | Fill part of it           | "Fill order" with Wallet B, 10 GLD. Preview: +40 MDN, −10 GLD, two notes created.                                                                              | A transaction of Wallet B consumes a `pswap` note of that order and creates a `pswap` note of depth 1. |
| 5    | Collect the payback       | Wallet A, "Consume all notes": the P2ID payback of 10 GLD. The remainder isn't in the list.                                                                    | The payback (the P2ID output note of step 4's transaction) is consumed.                                |
| 6    | Cancel what is left       | Opens the remainder (a new note, same order id, sent by Wallet B), "Cancel order". +60 MDN.                                                                    | A transaction of Wallet A consumes the depth-1 note of that order.                                     |
| 7    | Two opposite orders       | Places 100 MDN for 25 GLD from Wallet A and 25 GLD for 100 MDN from Wallet B.                                                                                  | Two unconsumed `pswap` notes, one per creator, each asking for the other's asset.                      |
| 8    | Match them                | On one order, "Match orders" with the other, executed by Wallet C. Preview: two consumed, two created, no vault change. Each wallet then consumes its payback. | A transaction of Wallet C has two `pswap` input notes. The ending completes on that alone.             |

- Completion reads transactions and notes from the app state (`Transaction.inputNotes`, `outputNotes`, their `standard`), found by kind, creator and order id, never by a stored id, so a resumed run finds them (`docs/claude/tutorial-copy.md`). A transaction's output notes are in the app state at submission; the Notes list follows a sync later (3.7 s in the spike), so a step that sends the user to a note's page links to it from the transaction's output note or waits for the list.
- Each action step gets a `TutorialStepAlert` with a `hint` for the near miss: an order placed with other amounts (accepted: the steps then quote the user's own numbers from the order), a full fill at step 4 (no remainder: the hint says to place a new order and fill part of it), a plain cancel at step 4.
- Copy (`docs/claude/tutorial-copy.md`): one wording for desktop and phone, `ButtonName` for icon-only buttons, MockChain wording (no fee, no proof wait). Claims the reader can check on the page: the offered asset leaves the vault when the order is placed; a fill pays in proportion; the payback is an ordinary P2ID note that must be consumed; a remainder is a new note with the same order id; only the creator's consume takes the asset back; a match moves assets between the two notes and the executor's vault doesn't change.
- Step 3 shows the script through the built-in `pswap` (a link, and two short `CodeBlock` quotes with `script`: the creator check in `main`, and the payout formula's doc comment). Quote lines whole.
- The ending says what was left out: solvers and who would run a matcher (with how a solver finds orders: by the note tag derived from the pair, `PswapNote::create_tag`, which the rust-sdk client also subscribes to for its own orders; 8 bits per faucet, so a solver reads each order it finds), prices and price feeds, an order book, Testnet and its fees, private orders and paybacks, the minimum fill step, orders at different prices, and that a plain consume by anyone else fills an order in full.

## PRs

For each: read `CLAUDE.md` and the area guides it names (`mockchain-sandbox.md`, `tutorial-copy.md`, `phone-layout.md`, `ui-components.md`, and `upgrading-miden.md` for PR A). `mattpocock-skills:tdd`, then `mattpocock-skills:code-review` against `main`, then `mattpocock-skills:pr`. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `vite build` (the shell's static graph stays SDK-free). Local e2e with the web app on 3000 and `apps/api` on 3001, no edits to `apps/web` during a run. No merge without an explicit request.

### PR A: orders are read as orders

Branch `feat/pswap-notes`. Shippable alone: an order met on any network is decoded, and can't be consumed by mistake.

- `lib/types/note.ts`, `lib/utils/note-target.ts`, `lib/web-client.ts` (decoding, for input notes and for a transaction's output notes), `lib/constants.ts`, `lib/types/default-scripts/pswap.ts` and `index.ts`, `lib/utils/swap-order.ts`.
- `components/note` (the decoded table, the lineage line), `components/notes/columns.tsx` (the Script column).
- The generic-consume rule: `hooks/use-transactions.ts`, `components/transactions/select-consumable-notes-combobox.tsx`.
- Unit: `swap-order.test.ts` (payouts against the spike's numbers: 10 of 25 on 100 → 40 and 60 for 15; 7 of 30 on 100 → 23 and 77 for 23; the match rule), the built-in's root pinned to `PSWAP_NOTE_CODE` as the other built-ins' are, `note-target.test.ts` (an order has no target), states persisted without the new kind still load.
- e2e: in `e2e/mockchain-sandbox.spec.ts`, an order placed through a test-only request isn't possible without PR B's UI, so this PR's e2e is the unit level plus one spec that imports nothing new: leave the browser coverage to PR B and say so in the PR body.
- Docs: `docs/claude/mockchain-sandbox.md` and `CLAUDE.md`'s rule on `noteTargetId` (a third standard kind, without a target).
- Out: any action on an order.

### PR B: place, fill and cancel

Branch `feat/pswap-orders`.

- `lib/types/transaction.ts`, `components/account/create-transaction-dropdown-menu.tsx`, `components/accounts/columns.tsx`, `components/transactions/create-transaction-dialog/*`, `hooks/use-transactions.ts` (`newSwapOrderTransactionRequest`, `newFillOrderTransactionRequest`, `newCancelOrderTransactionRequest`: each builds the request and executes it for the preview, as `newSendTransactionRequest` does), `components/note/note.tsx` and two new buttons with the fill dialog, `lib/analytics-events.ts`.
- A wasm object is consumed by the call it's passed to: one `AccountId` per client call.
- Errors: validate before the preview (balance, amount range, same faucet); map assertion code `644413868907058392` to "The account doesn't hold enough of the requested asset." through `executionError`, never on the message's wording.
- Unit: the form's validation and the amount parsing with 6 decimals (unchecked in the spike: a fill of 10.5 GLD against an order in MDN).
- e2e, `e2e/mockchain-sandbox.spec.ts`: the worked example through the UI with every balance of "Spike findings, 2"; an order survives a reload and a saved project; the consume dialog doesn't list an order; "Consume all notes" leaves a remainder open; a fill above the request and above the balance is refused in the dialog.
- Phone: a spec in `e2e/mobile` on `mobile-safari`, `mobile-chrome` and `mobile-small` (add it to `mobile-small` in `playwright.config.ts`): the order's note page, the swap form and the fill dialog down to 320 px with no page overflow. Addresses and the order id (up to 20 digits) are the likely overflows.
- Docs: `docs/claude/mockchain-sandbox.md` (what the Playground does for its accounts on `mmck`), `spec/product-analytics-events.md`.
- Out: matching, any network but `mmck`, wallets the Playground doesn't hold a key for.

### PR C: match two orders

Branch `feat/pswap-match`. Skipped if decision 3 says so.

- The Match orders button and dialog, `matchFills`, `newMatchOrdersTransactionRequest` (the generic builder with note args).
- Map assertion code `4544980346559459778` to "These orders don't settle against each other exactly."
- e2e: equal orders, then unequal ones that leave a remainder, with the spike's balances; a creator isn't offered as executor; orders at different prices aren't offered.
- Phone: the match dialog at 320 px.
- Out: spreads, a matcher's fee, more than two orders, automatic matching.

### PR D: the tutorial

Branch `feat/swap-tutorial`.

- Wiring: `lib/types/tutorial-id.ts`, `components/tutorials/meta.ts` (15 entries), `loaders.ts`, `meta.test.ts` (`nextTutorialMeta(14)`), a folder `components/tutorials/swap-assets/` on the model of `upgrade-a-contract/` (per-step `useCompleted`, an SDK-free, unit-tested module that finds the order and its transactions in the app state).
- `use-tutorial-setup.ts`: the second faucet, Wallet B's funding and Wallet C for this tutorial, keeping the rules of `docs/claude/mockchain-sandbox.md` (one sequence, resumable from the client's store, low-level `execute` then `proveMockBlock`, `client.syncState()` and `sync`, tracked with `trackWorkspaceWork`, lost transactions replaced). `e2e/tutorial-setup.spec.ts` gains this tutorial's reloads (shipped in `e2e/tutorial-15-setup.spec.ts`, its own file, so that two workers share them).
- e2e: `e2e/tutorial-15-swap-assets.spec.ts` on the model of tutorial 13's (`expectMockChainBadge` after `startTutorial`, a leave and resume after step 4, with the remainder open, and after step 7, with two orders open). A phone spec on the three mobile projects. Tutorial 14's two specs: the ending becomes "Next tutorial".
- After any rename in PR B or C, grep `apps/web/components/tutorials`.
- Docs: `docs/claude/tutorial-copy.md`, `mockchain-sandbox.md` (tutorials on `mmck`, the setup), `docs/qa/README.md` (row 15, the count), `e2e/README.md`. `pnpm exec oxfmt` on edited Markdown.
- By hand, once: the whole tutorial at 1440 px and at 320 px, then a leave and resume with an order open.
- Without PR C the tutorial has six steps and its ending names matching as left out.

Out of scope for the series: solvers, price feeds, an order-book page, Testnet, private orders and paybacks, the minimum fill step, comments on issues #278 to #280.

## Decisions

All eight settled as recommended (user, 2026-12-18): the recommendation in each item is the decision.

1. **Is matching in the tutorial?** It works (third wallet, empty vault, equal and unequal orders). Recommended: yes, as steps 7 and 8, with PR C before PR D. It is the part no other tutorial shows, and the constraint "equal prices only" keeps the dialog small.
2. **The consume dialog and orders.** Recommended: leave orders out of the list and refuse them in `newConsumeTransactionRequest`. The alternative keeps them listed with a "Swap order" label and sends the user to the Fill dialog; it keeps "lists every note" whole, at the cost of a second way into the same action.
3. **Where the actions show.** Recommended: `mmck` only, as "Create new wallet" and the mint and send for the Playground's own accounts. Testnet through Bread Wallet is another project (the wallet would have to accept the request).
4. **The second asset's name.** Recommended: "MDN" (as tutorials 1 and 2) and a new "GLD". Not USDCx: it is a real Testnet asset.
5. **Wallet names.** Recommended: Wallet A, Wallet B, Wallet C, as tutorial 2, rather than Alice, Bob and a "Matcher".
6. **Tutorial 15, `advanced`, eight steps, id `swap-assets`, title "Trade assets with swap orders".** Recommended as written; the title avoids "DEX", which promises an exchange the tutorial doesn't build.
7. **The built-in `pswap` script.** Recommended: add it, read-only, so the note page links to the code the tutorial explains. It is one more built-in to refresh on each SDK bump.
8. **Amounts other than the suggested ones.** Recommended: accept any, and have the steps quote the order's own numbers. The alternative, exact amounts, makes the copy simpler and the hints longer.
