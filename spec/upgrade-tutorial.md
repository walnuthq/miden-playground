# Tutorial: upgrade a deployed contract

Status: implemented 2026-12-04 on `feat/upgrade-tutorial`
(`components/tutorials/upgrade-a-contract`,
`e2e/tutorial-13-upgrade-a-contract.spec.ts`, phone:
`e2e/mobile/mobile-upgrade-tutorial.spec.ts`, 320 px included). Prerequisite
done (results below). Decisions settled 2026-12-04
(end of file), all as recommended. A follow-up to `spec/account-upgrades.md`
("Left out": "A tutorial"). Since 2026-12-08 the tutorial runs on the
MockChain, not on testnet (`spec/mockchain-tutorials.md`, PR 2): what below
says "testnet", funding or proving describes it as it shipped.

## Why

Account upgrades shipped on 2026-12-04 (#919, #920): an account deployed with
the Upgrade Manager component can have its code replaced, its storage kept.
Nothing points a user at it: the "Upgradable" checkbox is off by default and
the Counter Contract example is the only place where an account is deployed
with it. A tutorial teaches the three limits that shape the feature (opt in at
deploy time, storage layout fixed, anyone can upgrade a No Auth account) and
the flow end to end, on the counter the tutorials already use.

## Prerequisite: an upgrade seen on Testnet

The feature has never run in production. Step 0 of `spec/account-upgrades.md`
ran on 0.19.0's mock chain only. Before writing a single step:

1. Run `e2e/example-counter-contract.spec.ts` (its "upgrade the account" step)
   against production, on Testnet.
2. Do the scenario once by hand on playground.miden.xyz, phone included
   (320 px): deploy with "Upgradable", increment, edit, compile, upgrade,
   increment again.
3. Note the timings: the tutorial waits on a deploy, two increments and an
   upgrade, each a Testnet transaction.

If either fails, fix the feature first: the tutorial would only expose it.

### Results (2026-12-04)

1. Prod e2e: `example-counter-contract.spec.ts` passed on production on
   2026-12-04, its upgrade step included.
2. By hand on playground.miden.xyz at 320 px (agent-browser, a new Testnet
   sandbox, not a tutorial: tutorial 13 isn't deployed): script
   `upgradable-counter` from the Counter Contract example, deployed with No
   Auth and "Upgradable", incremented to 1, `add.1` → `add.5`, compiled, the
   notice's "Upgrade account", Preview, Upgrade, then `get_count` 1 and an
   increment to 6. The new code commitment and nonce 3 showed on the
   Information tab. Every page kept to 320 px (`scrollWidth` 320); the deploy
   and upgrade dialogs fit.
   - The editor is read-only on a phone, so the edit and compile were made at
     desktop width. In the tutorial, step 4's button does it.
   - The transaction preview (Invoke's and the upgrade's: one form) cuts the
     line "The account with ID … (name)" at the dialog's right edge. This is in
     the shared preview form, not the upgrade code, and the page doesn't scroll
     sideways.
   - Outside tutorials too, the registry's verified `counter-account` is
     listed next to the script before the upgrade ("Running on the account"):
     same code. After the upgrade the registry has no copy of the new code,
     and the script's own procedures are listed.
3. Timings: compile 2.4 s (1.2 s for the second), deploy 27 s, each preview
   about 1 s, increment submitted in 4 s and read back within 10 s, upgrade
   submitted in 3 s. The upgrade's commit wasn't timed (under 2 min; the
   check missed it), the second increment showed in storage within 5 s.

## Proposed shape

Tutorial 13, "Upgrade a contract", category `advanced`, `initialRoute:
"/scripts"`, `requiresWallet: false`, on Testnet. It follows tutorial 7
("Deploy a counter contract"), whose script, deploy and increment steps it
reuses in shape. About 7 steps:

1. **Create the counter contract script** from its template, as tutorial 7's
   step 1. Compile it unchanged.
2. **Deploy it upgradable.** The Deploy account dialog with No Auth, the
   counter, and "Upgradable" checked. The step says what the checkbox adds
   (the Upgrade Manager's `upgrade` procedure) and that an account deployed
   without it can never be upgraded. Completes when an account holding the
   counter and `upgrade-manager` exists.
3. **Increment it once**, through Invoke's preview: the count is 1. This is
   the state the upgrade must keep.
4. **Change the increment and compile.** The step's "Apply" button makes the
   same edit as `increaseIncrementEdits` (`lib/utils/tutorial-code.ts`).
   Completes on the compile.
5. **See the account fall behind.** On the account page: the notice "This
   account runs an older build of …", "Changed since deploy" on the
   Components tab, "Not on the account" on `increment_count`. The step
   explains why: a compile replaces the script, not the account's code.
   Completes on visiting the account page.
6. **Upgrade it.** "Upgrade account" from the notice: the dialog's storage
   layout check, the two code commitments, the No Auth notice, the preview,
   then Upgrade. Completes when the account's code commitment differs from
   the one it was deployed with and no component is stale
   (`useAccountCodeStatus`).
7. **Increment again**: the count goes from 1 to 6, the storage was kept and
   the new code ran. A closing paragraph names what wasn't covered: storage
   changes (not possible in the protocol yet), owner-controlled upgrades,
   network accounts.

Rules it must follow (`docs/claude/tutorial-copy.md`): one wording for desktop
and phone, steps complete from app state, never on a dialog being open (the
user can cancel), an entry in `components/tutorials/meta.ts` and a loader,
the account found by name or by its components, not by a stored id that a
resumed run wouldn't have.

## What it touches elsewhere

- `isAuthorized` (`hooks/use-accounts.ts`) lists tutorials by id; a No Auth
  account passes without it, which is all this tutorial deploys. Check
  `upgradable` holds inside a tutorial (`useAccountCodeStatus`).
- Verification after a deploy or an upgrade is skipped in tutorials: the
  Components tab shows workspace scripts only. Check the stale state still
  reads right there.
- `supportsAccountUpgrades` is false on Mainnet: the tutorial runs on Testnet
  only, like the others.
- A new e2e spec, `tutorial-13-upgrade-a-contract.spec.ts`, plus the
  `e2e/mobile` projects for its panel. Resuming mid-tutorial
  (`resume-tutorial.spec.ts` pattern) after step 3 and after step 6.
- Analytics: `start_tutorial`, `complete_tutorial_step` and
  `complete_tutorial` carry `tutorial_id` as text: no allowlist change.
- The home page's tutorial list and "Next tutorial" from tutorial 12.

## Decisions (settled 2026-12-04, all as recommended)

1. **A new tutorial or an extension of tutorial 7?** A new one.
   Tutorial 7 stays short, and decision 4 of `spec/account-upgrades.md` keeps
   tutorial deploys as they are.
2. **Its number.** 13, at the end. Right after 7 would renumber
   tutorials 8 to 12: their meta, specs' file names and the copy that names
   other tutorials by number.
3. **Its own counter or the example's?** Its own, deployed in
   step 2, so the user sees the checkbox. The example's account is upgradable
   already but shared by everyone who launches it.
4. **Step 5 on its own or merged into 6?** On its own: the
   out-of-date state is half of what the feature adds, and the step that
   explains it has no action to hide behind.
5. **MockChain as well?** No. The tutorials run on Testnet; the
   MockChain sandbox already covers the flow in `mockchain-sandbox.spec.ts`.
