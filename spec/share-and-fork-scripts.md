# Share and fork scripts

Status: shipped. Written 2026-11-19 at `7127b64`; decisions 1 to 4 made on
2026-11-23. Owners in the API, the shared view with Fork, and Share shipped as
#867 (merged and deployed 2026-11-23, `cf96d1c`); refusing tokenless writes
shipped as #868 (`60f5366`, same day). It supersedes the deferred
`plans/006-script-write-access.md`, which recorded the problem and the
maintainer's intent (an owner token, scripts tied to the wallet address).
`docs/claude/script-editor.md` describes the owner token as built.

## Why

Before this, the API had no owner: `PATCH /scripts/:id` and
`DELETE /scripts/:id` worked for anyone holding the id, and the `read_only`
column was checked by no route. So a shared link handed out write access, and
verification by package id submitted whatever the files were at that moment.
Checked on 2026-11-23: a visitor's script page showed Compile and sent the
`PATCH` (only the local result was dropped); deleting needed a direct request.
The feature is a Share action, a read-only view for whoever opens the link,
and Fork for an editable copy; only-the-owner-writes is what makes the link
safe to hand out.

## Decisions

1. **Ownership: a local secret now, a wallet later (option C, building B
   only).** The browser generates a random token once, keeps it in
   `localStorage`, and sends it as `Authorization: Bearer`; the API stores a
   SHA-256 of it on the package and compares in constant time. No wallet, no
   prompt. Clearing site data loses ownership: the user forks their own
   script, which is cheap. A later release may let a connected wallet claim
   the local token's scripts, costing one signature, once, to recover
   ownership in another browser; nothing in B has to be undone for that.
   Rejected: a wallet signature per write (option A). Most script work
   happens with no wallet (tutorials 6, 7, 10 and 12, the MockChain sandbox),
   the API would need Falcon/ECDSA verification and a challenge scheme, and a
   signature prompt before saving a script is ruled out, so it would also
   need a session token: the largest option. Rejected too: the connected
   wallet's address as the token. An address is public and the comparison
   would happen in the browser, so the API couldn't tell the caller from
   anyone sending the same header; it would also split ownership across
   Bread testnet, Bread mainnet and Para addresses.
2. **Scripts with no owner are claimed on first write.** A write with a token
   to an ownerless package sets the owner, so existing users claim their
   scripts the next time they compile. Someone holding a link could claim
   first: the same exposure as before, once instead of forever. Rejected:
   staying open (the hole stays for everything already shared) and freezing
   (every user forks every script, and saved projects and tutorial runs
   reference script ids). Claiming every local script when the new bundle
   first loads was offered and declined: the window it closes doesn't justify
   another route. Tokenless writes were allowed for one release only, for
   old bundles in open tabs; #868 refuses them.
3. **A fork is a deep copy** of every non-built-in dependency, so it keeps
   compiling whatever the author does next. By reference was rejected: the
   fork would pick up the author's later edits or break when they delete.
   Sharing one script shares its dependencies' sources too (they are
   readable through `GET`), and the Share toast says so.
4. **Delete: no change.** Deleting a script others forked is harmless with
   deep copies; one others have open is a 404 for them, as before.

Smaller calls made with them:

- One token per browser, not per workspace or saved project: projects and
  tutorial runs share scripts by id.
- No "Add to this sandbox" for a script the caller owns that isn't in the
  current workspace: it gets the shared view and Fork, at the cost of a
  duplicate. Add the button if someone asks.
- No Fork while a tutorial is active (it would add scripts the steps don't
  expect); the banner says to leave the tutorial first.
- Share has no first-use dialog: every "Link copied." toast says what the
  link gives (read access to the script and its dependencies, at their
  current and future contents, until deleted), plus "Compile to share your
  latest changes." for a draft, since the link shows the last compile.
- No analytics events for Share and Fork: the allowlist is append-only, so
  they deserve their own decision.

## Findings

- Verification by package id needs no ownership: it reads the stored files
  and asks the registry to compare them with what's on chain, revealing
  nothing the public `GET` doesn't. What mattered was that a stranger can no
  longer swap the files under an id.
- Examples and tutorial starters are created per user
  (`POST /scripts/examples/:exampleId` inserts new rows), so they get the
  caller's owner. Built-ins and the tutorials' embedded packages aren't rows
  (non-UUID ids), and no route sets `read_only`: nothing shared can be
  claimed.
- Fork is an unauthenticated write amplifier: it is bounded to `MAX_PACKAGES`
  (16) packages, 400 beyond, and copies stored rows without compiling. The
  rate limiter, which never refused in production until it moved to a Durable
  Object, allows a client 60 requests a minute, shared with the other limited
  routes except imports (`apps/api/lib/rate-limit.ts`).
- `GET /scripts/:id` used to return dependencies as bare ids, so a shared
  script's dependencies table had no names: it now returns objects, as the
  web's `Script` type expected. It returns `writable`, never the hash (false
  only for another owner's package: an ownerless one is writable, since a
  write would claim it).
- After clearing site data, a script still in the local state that the API
  says isn't writable shows read-only with the banner, and deleting it only
  removes it from the workspace. A saved project opened in another browser
  would behave the same if project export ever ships (`spec/project-export.md`);
  carrying the token in an export was judged a bad idea (it's a secret).
- Tooling that writes to the API must send a token of its own
  (`check-templates.ts`, `compile-examples.ts`).
- Deploy order: the API first (it runs the migration). A web bundle ahead of
  the API only loses Fork (404, with a toast).

## Left out

- Wallet-bound ownership (decision 1's later step), accounts, profiles, a
  public gallery.
- Immutable snapshots (a link pinned to one version): worth considering if
  verification by package id needs it.
- Collaboration, comments, version history.
- Analytics for Share and Fork.
