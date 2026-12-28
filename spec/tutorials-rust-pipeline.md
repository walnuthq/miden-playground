# Tutorials on the real Rust compilation pipeline

Status: historical. Tutorials 6 to 12 were rewritten in MASM in November 2026 (`spec/remove-rust.md`, plan 07): nothing below describes the code any more. Written 2026-11-06; PR A merged as #779, PR B as #781, PR C as #782 (2026-11-08), PR D as #784, PR E as #785 and PR F as #787 (2026-11-09).

Before this work, tutorials 7 and 8 "compiled" through `apps/web/lib/mock-api.ts` (a hand-written MASM program after a one-second sleep) and tutorials 6 and 9 seeded MASM built-ins with a Rust source attached. The six PRs moved all of them onto real Rust packages compiled by api-compile, as tutorials 10 to 12 already were: shared plumbing (A), then tutorials 6, 7, 8 and 9 (B to E), then the deletion of `mock-api.ts` and the MASM counter built-ins (F). Compiling a template then took 0.5 to 1.7 s locally (2026-11-06), about 2.7 s warm and 6 s after a wake in production (2026-11-03).

## Facts verified on the Rust pipeline

Checked 2026-11-06 against the local API and `@miden-sdk/miden-sdk` 0.17.8 with the `miden` crate 0.15. Kept for what they say about Rust-built packages, should any reappear (verified registry records, old exports).

- **Storage slot names derived from the script name**: `<script name>::<snake(trait)>::<field>`, with only the characters outside `[A-Za-z0-9_]` turned into `_` and no word splitting (`counter2` gives `counter2::…`, `counter-v2` `counter_v2::…`; `derive_storage_slot_name` in miden-base-macros 0.15). `storageSlotName` first applied `snakeCase` and got it wrong (`counter_2::…`), found in PR C.
- **Procedure digests depended on the package name** (`my-counter`'s `get-count` differs from `counter-account`'s), so no digest could be hard-coded.
- **The compiler's MASM was not readable teaching material**: 1,878 lines for the counter, procedures wrapping an `init` and WASM-lowered code, and a constant like the increment didn't appear as `add.5` or `push.5` anywhere.
- **A note's entry point is the export marked `note_script`** in `attributes.attrs` (`[{ "Marker": "note_script" }]`), not the first export and not one named `run` (the P2ID template's was `script`, its first export `build-recipient`). A compiled note's script root equals that export's digest. Hence `entryPointExport`: the marker, then `run` for packages stored before api-compile reported attributes, then the first export.
- **The 0.15 SDK had no `tx::get_block_number`**: it was `tx::get_reference_block_number() -> BlockNumber` (`as_felt()`, `as_u32()`, `PartialOrd`), and `BlockNumber` had no felt representation, so a note input holding a height had to be a `Felt`.
- **Note inputs followed the struct's felt representation**: `AccountId` serialized `prefix` then `suffix`, the reverse of the MASM P2ID layout (suffix, prefix). Confirmed on Testnet in PR D.
- **A compiled Rust note called the Rust basic wallet, not the standard one** (found in PR D). `#[account(basic_wallet::BasicWallet)]` bound the note to the `basic-wallet` package it was compiled against, and it called `receive_asset` by that package's MAST root (`0x086e7fa3…`), while the standard wallet that the SDK's wallets, Bread and Para carry has another (`0xd7416b79…`), with no 0.15 binding to it. So no standard wallet could consume a note built from the Rust P2ID template ("procedure with root digest … could not be found"); tutorial 8 deployed its Test Wallet with an embedded Rust basic wallet as a workaround. The MASM rewrite resolved this: a MASM P2ID note calls the standard wallet's procedures.

## Decisions that outlived the Rust code

- **One counter package everywhere** (`counter-account`, map slot, key `1`): tutorial 6 reads it, 7 customizes it, 9 deploys it as a network account, 10 to 12 use it. The value-slot variant went.
- **One Testnet counter shared by tutorials 6 and 10**, through the constants in `lib/constants.ts`, so a Testnet reset means one redeploy.
- **Deploying from a tutorial skips registry verification** (`verify && !tutorialId` in `deployAccount`), so tutorial counters don't pile up in the registry.
- **The retired MASM counter keeps its id in `retiredScriptIds` / `retiredComponentIds`** (PR F). `counter-contract` was a built-in, so every persisted state, saved project and tutorial snapshot held a copy; deleted as a built-in, the copy would have shown on the Scripts page and been picked up by tutorials 7, 11 and 12 (which take the first non-built-in account component script) in a resumed run. Keeping the id as retired hid the copies (`e2e/retired-built-ins.spec.ts`). Removed on 2026-12-27 (user): a leftover copy is now one of the user's scripts.
- **Tutorial 9's starter scripts are read-only**: a counter recompiled from other code would lose the procedures the note calls, and the network transaction would fail with nothing to show in the Playground. A run started while the API was down gets a "Restart tutorial" alert (`e2e/tutorial-9-missing-scripts.spec.ts`).

## Open questions at the time

- Tutorial 6's step 3 was the only place the tutorials explained Miden Assembly; PR B dropped that walkthrough, since compiled output can't carry it. Moot since the MASM rewrite.
- Whether tutorial 6 should mention the registry (its imported counter was verified): at most one sentence, tutorial 12 covers verification.
