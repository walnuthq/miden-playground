# Mobile UX

Status: first pass shipped in PR #760 (merged and deployed 2026-11-05); items
1 and 2 of "Left out" (the shell before the WASM, #764; the precompressed
WASM, #768) shipped on 2026-11-05 too. Left: items 3, 4
and 5.

The playground was built for desktop. A pass at iPhone 14 size (390 px) on
2026-11-04 listed fixes, scored by priority and effort. The conventions the
work set are in `docs/claude/phone-layout.md`, `docs/claude/tutorial-copy.md`
and `docs/claude/script-editor.md`.

## Shipped in #760

The phone sidebar closes after navigating; the header fits down to 320 px;
tables hide secondary columns below `md`; the script editor gets a files menu,
a collapsed console and no minimap; the tutorial is a bottom panel that
reopens when a step's action is done; the app shell renders the real layout,
actions disabled, while the client initializes; the `e2e/mobile` projects
(`mobile-safari`, `mobile-chrome`, `mobile-small` at 320 px) run the phone
layout, and found an off-screen Submit, unnamed icon buttons and three 320 px
overflows.

Decisions:

- Delegated proving was already in place on every remote network: only the
  Local network proves in the browser.
- Auto-sync and the app's own sync pause while the tab is hidden: 0 requests
  a minute instead of ~92 to the node and the note transport.
- Monaco is read-only below 768 px. Tutorials 7, 8 and 12, the only steps
  that ask for typed code, got "Add to my script" buttons instead.
- One tutorial wording for both layouts: icon-only buttons are named with
  their icon, with no sidebar references; "click" stays.

## Left out

### 1. App shell before the WASM loads (first visits): done

Shipped in #764. Before it, the shell only painted once the client WASM was
downloaded and compiled: the SDK's eager entry awaits the WASM when its module
loads, and every app module, the shell included, was in that one static
graph. Now the entry's static graph is SDK-free and the root route is lazy
with `AppShell` as its `HydrateFallback`; `vite build` enforces it
(`shellIsSdkFree`). Rules in `docs/claude/phone-layout.md`.

**Measured** (fresh browser context per visit, Pixel 7 emulation, CDP
throttling, medians of 3; `performance` marks from a `MutationObserver` on the
home page's "Show all N tutorials" button: visible = shell, enabled = app).
Before, with the one static graph:

| Profile                                         | DOMContentLoaded | WASM fetch                                    | Shell | App usable |
| ----------------------------------------------- | ---------------- | --------------------------------------------- | ----- | ---------- |
| Production, 4G-ish (9 Mbps, 170 ms RTT, 4× CPU) | 2.0 s            | 2.1 → 7.4 s (5.5 MB brotli)                   | 7.9 s | 10.4 s     |
| Local `wrangler dev` build, same profile        | 2.0 s            | 2.2 → 8.0 s (6.2 MB: wrangler's brotli level) | 8.5 s | 10.7 s     |
| Local, LTE-ish (30 Mbps, 60 ms RTT, 2× CPU)     | 0.7 s            | 0.8 → 2.5 s                                   | 2.7 s | 5.0 s      |

The 42 modulepreloaded JS chunks (1.2 MB brotli) saturated the link until the
eager entry evaluated, then the WASM download is bandwidth-bound. Bytes are
what gate the usable app (item 2); the shell was gated by the module graph.

After the split (local build, same profiles; the entry's graph is 30 chunks,
~240 KB brotli):

| Profile        | DOMContentLoaded | WASM fetch  | Shell | App usable |
| -------------- | ---------------- | ----------- | ----- | ---------- |
| Local, 4G-ish  | 1.4 s            | 2.7 → 8.6 s | 1.5 s | 10.7 s     |
| Local, LTE-ish | 0.5 s            | 0.9 → 2.7 s | 0.6 s | 4.2 s      |

Without the low-priority modulepreloads for the lazy layouts
(`preloadLazyLayouts`), the app came 0.4–0.65 s later than before the split:
their chunks were only discovered once the entry had run.

**Tried and dropped: preloading the WASM from `index.html`**
(`<link rel="preload" as="fetch" crossorigin fetchpriority="low">`, injected
by a build plugin). Chromium reuses it for wasm-bindgen's `fetch(url)`: the
download starts at 0.2 s instead of 2.1 s, but ends only 0.4 s earlier (4G)
or 0.15 s (LTE), since the link was already busy with the JS. WebKit never
reuses it, whatever the `crossorigin`, `type` and `fetchpriority` attributes:
the main thread downloads the WASM twice, in parallel, and logs "preloaded
using link preload but not used". A phone on Safari would get slower. Not
rechecked in real Safari: Playwright's WebKit has no HTTP cache (see item 2),
so that double download may not happen there. Chromium's small gain doesn't
justify reopening it.

**Not the answer: the `/lazy` entry.** It's the entry that defers the WASM,
but `docs/claude/vite-build.md` forbids it: two entries mean two WASM instances
(`WASM_CLASS_MISMATCH`). The split keeps the one eager entry and moves it
behind the lazy root route instead.

**Measuring.** Production, or a local `vite build --mode development` served
by `wrangler dev`, a fresh browser context per visit, throttled over CDP as
above: unthrottled localhost serves the 21 MB WASM almost instantly. Local
sizes aren't production's: `wrangler dev` sends browsers gzip (see
`docs/claude/vite-build.md`).

### 2. Precompressed WASM: done

Shipped in #768. The client WASM is 21.6 MB raw. Workers static assets don't
serve prebuilt `.br` files, so the build writes `assets/*.wasm.br` (3.97 MB;
~35 s of build time locally, ~59 s on CI) and the Worker serves it with
`encodeBody: "manual"`. Rules in `docs/claude/vite-build.md`.

**Measured** on a `wrangler versions upload` preview URL (a `--mode
development` build, Cloudflare's edge, not behind Vercel's proxy) against
production. Chromium, fresh context, 9 Mbps, 170 ms RTT, no CPU throttling,
medians of 3. After the deploy, `playground.miden.xyz` serves the same
3,968,598 bytes through Vercel; the timings weren't repeated there.

|               | Production | Preview | Gain   |
| ------------- | ---------- | ------- | ------ |
| WASM bytes    | 5.60 MB    | 3.97 MB | −29%   |
| WASM download | 5.46 s     | 3.91 s  | −1.5 s |
| App usable    | 8.86 s     | 7.70 s  | −1.2 s |

Browsers advertise zstd, and Cloudflare's on-the-fly compression answered them
with it, so 5.60 MB was the real baseline, not the 5.8 MB of brotli that curl
got. `instantiateStreaming` resolves on the brotli response in Chromium and
WebKit.

**No double download.** The page and the SDK's web worker each load the WASM,
and the HTTP cache serves the worker's. Fresh visit, logging server in front of
the build, 2026-11-05:

| Browser           | WASM requests reaching the server                     |
| ----------------- | ----------------------------------------------------- |
| Safari 27.2       | 1 (the worker script and its WASM chunk did load)     |
| Chromium          | 1, then a 304 for the worker's (~700 bytes)           |
| Playwright WebKit | 2 full downloads, and a third for a same-page `fetch` |

Playwright's WebKit doesn't use an HTTP cache, so don't count downloads with it.
No real iPhone or iOS simulator was checked; Safari on macOS is the closest.

Chromium's 304 came from a `Vary` on client hints in `public/_headers`,
inherited from `@simpleanalytics/next`: the worker's fetch doesn't send them.
`Vary` became `Accept-Encoding` alone (the hints went with Simple Analytics on
2026-11-30). Same build on two preview URLs, alternating, Chromium, 9 Mbps,
170 ms RTT, medians of 5:

|                                | Vary on hints | `Vary: Accept-Encoding` |
| ------------------------------ | ------------- | ----------------------- |
| Worker's WASM, first visit     | 304           | From cache              |
| WASM revalidations on a reload | 2             | 0                       |
| App usable, reload             | 1.62 s        | 1.26 s                  |
| App usable, first visit        | 8.37 s        | 7.74 s (within noise)   |

### 3. Para in parallel with the Miden client

Para's provider is mounted inside `MidenProvider`. As an ancestor it would
become the Miden client's external keystore. So Para starts initializing only
once the Miden client is ready, and the app becomes usable ~280 ms later
than it could. Para's provider no longer holds the page back until its client
is ready (`waitForReady: false`), so the page doesn't pay for this any more:
what's left of this item is how soon a Para wallet can connect. Para's provider accepts a prebuilt client, so creating it
early, outside `MidenProvider`, could overlap the two. But
`@miden-sdk/para-react`'s `ParaSignerProvider` builds the client config itself,
and its types don't allow passing one. That needs an override, or an SDK
option. Measure first how much of the ~280 ms a prebuilt client saves; some of
it is Para's mount-time work.

### 4. Faucet proof of work in Web Workers

Creating a wallet took ~28 s on a desktop CPU: the faucet's proof of work
(`lib/faucet-pow.ts`), a funding transaction, then waiting for the commit. The
proof of work runs on the main thread in ~30 ms batches, at ~1.4 M
attempts/s on desktop. A phone hashes several times slower, and the faucet
rejects a challenge 30 s after issuing it (the playground gives up on a
challenge after 20 s). Under load, a phone could fail to get funds. Splitting
the search across `navigator.hardwareConcurrency` workers would speed it up on
multi-core phones and keep the UI responsive. Not picked in the first pass.

### 5. Toasts cover the header

Noticed on 2026-12-24 while working on the e2e suite (#991). Below 768 px
toasts show at the top center (`AppToaster` in
`apps/web/components/lib/root-layout.tsx`), because the tutorial panel holds the
bottom. After a transaction they cover the header, its sidebar button and the
top of the page for several seconds, and take the taps meant for them. A toast
under a resting pointer never expires: seen with Playwright's mouse, not checked
with a finger on a real phone.

Not designed yet. Options: offset the toasts below the header (they would still
cover the top of the page), let taps through them (their buttons, if any, must
keep working), or show fewer or shorter ones on a phone.

The e2e helper `toggleSidebar` (`apps/web/e2e/projects-menu.ts`) lets clicks
through the toasts to get around this. Once it's fixed, remove that workaround,
so that the phone specs check the fix.

### Dropped: submitting the previewed transaction

Each transaction runs the VM twice: once for the preview, then again on
Submit (`useTransaction().execute`). Measured on production, desktop: the
second execution costs 84–254 ms, about 5% of a ~3 s Submit. The rest is
network and remote proving. Scaled to a phone, that's roughly 0.3–1 s. Not
worth it: it needs a staleness check (the account's nonce) and a copy of the
WASM result (`applyTransaction` consumes it). Chrome can't throttle Web
Workers, so a real phone measurement would be the only reason to reopen it.

### Not done: touch editing

Editing code on a phone isn't supported, on purpose: the editor is read-only
below 768 px. Reconsider only if tutorials start asking for free-form code.
