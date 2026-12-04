# Raw felts for procedure arguments the form can't type

Status: **deployed** (PR #863, merged and deployed 2026-11-20, 3b27b96). It takes the "raw felts fallback" of `spec/simulation-follow-ups.md` ("Argument types the form can't type"). `docs/claude/simulation.md` has the rules as built.

What shipped: a parameter the arguments form can't type (anything but `Felt`, `Word`, `AccountId`, `Asset`) whose manifest layout is a struct with only `"Felt"` leaves is entered as raw felts, one input per felt in field order, in the Simulate tab and in the account page's Invoke dialog. Before, one such parameter (the basic wallet's `note-idx`, `asset-id`) made the whole procedure uncallable. Other types still show "arguments of type … aren't supported yet".

## What the investigation found

Against the local api-compile (sdk 0.15, the production image's toolchain), with a counter given a record, a `NoteIdx`, a `u64`/`u32`/`bool`, an `Option<Felt>` and a `Vec<Felt>` parameter:

1. **Layout shapes.** Every parameter of the embedded packages is a `Struct` with all-`"Felt"` leaves. A record the package defines is a `Struct` named without a package (`pair`); a `u64`, `u32` and `bool` are the bare strings `"U64"`, `"U32"`, `"I1"`; an option is `{ "Enum": { "name": "option0", … } }`; a `Vec` doesn't compile ("generic type arguments are not supported in exported types"). The code read `param.Struct.name` unguarded, which threw on the bare strings: fixed by widening the type (`MidenTypeLayout`).
2. **The manifest names a layout once**, so the basic wallet's `tag` and `note-type` are `note-idx` there and its `recipient` `asset-id`: an untyped parameter is labelled with its WIT type instead.
3. **Push order**: a type's felts in field order, the first on top of the stack, so pushed last (`push.<last>.….<first>`). The typed cases follow it (`account-id` is prefix, suffix, pushed `push.<suffix>.<prefix>`; an `asset` is its id word then its value word). Proved by runs in `e2e/script-simulate.spec.ts` ("raw felts"): `pick(pair, idx, last)` returns each felt as a digit; `same_id(id, pair)` returns 1 when the pair's raw felts are the typed id's prefix and suffix, 0 when swapped; `create_note(tag, note_type, recipient)` creates a note.
4. **The 16-felt limit**: midenc refuses to compile such an export ("For cross-context calls only up to 16 felt flattened params supported (advice provider is not yet supported)", `frontend/wasm/src/component/lift_exports.rs`). No package has one, so the check is only a guard.

Found by the hand checks and fixed with it: Invoke on a built-in (MASM) component never compiled, its call written as `<name>::` followed by the export's full standards path. It's called by name now, and the built-in basic wallet's exports have signatures, so its `create_note` and `move_asset_to_note` take arguments (raw felts for the untyped ones) from the account page too.

## Known limit

A `note-idx` names an output note created earlier in the same transaction. A lone call has none, so `move_asset_to_note` and the like can be run but fail in the VM unless the index is valid. Running several calls in one transaction is a separate feature.

## Left out

Tracked in `spec/simulation-follow-ups.md`: typed fields for records, options and the `u64`/`u32`/`bool` scalars, several calls in one run, advice inputs, non-fungible assets. Also left: a raw-felts switch for the four typed types, and transaction scripts' `word` argument and note storage, which have their own inputs.
