# Tutorial 5 on a signer key the playground holds

Status: shipped. Written 2026-12-02 at `d6c78240` (SDK 0.18.2, multisig client
0.20.0, Bread 1.18.3). PR A, guardian wallets without Bread (#906, merge
`5e9b8b89`), and PR B, the tutorial (#907, merge `037ae10d`), were merged and
deployed on 2026-12-02. Local e2e passed on Testnet; no production e2e yet.
Decisions 4, 5 and 7 were the user's; the others were recommendations taken
as is.

## Why

Tutorial 5 ("Wallet backup using Miden Guardian") was `unavailable` from
2026-11-22. Its guardian wallet's one signer was the connected Bread Wallet,
and the multisig client asks for every signature through
`signBytes(bytes, "word")`, which Bread refuses on purpose since 1.18.1
(`0xMiden/wallet#2139`). On 2026-12-01 a wallet collaborator answered
`0xMiden/wallet#2491`: Bread has no dApp request for Guardian cosigning, the
refusal stays, and the choice is new dedicated requests in Bread or calling
the flow unsupported. Dedicated requests would also need OpenZeppelin's signer
to adopt them (`OpenZeppelin/guardian#611`, unanswered since 2026-11-22).
History of the break: `spec/upstream-sdk-issues.md`, finding M5.

So the signer became a key the playground generates and keeps, as Guardian's
own `examples/web` does in its "Local" mode: an ECDSA one at first
(`EcdsaSigner`), a Falcon one since 2026-12-08 (`FalconSigner`, decision 1).
The lessons (backup, co-signing, recovery with the signer key) don't depend on
who holds the key. The tutorial gains a concrete "you control the signing
key" (the user copies the key and pastes it back to restore) and loses step
2's blind-signing paragraph, which told users to approve opaque requests, the
very thing Bread now blocks.

## Decisions

1. **Scheme: Falcon**, for the signer key and for Miden Guardian's own key
   (`getPubkey("falcon")`). It was ECDSA until 2026-12-08, chosen for its
   short key: 33 bytes serialized (66 hex characters) against Falcon's 1282
   (2564 characters). The post-quantum audit of 2026-12-08 reversed that
   (user's decision): the key is copied with a button and pasted in a
   one-line input, so its length doesn't matter, and tutorial 5's step 6 no
   longer prints it. No ECDSA code is left: a guardian wallet deployed on an
   ECDSA key is treated as disposable. Its key is refused with a message when
   the wallet is loaded or restored; no migration, no alert. Measured locally
   on Testnet, one run each: deploy 3.0–3.5 s on ECDSA and 3.5–4.1 s on
   Falcon, sign and execute a proposal 7.1 s and 12.1 s, restore unchanged
   (about 2 s). No timeout changed.
2. **The key lives in the client keystore only**, put there by the multisig
   client's `bindAccountKey`. Never in `State`: the state is persisted in clear
   and feeds project links. The key reaches no event, log or toast. It still
   follows Save, Open and Resume, because saved projects and snapshots dump
   the client store, secret keys included. `State` carries only
   `signerKeyHeld: boolean` on `AccountMultisig`, because `isMultisigSigner`
   must answer synchronously.
3. **Restore by key alone**, through `recoverByKey` (Guardian's
   `/state/lookup`), not address plus key: one thing to save, and a stronger
   lesson. Several matches restore each one not yet in the workspace.
4. **Decided: the simulated loss keeps the key in the keystore**, so step 6
   can offer it back to a reader who skipped the copy (read from the guardian
   wallet the client store still holds). Removing it would be more honest and
   would strand them.
5. **Decided: the guardian menu items follow the endpoint.** The app has one
   `VITE_GUARDIAN_ENDPOINT_URL`, and `https://guardian.openzeppelin.com/status`
   reports `"environment": "testnet"`, so the items are hidden on Mainnet
   (`mm`) as on MockChain. Before, the connected-private-Bread gate kept them
   out of reach in practice. They come back on Mainnet if a Mainnet endpoint
   is configured.
6. **Bread-signed guardian wallets from older states stay listed, without
   actions** (`signerKeyHeld` unset). No migration, no deletion. A wallet that
   lost the flag to a bug fixed on 2026-12-22 (#983) gets it back at the next
   sync, when the keystore holds its Falcon key (`withHeldSignerKeys`). A tutorial
   run saved before the change shows a "Restart the tutorial" alert on steps
   2 to 6 (`signer-key-alert.tsx`); no e2e reaches it, since it needs a state
   saved before the change.
7. **Decided: two PRs**, so the sandbox change could be checked before the
   tutorial was turned back on.

## Findings

- The multisig client's `bindAccountKey` returns early when the key is already
  bound to that account and throws when it's bound to another: a sandbox
  wallet's key can't double as the signer, so each guardian wallet gets its own
  key.
- `MidenWalletSigner`'s `localAuthSigner` delegate covers request
  authentication, lookups and sessions only; proposals (`signCommitment`) still
  go to the wallet. It is not a way around Bread's refusal, despite earlier
  notes saying so.
- The multisig client's `MidenClient` and the app's client share
  `MidenClientDB_mtst`, so the app's client reads the key back itself
  (`getPublicKeyCommitmentsOfAccount`, `getAccountAuthByPubKeyCommitment`) and
  opening the Guardian tab calls no Guardian endpoint. Two clients on one store
  log "already open in client #1"; harmless, and the app already ran that way.
- Spike timings (2026-12-02, Testnet, Guardian server 0.20.0): deploy and
  register 1 to 2 s; the faucet note is consumable after about 10 s; propose
  and sign under a second each; execute 4 to 5 s. The fee comes out of the
  note. The default worker mode works, so the multisig client's
  `useWorker: false` advice doesn't apply.
- **A restore in a fresh profile lags an execution by a few seconds**: right
  after `executeProposal`, Guardian still served nonce 0; 3 s later, the new
  state. On the same store the local copy is ahead and wins (the tutorial's
  case), but a test that restores into a new browser context must wait for the
  nonce.
- The key's hex parsing lives in `lib/utils/signer-key.ts` (plain node, unit
  tested) and checks the length for a clearer error than
  `AuthSecretKey.deserialize`'s.
- The send path of the transaction dialog asked for Bread before reaching the
  guardian wallet branch; the account page's tabs row and the Guardian tab had
  to wrap at 320 px.
- `e2e/mobile` on 2026-12-02: `mobile-safari` failed every test with
  "WebClient worker failed: the worker script failed to run", on `main` too
  (local Vite); `mobile-chrome` and `mobile-small` passed.
- The spike left two throwaway guardian wallets on Testnet.

## Left out

- A wallet as the signer. If Bread ships dedicated Guardian requests
  (`wallet#2491`) and the multisig client adopts them (`guardian#611`), it can
  come back as an option next to the local key. A multisig client bump now
  means checking the local signers, not Bread.
- Several signers, thresholds above 1, signer changes.
- Guardian sessions: without prompts there is nothing for them to save.
- Guardian on MockChain, and on Mainnet until an endpoint serves it.
- `0xMiden/wallet#2491` still deserves an answer: dedicated requests are what
  a dApp would need, and the playground no longer waits for them.
- A production e2e run of tutorial 5 and `e2e/guardian-wallet.spec.ts`.
