# Create Note dialog: preview the note's consumption, and typed note storage

Status: **deployed** (PR #852, 2026-11-17, 989be0d). Playground only. `docs/claude/simulation.md` has the rules as built.

What shipped: an optional **"Preview consumption"** button in the Create Note dialog, which runs the note against the recipient's current state with `simulateNote` on the app's client and shows the effects in `SimulationResultDialog`; and typed note storage in the dialog, from the package's note storage schema, through a block shared with the Simulate tab (`components/procedures/note-storage-fields.tsx`).

## Decisions (made with the owner)

- **Optional button, not a mandatory step nor an inline automatic panel.** Create works as before.
- **A failed preview explains itself and never blocks Create**: some failures aren't the note's fault (a wallet-held recipient, a timelocked note before its height). The dialog says the preview runs at the current block and the outcome can differ at consumption.
- **The app's client, never the mock client**: the recipient is a real sandbox account, which crashes the mock chain.
- **Consumption only**: the creating transaction is signed by the wallet and isn't executed here.

## Typed note storage: the rules that had to hold

This half changes what a user types to create a real note on a real network: a mistake commits a note with the wrong storage, possibly unconsumable with its assets stuck.

- **Same felts, same order** as typed by hand (`noteStorageFelts`: an account id is prefix then suffix, a word its four elements, a `u64` low then high 32 bits). Proved on a real network by tutorial 8: the committed note's storage was the Test Wallet's prefix, suffix, then the height, step 4 completed, and the Test Wallet consumed the note.
- **Raw felts stay available**: typed fields show only when the script has `metadata.noteStorage` and every field can be typed. Otherwise (older compiles, including saved projects and resumed tutorial runs; untypable fields; drafts) the raw fields show, unchanged. An "Enter as raw felts" toggle keeps the old escape hatch for an account id that isn't in the sandbox.
- Invalid typed fields disable Create and Preview; changing the script resets the storage; `newNote` keeps `noteStorage: string[]` and the dialog flattens.
- Tutorial 8's step 4 branches its copy on what the dialog will show (typed or raw) and keeps its teaching point: the script checks the consuming account against the storage field, not the recipient picked at the top, which only tags the note. Tutorials 9 and 11 were reworded ("This note has no storage.").

## Checks (2026-11-17, SDK 0.17.10, testnet)

- The connected Bread wallet as sender and a No Auth counter as recipient previews fine (`count_map` 0 → 1).
- A network counter runs the note locally, as a regular and as a network note.
- A wallet-held recipient isn't reachable from the dialog (the combobox leaves the connected wallet out unless it signs a multisig); an imported one would fail on `miden::protocol::auth::request`, with the existing hint.
- Tutorial 8's timelocked note before its height fails with `assertion failed with error code: 10154102372021603817` (the note's own `assert!`, no message, so no hint). At height 0 it succeeds and the Test Wallet gains 1 USDCX. Hence no preview sentence in tutorial 8.
- A sandbox faucet's asset works (the faucet is loaded from the node). Don't test it by importing Testnet's public faucet: later account checks stall for over a minute.
- Nothing is written to the store's account and note tables. With an asset, executing caches the faucet's code (`accountCode`, `foreignAccountCode`), as any transaction with that asset does.

## What a preview can't tell

Whether the sender can fund and pay for the note; the state at consumption time; a recipient the sandbox doesn't track or whose key isn't in the Playground.

## Left out

Previewing the creating transaction on the sender; a note argument in the dialog; previewing on a simulated account (that's the Simulate tab); typed fields for schema types the form can't type. Several assets per note was out of scope here (`spec/simulate-assets.md` made a simulated note's assets a list).
