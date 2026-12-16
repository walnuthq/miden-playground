# Project links

Status: shipped. Written 2026-11-23 at `6081a7d`; decisions 1 to 5 taken the
same day, each as recommended. Four PRs, all merged and deployed on
2026-11-23: the multi-root fork `POST /scripts/fork` (#870), the `/open` page
(#871), the terminal script `scripts/share-project.mjs` with
`docs/share-project.md` (#872), and "Share project…" (#873); this file's
status update was #874. `e2e/project-link.spec.ts` passed against production,
and the terminal script's links (one package, three packages) opened there.
It follows `spec/share-and-fork-scripts.md` (#867, #868) and replaces the
project parts of `spec/account-files.md` (its PRs 3 and 4) for sharing.

The use case: someone writes a Miden project locally, often with a coding
agent and `cargo-miden`, and wants one link that shows it working in the
playground: the scripts and the deployed accounts, on the right network, ready
to call. The link format and its bounds are documented in
`apps/web/lib/utils/project-link.ts` and `docs/share-project.md`.

## Decisions

1. **The project lives in the URL fragment, with `v=1`.** No table, no
   migration, no write route, nothing to own or delete, the terminal script
   prints it without another call, and the fragment never reaches the Worker
   or the analytics. Costs accepted: a long link, and it can't be edited once
   shared (sharing again gives another link). Rejected for now: a stored
   `projects` row behind `/p/:id` (short, editable, but a migration, four
   routes, ownership rules, rows nobody deletes). `v` leaves room to add it
   later without breaking old links. The scripts behind a link stay their
   owner's: the link shows their later changes until they're deleted, as a
   script link does.
2. **Opening a link makes a new sandbox with the reader's own copies.** Confirm
   the workspace switch, fork every script in one request, switch network,
   start the sandbox, then import the accounts by address once the new client
   is ready, the same shape as launching an example. Rejected: a read-only
   view, because shared scripts aren't in the workspace, so imported accounts
   couldn't list them as components and Invoke would have nothing to offer.
   This needed the multi-root fork: forking scripts one by one duplicates a
   dependency they share (the bank's notes all depend on `bank-account`), and
   the copies would point at different copies of the account. Title and
   account names come from the link: untrusted text, shown as text, bounded.
   A deleted script is listed as missing and the rest opens; an account that
   can't be imported gets a Retry toast. Opening only reads public state;
   nothing is signed. The result is an unsaved sandbox.
3. **What "Share project" carries.** Every script the API holds (UUID ids),
   drafts included with the share toast's warning; not built-ins. Public
   on-chain accounts, each with a checkbox, ticked by default except the
   connected wallet; private accounts shown disabled with the reason (only
   the address would travel, the reader can't fetch the state). Testnet,
   devnet and Mainnet only: a MockChain sandbox's chain lives in one browser.
   No keys, account files or notes. Offered for sandboxes and examples, not
   tutorials.
4. **The terminal path is a single-file Node script in this repo** (no
   dependency, Node 22+), with a documentation page. Rejected for now: an npm
   package (more to maintain and version with the API; revisit if people use
   the script); documentation only. The owner token is generated on first run
   and kept in the user's config directory, mode 600, so runs keep one owner.
   Its folder rule is a copy of `findPackages`, unit-tested on the same
   fixtures as the web's. A compile failure prints the compiler's error and
   exits 1, so it doubles as a remote build check. The shortest path for an
   agent needs no account handling: upload, open the link, deploy in the
   playground, then "Share project" for a link with the accounts.
5. **`--account` (accounts deployed outside the playground) ships, because the
   digests agree.** Compared 2026-11-23 (cargo-miden 0.11.0, the export's
   `Cargo.lock`) for `counter-account`, `bank-account`, `deposit-note` and
   `init-tx-script`: the package commitment, every procedure digest and every
   dependency digest are the same in the API's build and a local
   `cargo miden build --release`; only the `.masp` bytes differ (same size,
   14 908 bytes for the counter). The playground matches components by
   procedure digest, so the account lists the forked copies. Caveat kept in
   the docs: other dependency versions can give other digests. Registry
   verification is separate (by package id): an account deployed elsewhere
   isn't verified until someone presses Verify.

## Findings

- The terminal path needed no API change: on 2026-11-23 a Node
  `POST /scripts/import` with a token made on the spot compiled in 5.2 s;
  `GET` answered `writable: true` with the token and `false` without;
  `DELETE` with it worked.
- Limits a terminal user hits: 16 packages (`MAX_PACKAGES`, also the fork's
  bound), 512 KB per source, 2 MB per request, and the API's rate limit of 5
  imports a minute per address (`apps/api/lib/rate-limit.ts`).

## Left out

- Stored, short or editable links (decision 1's option B).
- Updating an uploaded project in place from the terminal: each run creates
  new packages and a new link.
- An npm package for the script (decision 4).
- Account files, private accounts, keys and notes (`spec/account-files.md`).
- A gallery or listing of shared projects.
