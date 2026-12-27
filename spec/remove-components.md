# Remove the Components feature

Status: shipped. PR A (#855, complete the schema sources) and PR B (#856, switch to scripts and delete) merged and deployed 2026-11-18. Before merging PR B, full local e2e passed after one fix (the example auto-deploy looked for the old component id), and the hand checks on states built by the previous `main` all passed (below).

The Components pages (`/components`, `/components/:id`), the `Component` entity and `State.components` are gone. An account component is a compiled script of type `account-component` or `authentication-component`, and its storage layout comes from the script's storage schema (`Script.metadata.storage`), not from slots the user types. Nothing changed in `apps/api`.

## Decisions (confirmed by the user, 2026-11-18)

- **`Account.components` keeps its name and holds script ids.** Built-in ids were already equal (`auth-no-auth`, `basic-wallet`…).
- **Display names**: a title map for the built-ins only ("No Auth", "Single Sig", "Guarded Multisig", "Network Account", "Basic Wallet", "Fungible Faucet"), the script name for everything else.
- **Built-in schemas**: the slots of `auth-single-sig`, `auth-guarded-multisig`, `auth-network-account` and `fungible-faucet` moved to `lib/types/default-scripts/storage-schemas.ts`. `auth-no-auth` and `basic-wallet` carry an empty schema (`slots: []`), so `metadata.storage` absent keeps meaning "unknown" and `slots: []` means "no storage". With no schema the Deploy dialog lets slots be added by hand, with a hint to recompile.
- **Verified registry packages** bring their `schemas` into `metadata` (`packageToScript`). For a script with no schema, the account page lists the account's slots whose name starts with the script's package-name prefix.
- **Map defaults disappear**: a schema has no map entries, so the counter's `count_map` starts empty instead of `1:0`. Checked: a missing key reads as the empty word, so a fresh counter reads 0 and increments to 1.
- **Tutorial 7** replaced its "Create an account component" and "Add the counter storage slot" steps with one explanatory step on the storage layout: 6 steps.
- **Old component links** (`/components`, `/components/:id`) redirect to Scripts, without importing the SDK (`apps/web/routes.tsx`).

## The legacy `components` key

States persisted before the change (the active workspace, saved projects, tutorial snapshots) carry a `components` key. `stateDeserializer` migrates them once, only when the key is present (the serializer never writes it, so it can't run twice; now `migrateLegacyComponents`, `lib/utils/legacy-components.ts`, covered by `e2e/legacy-components.spec.ts`; migration and spec removed on 2026-12-27 (user): such a state now loads unmigrated):

1. Each `accounts[].components` entry is rewritten from the legacy component id to its `scriptId`; unknown ids are left alone.
2. A non-built-in legacy component whose script has no `metadata.storage` gives that script a schema from its slots (value slots as words, defaults through `wordTextToHex`; map slots as word to word). First component per script wins; the next compile replaces it.
3. Tutorial 7's step indexes shift for its 6 steps (an index ≥ 3 becomes index − 1, so both old steps land on the new one), in `tutorialStep`, `tutorialMaxStep` and `tutorialProgress`.

A rollback to before the change reads such a state without components: custom ones are lost.

## Gotchas met

- The account helpers live in `lib/utils/account-components.ts`, not `script.ts`: the built-in scripts import `script.ts`, so it can't import them back.
- The unit tests' loader (`test/alias.ts`) gives modules an empty `import.meta.env`, so `stateDeserializer` is tested directly.
- `verifyAccountComponents` deduplicates matching scripts by `commitment`: a workspace counter and an embedded copy share one.

## Hand checks (2026-11-18, all pass)

A sandbox saved before the change, live and as a saved project, lists its legacy component with its slot, reads 0 from the old `1:0` entry, increments and deploys a second account. Tutorial 11 saved at step 5 resumes there and deploys a working counter. Tutorial 7 saved at old steps 3, 4, 5, 6 resumes at new steps 3, 3, 4, 5. Tutorial 12 step 7 lists the verified slot with `schemas` and, with them stripped, through the prefix. No overflow at 320 px.

## Out of scope at the time

- Several components per script with different defaults can't be expressed any more.
- Deploying an account with several custom components.
- Typed slot inputs from the schema's `valueType` / `keyType`.
- A Storage table or a Deploy button on the script page's Manifest tab.
