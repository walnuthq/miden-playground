# Tutorials 1, 2, 7 and 13 on the MockChain

Status: planned 2026-12-08. PR 1 (groundwork and tutorial 7) is merged
(#934), as are PR 2 (tutorial 13, #935) and PR 3 (start-up accounts and
tutorial 1, #937); PR 4 (tutorial 2, fees in tutorial 3) is merged
too (#938): the series is done, all four deployed 2026-12-08. Decisions settled with the
user the same day (below). Spikes run the same day on a throwaway branch
(deleted): every flow below was seen working, results in "Spike findings". Four PRs, one
agent each, in order. This is section F of `spec/mockchain-sandbox.md`
("tutorials 1 and 2 on `mmck`"), widened to tutorials 7 and 13.

## Why

Tutorials 1 (`create-and-fund-wallet`), 2
(`transfer-assets-between-wallets`), 7 (`deploy-a-counter-contract`) and 13
(`upgrade-a-contract`) run on testnet. That makes them slow (remote proving,
block inclusion, the faucet's batching), flaky (testnet timeouts), and costly
to keep: tutorials 1 and 2 embed testnet store snapshots (`store.ts`, 344 and
456 lines, redone by hand after a testnet reset) and share an MDN Faucet and a
Wallet A between every user.

The MockChain sandbox (`mmck`, `docs/claude/mockchain-sandbox.md`) runs the
chain in the browser: no node, prover, faucet or fee, a block per submitted
transaction. `e2e/mockchain-sandbox.spec.ts` already runs what these four
tutorials teach.

Measured locally on 2026-12-08, the tutorial's e2e spec end to end, one worker:

| Tutorial | Testnet (main) | MockChain (spike) |
| -------- | -------------- | ----------------- |
| 1        | 59.0 s         | 8.8 s             |
| 2        | 30.0 s         | 11.6 s            |
| 7        | 34.3 s         | 8.6 s             |
| 13       | 54.4 s         | 26.1 s            |

The testnet column is one run on a good day (no retry, no timeout): the gain
in time is 2 to 7 times, and the larger one is what can no longer fail (the
prover, the node, the faucet) or need upkeep (the snapshots).

## Decisions

Settled with the user on 2026-12-08:

1. Tutorial 1's MDN Faucet is created by the Playground when the tutorial
   starts. The six steps stay.
2. Tutorial 2's start state (MDN Faucet, Wallet A holding MDN, Wallet B empty)
   is built the same way. No store snapshot, no chain snapshot.
3. Fees leave tutorial 2 and are taught in tutorial 3, inside its existing
   steps (2, 4 and 5). Tutorial 3 keeps five steps.
4. The home cards and the switcher's tutorial entries carry a "MockChain" or
   "Testnet" badge.
5. PR order: tutorial 7, tutorial 13, tutorial 1, then tutorial 2 with
   tutorial 3's fee copy. One PR each.
6. No migration code for saved testnet progress (usage is low, user,
   2026-12-08): no toast, no startup sweep. A moved tutorial's old snapshot is
   refused on resume and the tutorial starts over, which the app already does.
7. Copy that says a proof "can take a few moments" is rewritten, not dropped:
   the MockChain skips proving, a real network takes longer.
8. `isTutorial()` keeps its 100-token cap on mint and send amounts.

Tutorials 10 and 11 could move later (10 needs a local counter and a foreign
call on the mock chain, never tried; 11 needs a local wallet in place of the
connected one). Not in this series. 3, 4, 5, 6, 8, 9 and 12 stay on testnet.

## Spike findings

All on SDK 0.19.0, local web (3000) and API (3001), Chromium unless said.

1. **Baseline.** `e2e/mockchain-sandbox.spec.ts` passes 9/9 on main.
2. **Tutorials 7 and 13 need two lines each.** With `networkId: "mmck"` and
   `midenFaucetAccount("mtst")` removed from their state, both specs pass with
   only `mtst1` → `mmck1` in the URL patterns. Tutorial 13's spec leaves for
   tutorials 1 and 2 and resumes twice: the chain comes back each time.
3. **The testnet faucet must go from the state.** Left in, the 2.5 s state
   sync asks the mock chain for it (`syncState` → `clientGetAccounts` →
   `importAccountById`) and the client crashes. Not rerun: read in the code
   and in `docs/claude/mockchain-sandbox.md` (the Import account crash).
4. **Tutorial 1 passes as written** once an "MDN Faucet" exists: creating it
   with `newFaucet` takes 0.5 to 0.8 s. The faucet's commit transaction isn't
   recorded in the app state, so step 3 ("a transaction on the faucet") doesn't
   complete before the user's mint. The Transactions page is empty at start.
5. **Tutorial 2's accounts build in 0.9 to 1.6 s** as one sequence (faucet,
   Wallet A, mint, consume, Wallet B). A first version that derived each stage
   from the app state took 4.3 s (it waited for the 2.5 s state sync to list
   the mint note) and looped on the mint. Don't build it that way.
6. **Wallet B works at nonce 0.** A wallet created with `fund: false` on the
   mock chain survives syncs, reloads and a resume, and a consume is its first
   transaction (nonce 0 → 1). Step 5's nonce sentence holds.
7. **Tutorial 2's send has one output note.** The preview reads "1 note will
   be created", "This transaction will not pay any fees", Wallet A's new nonce 3. Wallet B's consume preview reads "1 note will be consumed", new nonce 1.
8. **A workspace switch during the setup corrupts the chain.** Leaving
   tutorial 2 while its accounts were being built gave
   `panicked at … mock.rs:643 … ForestOutOfBounds` and a dead client, or a
   saved snapshot whose store and chain disagree (`chain tip block header N
   does not carry valid validator signatures`, forever). Making `popState`
   and `snapshotProject` wait for the setup fixes both: with that, a reload at
   six points of the setup and a switch to tutorial 1 and back at five points
   all end with one MDN Faucet, one Wallet A holding 1,000 MDN and one
   Wallet B (11/11).
9. **A wasm object is consumed by the call it's passed to.** Reusing one
   `AccountId` for two client calls throws `null pointer passed to rust`.
   Build one per call.
10. **After the setup**, tutorial 2's Transactions page is empty (the setup's
    transactions aren't recorded in the app state) and its Notes page lists
    the consumed mint note. Wallet A's page shows nonce 2.
11. **"Next tutorial" across chains works**: 1 → 2 (MockChain to MockChain,
    the setup runs), 2 → 3 and 7 → 8 (to Testnet, badge `Testnet | #N`,
    tutorial 3's USDCx Faucet row shows), and the end of 13 lands on the home
    page on Testnet.
12. **Old testnet progress.** With a saved `mtst` snapshot, the card shows
    "Step 2 of 6" and "Resume tutorial"; the click deletes the snapshot
    (`isRestorable`) and starts the tutorial over at step 1, with no toast.
13. **A second tab** opened while a moved tutorial runs shows "Failed to
    initialize: the MockChain sandbox is open in another tab" with Retry. The
    first tab is unaffected. This is the sandbox's rule, now met by tutorial
    users too: accepted.
14. **Phones.** `mobile-tutorial.spec.ts` (tutorial 1's panel),
    `mobile-tutorial-code.spec.ts` (tutorial 7) and
    `mobile-upgrade-tutorial.spec.ts` (tutorial 13) pass on `mobile-safari`,
    `mobile-chrome` and `mobile-small` (11/11) with the tutorials on `mmck`.
15. **Specs that used tutorial 1 or 2 as a testnet fixture break**:
    - `resume-tutorial.spec.ts`: only its `/^mtst1/` check. With `/^mmck1/` it
      passes 3/3.
    - `action-failures.spec.ts` "create wallet: recovers when the prover
      fails": no prover is called on `mmck`, the wallet is just created.
    - `send-held-assets.spec.ts` "(Testnet)": expects `/mtst1/`.
    - `projects.spec.ts` "a deploy that succeeds after leaving its example
      doesn't reach the next workspace": it switches to tutorial 2 as the next
      workspace; on `mmck` the client is replaced and the node never answers
      the held submit.
    - Passing unchanged: `multi-tab-workspace`, `rust-state-reset`,
      `tutorial-wallet-alert`, the rest of `projects` and `action-failures`.

## Design

### Which chain a tutorial runs on

`networkId` moves from `Tutorial` to `TutorialMeta` (`lib/types/tutorial.ts`,
`components/tutorials/meta.ts`): the shell renders the cards before the SDK
loads, and the badge needs it. Every meta entry states it. `defaultTutorial()`
(`lib/utils/tutorial.ts`) keeps `"mtst"`. Tutorial 1's `index.ts` sets it
explicitly today: remove that line, the meta is the one place.

A tutorial on `mmck` has no `midenFaucetAccount("mtst")` in its state and no
`store`.

### Badge

`components/home/start-tutorial-card-view.tsx` and the tutorial items of
`components/lib/project-switcher.tsx` show the chain's name
(`networks[networkId]`, `lib/constants.ts`). On the card it sits with the
category badge and stays when the card shows a status. In the switcher it must
not push the "N/M" progress out at 320 px. Run the three `e2e/mobile` projects, and look at the home page and the open
switcher at 320 px by hand.

### Saved progress on the old chain

Nothing is added for it (decision 6). What happens by itself:

- **Not the active tutorial.** The card keeps "Step N of M" and "Resume
  tutorial" until it's clicked. The click deletes the snapshot (`isRestorable`
  refuses another chain's) and starts the tutorial over at step 1, silently.
- **The active tutorial**, for someone inside it on testnet when the release
  lands. It keeps working there, on testnet, with the accounts its state and
  store already have (tutorials 1 and 2 included: the setup only runs on
  `mmck`, and their faucet and wallets came with the old state). A guard that
  restarted it on its new chain was planned for PR 3 and dropped (user,
  2026-12-08): no migration code.

### Start-up accounts (PR 3, reused by PR 4)

A tutorial `starter` can't build accounts: it runs before the network switch,
has no client, and returns scripts and account records only
(`hooks/use-tutorials.ts`, `enterTutorial`).

The setup is one async sequence, started by a hook the steps call, the way
`use-wallet-b.ts` works today. Rules, each from a spike failure:

- **Runs when** the import is over (`nextState === null`), the chain is
  `mmck`, the client exists, and the tutorial's last account is missing from
  the app state. One run per `tutorialRunId` (module-level set: every step
  mounts its own hook).
- **Resumable.** Every step reads the client's store, never the app state: use
  the account the app state has or create it; mint only if Wallet A's vault is
  empty and it has no consumable note; consume only if the vault is empty. A
  reload or a resume in the middle then picks up where it stopped.
- **Low-level transactions.** `submitNewTransaction` can't be used: its
  `recordTransaction` reads `accounts` from the render that created it, which
  doesn't hold an account created a moment ago. Use the SDK's `execute`
  (`useTransaction`), then `proveMockBlock` and `sync`, as `commitMockAccount`
  does (`hooks/use-fund-account.ts`). The setup's transactions then don't show
  on the Transactions page, which is what the steps want.
- **A switch waits for it.** New in `lib/utils/workspace-guard.ts`:
  `trackWorkspaceWork(promise)` and `workspaceWorkSettled()`. `popState`
  (`hooks/use-app-state.ts`) awaits the second before `clearMidenStorage`, and
  `snapshotProject` (`hooks/use-projects.ts`) before `exportStore`. Unit-test
  the pair.
- **Failure** is per run, shown by an alert with Retry (generalise
  `wallet-b-alert.tsx`: "The tutorial's accounts couldn't be set up."). Retry
  clears the run's failure.

The spike's sequence, as a reference (names and amounts are the ones to keep):

```ts
const run = async () => {
  const mock = await asMockClient(client);
  const mdn =
    faucet ??
    (await newFaucet({
      name: "MDN Faucet",
      storageMode: "public",
      tokenSymbol: "MDN",
      decimals: 6,
      maxSupply: 100000000000000000n,
    }));
  if (!wallets) return; // tutorial 1 stops here
  const a =
    walletA ?? (await newWallet({ name: "Wallet A", storageMode: "public" }));
  // A wasm object passed to the client is consumed: a new one per call.
  const aId = () => WasmAccountId.fromHex(a.id);
  const mdnId = () => WasmAccountId.fromHex(mdn.id);
  const funded = async () =>
    ((await client.getAccount(aId()))?.vault().fungibleAssets().length ?? 0) >
    0;
  const consumable = async () =>
    (await client.getConsumableNotes(aId())).map((record) =>
      record.inputNoteRecord().toNote(),
    );
  if (!(await funded())) {
    if ((await consumable()).length === 0) {
      await execute({
        accountId: mdnId(),
        request: await client.newMintTransactionRequest(
          aId(),
          mdnId(),
          WasmNoteType.Public,
          1000000000n, // 1,000 MDN
        ),
      });
      await proveMockBlock(mock);
      await sync();
    }
    await execute({
      accountId: aId(),
      request: await client.newConsumeTransactionRequest(
        await consumable(),
        aId(),
      ),
    });
    await proveMockBlock(mock);
    await sync();
  }
  await newWallet({ name: "Wallet B", storageMode: "public", fund: false });
};
trackWorkspaceWork(run());
```

Known gap to close in the PR: after a reload in the middle, Wallet A's record
in the app state is refreshed by the next state sync (within 2.5 s). The spike
saw 1,000 MDN on its page every time; if a step reads the balance sooner,
refresh the record at the end of the setup.

## PR 1: groundwork and tutorial 7

Branch `feat/mockchain-tutorial-7`. Read `docs/claude/mockchain-sandbox.md`,
`tutorial-copy.md`, `phone-layout.md`, `saved-projects.md`.

1. `networkId` in the meta, for all 13 entries (see Design). Tutorial 7:
   `"mmck"`. `meta.test.ts` gets a check that every entry names a chain.
2. Badge (see Design).
3. `components/tutorials/deploy-a-counter-contract/index.ts`: drop
   `accounts: [midenFaucetAccount("mtst")]`.
4. Copy, tutorial 7 (the step files, and `meta.ts` lines for its tagline and
   description):
   - `step1.tsx:26-29`: the previous tutorial's counter was on testnet (true,
     keep); this one is deployed "on a MockChain", not "on testnet".
   - `step4.tsx:30`, `step4.tsx:53-56`: the deploy no longer funds the account.
     On `mmck` it creates the Account, then submits an empty transaction that
     registers it on the chain (nonce 1). Say that.
   - `step5.tsx:49-50` ("submit it to testnet"), `step6.tsx:18-19`.
   - `step5.tsx:9-10`, a code comment about the funding: reword.
   - `meta.ts`: "Deploy your own counter contract on testnet." and the
     description.
5. `MockChainAlert` (`components/tutorials/mockchain-alert.tsx`) shows on
   step 1 by itself. Review its copy once: add that transactions are instant
   and free there, and that real networks prove and charge.
6. e2e:
   - Move `MOCK_TIMEOUT`, `ACCOUNT_URL` and the `MockChain | #N` badge wait
     out of `mockchain-sandbox.spec.ts` (and the copy in
     `send-held-assets.spec.ts`) into a shared module.
   - `tutorial-7-deploy-a-counter-contract.spec.ts`: `mmck1` (line 149), the
     badge wait after `startTutorial` (the CLAUDE.md rule on network
     switches), mock timeouts.
   - `mobile/mobile-tutorial-code.spec.ts` passes unchanged: rerun it.
7. Docs: `docs/claude/mockchain-sandbox.md` (line 3: tutorials run there; the
   line on tutorial 3's mint button; add: starting a moved tutorial replaces
   the saved chain of an unsaved sandbox, and takes the tab lock),
   `tutorial-copy.md` (the meta's `networkId`), `mainnet-sandbox.md:3`,
   `upgrading-miden.md:6`, `docs/qa/README.md` (row 7), `e2e/README.md` (the
   MockChain section is stale: it says the spec is skipped against production),
   `spec/mockchain-sandbox.md` section F → a pointer here.

Check: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `vite build` (the shell
stays SDK-free), the tutorial 7 spec, the three `e2e/mobile` projects, a hand
run with leave, resume, restart and "Next tutorial" (7 → 8).

## PR 2: tutorial 13

Branch `feat/mockchain-tutorial-13`.

1. Meta `networkId: "mmck"`; drop the testnet faucet from
   `upgrade-a-contract/index.ts`.
2. Copy: `step1.tsx:51-53`, `step2.tsx:71-73` (same deploy wording as tutorial
   7), `step3.tsx:51-52`, `step5.tsx:25-27` ("that code is on testnet" → on the
   chain), `step6.tsx:58-59`, `step7.tsx:67-68`, the meta description.
   `step5.tsx:63-68`, the paragraph on "Running on the account": delete it. The
   registry is only queried on `mm`, `mtst` and `mdev`
   (`components/account/index.tsx:20`), so the row never shows.
3. e2e: `tutorial-13-upgrade-a-contract.spec.ts` (`mmck1` at lines 57, 108,
   145; the registry comments at 18-22 and 158-163 go; it resumes through
   tutorials 1 and 2, which works before and after they move),
   `mobile/mobile-upgrade-tutorial.spec.ts` (`mmck1` at line 72; the
   `--workers=1` comment at 21-23 goes).
4. Docs: `docs/qa/README.md` (row 13), `spec/upgrade-tutorial.md` and
   `spec/registry-copies.md` get one status line each (the tutorial left
   testnet; the registry copy no longer shows in it).

Check: as PR 1, with the tutorial 13 specs on the three phone projects, and
the end of the tutorial ("Back to tutorials list" lands on the home page).

## PR 3: start-up accounts and tutorial 1

Branch `feat/mockchain-tutorial-1`.

1. The setup mechanism (see Design): the workspace-guard pair, the two awaits,
   the hook, the alert.
2. ~~The guard for someone inside tutorial 1 on testnet~~: dropped (user,
   2026-12-08, on #937). No migration code at all, as decision 6: someone
   inside the tutorial on testnet carries on there with the accounts their
   state already has. PR 4 writes none for tutorial 2 either.
3. Tutorial 1: meta `networkId: "mmck"`; `state.ts` keeps only `tutorialId`;
   delete `store.ts`; `index.ts` drops `store`. Step 1 calls the hook; its
   "Next step" waits for the faucet (it takes under a second: no spinner text
   needed, but the button stays disabled).
4. Copy: `step2.tsx:42-43` ("an existing fungible faucet" → one the Playground
   created for this tutorial), `step3.tsx:70-72` (decision 7),
   `step6.tsx:17-18` and `21-22` ("interact with the Miden network",
   "executing and proving Transactions").
5. e2e:
   - `tutorial-1-create-and-fund-wallet.spec.ts`: `mmck1` (lines 44, 86).
   - `resume-tutorial.spec.ts`: `/^mmck1/` (line 44); it still crosses to a
     Testnet sandbox and an example, keep that.
   - `mobile/mobile-tutorial.spec.ts`: rerun.
   - `action-failures.spec.ts` "create wallet: recovers when the prover
     fails" and `send-held-assets.spec.ts` "(Testnet)": point both at
     tutorial 2's workspace, the last testnet place where the menu creates
     wallets and faucets. PR 4 settles them.
   - New tests from the spike: a reload during the setup, and a switch to
     another tutorial and back during it, each ending with one of each account.
6. Docs: `docs/claude/mockchain-sandbox.md` (the setup, the guard),
   `saved-projects.md` (a snapshot waits for workspace work),
   `docs/qa/README.md` (row 1).

Check: as PR 1, plus the full `resume-tutorial`, `projects`,
`multi-tab-workspace` and `mockchain-sandbox` specs (the guard touches every
switch and every save).

## PR 4: tutorial 2, and fees in tutorial 3

Branch `feat/mockchain-tutorial-2`.

1. Tutorial 2: meta `networkId: "mmck"`; `state.ts` keeps only `tutorialId`;
   delete `store.ts`. `use-wallet-b.ts` becomes the setup hook's caller: no
   `requestFundingNote`, no fee note, no `funded`.
2. Steps:
   - `step1.tsx`: holds as written; Next waits for Wallet B (the setup's end).
   - `step2.tsx:87-92`: decision 7.
   - `step3.tsx:64-67`: the send is Wallet A's transaction whose first output
     note targets Wallet B (`noteTargetId`), not "the one with two output
     notes". `step3.tsx:30-31` (the TX_FEE sentence) goes. `76-85`: Next no
     longer waits for funding.
   - `step4.tsx:41-55`: one note to consume, no USDCx, no fee. Keep "Consume
     all notes" as the action. `97-98` likewise.
   - `step5.tsx:14-16`: drop the USDCx clause; "Its nonce went from 0 to 1"
     stays true. `step5.tsx:23`: "proving".
3. Tutorial 3 (`connect-wallet-and-sign-transactions`), fees:
   - `step2.tsx`: after "request 10 USDCx", say USDCx is also the asset
     testnet charges transaction fees in, so this funding is what lets the
     wallet transact at all.
   - `step4.tsx:53-55` already says to keep some USDCx for fees: expand it.
     Every Transaction on a real network pays a fee, taken from the account's
     vault; the MockChain of the first two tutorials charged none. Before
     writing "Bread Wallet shows the fee in its confirmation", look at the
     confirm page in the Bread fixture (`e2e/bread.ts`): it isn't known whether
     1.19.1 shows one. If it doesn't, don't mention it.
   - `step5.tsx`: the recap lists paying a fee among what was done.
4. Clean-up now that no testnet tutorial creates accounts from the menu:
   `isTutorial()` (`lib/utils/tutorial.ts`) only matters for the 100-token cap
   (`create-transaction-configure-form.tsx:335, 401`). Its other uses are
   covered by `networkId === "mmck"`: remove them
   (`create-account-dropdown-menu.tsx:35`, `columns.tsx:30,34`,
   `account.tsx:45`, `account-information.tsx:17`, `header.tsx:22`,
   `app-sidebar.tsx:26`, the form's lines 144, 166, 201 and the `without`
   filter at 382, and the list in `use-accounts.ts:94-99`, keeping
   `timelock-p2id-note` there).
5. e2e:
   - `tutorial-2-…spec.ts`: `mmck1`; step 3's doubled timeout and its comment
     go; step 4 expects "1 note will be consumed".
   - `tutorial-3-…spec.ts`: unchanged in behaviour; rerun with Bread.
   - `projects.spec.ts:409`: the next workspace becomes a testnet tutorial
     with a row to wait for. Tutorial 10 has one ("Counter Contract").
   - `rust-state-reset.spec.ts:140-176` seeds a `mtst` snapshot of tutorial 2:
     seed tutorial 3's instead: tutorial 2's would now be another chain's.
   - `action-failures.spec.ts` "create wallet…" and `send-held-assets.spec.ts`
     "(Testnet)": no testnet workspace offers "Create new wallet" or a faucet
     any more, so a user can't reach either path from the menu. Delete the
     first, and of the second keep only its MockChain twin (decided by the
     user, 2026-12-08).
   - `playwright.config.ts`: the comments on testnet and on tutorial 2's
     shared Wallet A.
6. Docs: `docs/qa/README.md` (rows 2 and 3, and line 84 on shared store
   accounts), `spec/upstream-sdk-issues.md` S8 (the block-456132 snapshot:
   closed), `e2e/README.md` (run times).

Check: as PR 3, plus tutorial 3 by hand with Bread (tutorials-qa skill), and
`grep -rin "testnet\|usdcx\|fee" components/tutorials/transfer-assets-between-wallets`
returning nothing.

What PR 4 found, beyond the plan:

- **A reload can lose a transaction.** Held at the save of the mint's or the
  consume's block, then reloaded, the setup resumed on a store ahead of its
  chain and panicked the mock client (`cannot transition to any of the
  remaining states`). The spike's reloads never fell in that window. The
  setup now syncs first and replaces an account that still has a pending
  transaction (`docs/claude/mockchain-sandbox.md`). The same window exists for
  a transaction the user submits on any MockChain workspace: not handled.
- **Bread 1.19.1 shows the fee** on its confirm page, as "Network Fee"
  (0.000133 USDCX for tutorial 3's send): step 4 names it.
- **Not covered any more** (decided, item 5): a wallet creation whose prover
  fails, and a Testnet send of an asset whose faucet was deleted.
- `Tutorial.store` was null for every tutorial after PR 4: the field is
  removed since, and a tutorial always starts from an empty store.

## For every PR

- Copy rules: `docs/claude/tutorial-copy.md`. After any rename, grep
  `apps/web/components/tutorials`.
- Local e2e needs the web app on 3000 and `apps/api` on 3001. Don't edit
  `apps/web` while a run is going.
- After merge and deploy: the tutorial's spec against production.
- Not in scope: tutorials 10 and 11, a chain snapshot, any change to the
  sandbox's one-tab rule.
