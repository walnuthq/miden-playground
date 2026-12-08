# Registry copies on the Components tab

Status: D1 and D2(a) chosen by the user (2026-12-05), implemented on `fix/registry-copies`. D3 left out: with D1 the three specs no longer see the extra copy. D4: no cleanup. Since 2026-12-08 tutorial 13 runs on the MockChain (`spec/mockchain-tutorials.md`, PR 2), where the registry isn't asked: no registry copy shows in it any more, and its two specs no longer depend on what the registry holds.

## Problem

The prod e2e run after b6c8d02c (Para 3.31.0, 2026-12-05) failed 3 specs, and
all 3 fail again when run alone:

- `example-counter-contract.spec.ts`: the Components tab shows an extra
  `upgradable-counter` component labelled "Running on the account".
- `mobile/mobile-upgrade-tutorial.spec.ts` (`mobile-small`): "Not on the
  account" never shows, and neither does "Changed since deploy".
- `script-simulate.spec.ts:1259` ("nothing was submitted"): the last
  `get_count` row is now the extra copy's row, and its cell never reads
  `0 Invoke`.

The app shows the same thing to real users: the counter example lists the same
component twice, and tutorial 13's step 5 describes labels the page no longer
shows.

## Trace

The registry keeps one record per account code root. Each verification adds
a package, under its own name, to the record of the code it verified. A lookup
by code (`/v1/{networkId}/verified-accounts/code/{code}`, `getVerifiedAccountComponents`)
returns every package verified for that code, whoever verified it.

The prod record for the counter's code (No Auth + Upgrade Manager), fetched
2026-12-05 through the tutorial 13 account `mtst1az5hp7j2rwu7uy2frytl6vtkqucxhsdx`
(code `0xf9d67e64…4dac01`):

| Package              | Package commitment  | Verified (UTC)   |
| -------------------- | ------------------- | ---------------- |
| `counter-account`    | `0xc586e89b…eef155` | 2026-12-04 14:33 |
| `upgradable-counter` | `0xfa81fd93…4d0dc7` | 2026-12-04 20:20 |

- `counter-account` comes from the Counter Contract example: launching it
  deploys and verifies its account.
- `upgradable-counter` comes from the prerequisite hand run of
  `spec/upgrade-tutorial.md` (2026-12-04, before tutorial 13 was deployed). It
  deployed a script named `upgradable-counter` with the example's code in a
  plain Testnet sandbox. Outside a tutorial a deploy verifies by default.
- Tutorials never verify: `createAccount` and `verifyUpgradedAccount`
  (`hooks/use-accounts.ts`) skip it when `tutorialId` is set. Tutorial 13 adds
  nothing to the registry by itself. But its accounts still look up the
  registry by code, so they get every copy other users verified.

Both packages have the same code, but their package commitments differ: the
commitment covers the package's name and metadata, not only its MAST.

## Why the tab breaks

`AccountComponents` (`components/account/account-components.tsx`):

1. It drops a registry copy only when its package commitment equals a
   workspace script's. A copy of the same code under another name has another
   commitment, so it stays and is labelled "Running on the account". This is
   the counter example's and the simulate spec's extra component.
2. When a workspace script is stale (recompiled since deploy), a registry copy
   with the same package name replaces it. Names are chosen by users, and
   tutorial 13 suggests `upgradable-counter`. Since the hand run, every
   tutorial 13 user's script is replaced by a stranger's copy, which hides
   "Changed since deploy" and "Not on the account".

The registry grows with every user who deploys a known contract under a new
name, so (1) gets worse over time, and (2) bites whoever picks a name someone
else used.

## Decisions

### D1: one entry per component code (recommended)

Compare registry copies by their code, not by their package commitment:

- Two packages have the same code when their exports have the same digests
  (`procedureExports[].digest`, as a sorted set).
- Drop every registry copy whose code equals a workspace script's that the
  account lists.
- Group the remaining copies by code and list one per group. Name it after the
  workspace script it replaces, if there is one, otherwise after the first
  verified (the registry response's `createdAt`).

This fixes the counter example and the simulate spec. On their own it doesn't
fix tutorial 13.

### D2: the replacement rule

Today a registry copy with the same name replaces a stale workspace script.
The user chose this on 2026-12-04 ("list only the running build"). Options:

- **(a) Never replace in tutorials (recommended).** Tutorials never verify, and
  their steps describe the workspace's script. Outside tutorials the rule stays
  as it is. Tutorial 13 then always shows "Changed since deploy" and "Not on the
  account", with the copy listed below, labelled, as step 5's last paragraph
  already says.
- **(b) Replace only with a copy this browser verified.** Store the package
  commitments `verifyAccountComponentsFromPackageIds` sent per account, and
  replace only with one of those. A stranger's copy can no longer stand in for
  your script anywhere. More work: a new stored field, its migration, and
  accounts deployed before it fall back to "no replacement".
- **(c) Keep the rule and reword step 5** for both cases. Least work, but the
  tutorial then depends on the registry's state, and its e2e spec does too.

### D3: tests

After D1 and D2, the three specs pass as written against prod as it is now. Also make them
robust to future copies:

- `script-simulate.spec.ts`: find the `get_count` row inside the workspace
  script's component table, not with `.last()` over the page.
- `example-counter-contract.spec.ts` and the tutorial 13 specs: scope label
  checks to the component's own table.

### D4: the prod registry

No cleanup needed after D1 and D2: the two packages are genuine
verifications of the same code. Deleting one wouldn't stop the next user from
adding another.

## Plan

One PR, as D1 + D2(a) touch the same component:

1. `account-components.tsx`: compare and group by export digests (D1); skip
   the replacement when `tutorialId` is set (D2a). Unit tests for the grouping
   (same code under two names, a stale script with and without a same-name
   copy, the tutorial case).
2. Check tutorial 13 step 5's copy against the new page: the copy it mentions
   is named after the first verified, `counter-account` on Testnet today.
3. D3's spec changes.
4. Local e2e: the 3 specs, `tutorial-13-upgrade-a-contract.spec.ts`, the
   `e2e/mobile` projects for the mobile t13 spec (`--workers=1`).
5. After merge and deploy: the 3 specs against prod, then the full prod suite.

## Open checks (resolved)

- "First verified" uses the package's `createdAt`, which `packageToScript`
  keeps (`Script.createdAt`).
- Built-in components never reach the grouping: registry copies are filtered
  to UUID ids (`components/account/index.tsx`), and a component without
  procedures is compared by commitment.
