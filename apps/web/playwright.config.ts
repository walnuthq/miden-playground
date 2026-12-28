import { defineConfig, devices } from "@playwright/test";

// End-to-end tests. They run against a live Playground. Those that need a real
// network run on testnet, where transactions are proven and submitted for real:
// expect minutes per test. The others start on the MockChain
// (e2e/mock-chain-start.ts) and take seconds.
//
// PLAYWRIGHT_BASE_URL selects the deployment (default: local dev server, which
// must already be running, along with apps/api for tutorials that compile
// scripts).

// The phone specs that run at 320 px (`mobile-small`): every page of a sandbox,
// a tutorial's read-only script page, the header of a wallet tutorial (its
// widest), the badge of an unreachable node, the two upgrade tutorials, and
// the swap order dialogs and an order's note page must fit the narrowest
// phones too.
const NARROWEST_PHONE_SPECS =
  /mobile\/mobile-(sandbox|header|node-health|tutorial-script|upgrade-tutorial|post-quantum-tutorial|swap-orders|swap-tutorial)\.spec\.ts/;

export default defineConfig({
  testDir: "./e2e",
  // Checks that the Playground answers, and the Bread Wallet version (see
  // e2e/global-setup.ts).
  globalSetup: "./e2e/global-setup.ts",
  // Each test has its own browser store and creates its own accounts, so spec
  // files run in parallel. What they do share can't collide within a run:
  // tutorial 6's count check tolerates other increments.
  //
  // Measured on 12 cores (2026-12-25), the full suite on a good connection, one
  // run each: 7.8 min at 8 workers, 8.3 at 10, 8.1 at 12. With more workers each
  // test takes longer (4,638 s of tests in all at 10, against 3,498 at 8).
  // On a bad one, `maxFailures` stopped a run at 8 workers too: before suspecting
  // the count, look for requests to unrelated hosts that time out.
  // The API's rate limit doesn't count: each browser context is a client of its
  // own for the local one (e2e/api-client.ts).
  fullyParallel: false,
  workers: 8,
  forbidOnly: !!process.env.CI,
  // Tests that failed on their retry too. Past a few, the connection, testnet or
  // the branch is broken, and the rest of the run only waits for timeouts: on
  // 2026-12-22 a bad connection made a run last 37 min, whose fifth failure came
  // after about 7. `--max-failures=0` runs everything.
  maxFailures: 5,
  // The last resort, as it replays the whole test: a step whose transaction
  // testnet failed is first retried in place (e2e/settled.ts, logged as
  // `[retry 1/2]`). This one is for what can't be: a wallet's approval, a
  // transaction that may have landed, a bare timeout. A test that passes on it
  // is reported as flaky, so it stays visible.
  retries: 1,
  // For the longest tests, with a few steps retried. A failure rarely waits
  // for it: the waits of e2e/settled.ts end as soon as the app reports one.
  timeout: 10 * 60_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    // Transactions get their own longer timeouts; anything else that takes
    // this long is a locator that will never match.
    actionTimeout: 60_000,
    // A load (`goto`, `reload`) waits for the `load` event, which a request
    // nobody answers (a CDN, a font) holds forever: without this, until the
    // test's timeout. Not below a minute: headless WebKit needs about 30 s
    // against production. It reaches the contexts a test or fixture makes
    // itself too (`browser.newContext()`, Bread Wallet's persistent one).
    // `openWhenReady` (e2e/settled.ts) loads the page once more.
    navigationTimeout: 60_000,
    // What a passing test records is thrown away, but still costs its CPU: the
    // trace's screenshots and the video took half of the run's (450 s against
    // 235 for 14 tests, 2026-12-24). So the trace has none (it keeps its
    // actions, DOM snapshots, network and console), and only a retry is filmed.
    trace: { mode: "retain-on-failure", screenshots: false },
    screenshot: "only-on-failure",
    video: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      // The desktop layout: the mobile specs run in the projects below.
      testIgnore: /mobile\//,
      use: {
        ...devices["Desktop Chrome"],
        // Set after the device preset, which would otherwise override it.
        // Narrower viewports switch the sidebar and tutorial panel to their
        // mobile layout.
        viewport: { width: 1440, height: 900 },
      },
    },
    // The phone layout (e2e/mobile), on both phone engines: Safari's WebKit
    // (much slower to start the client headless) and Chrome for Android.
    // `mobile-chrome` skips the specs `mobile-small` runs at 320 px below: on
    // a wider screen (412 px) the same engine only repeated them, and
    // `mobile-safari` still runs them at 390 px.
    {
      name: "mobile-safari",
      testMatch: /mobile\/.*\.spec\.ts/,
      use: { ...devices["iPhone 14"] },
    },
    {
      name: "mobile-chrome",
      testMatch: /mobile\/.*\.spec\.ts/,
      testIgnore: NARROWEST_PHONE_SPECS,
      use: { ...devices["Pixel 7"] },
    },
    // The narrowest phones (320 px).
    {
      name: "mobile-small",
      testMatch: NARROWEST_PHONE_SPECS,
      use: { ...devices["Galaxy S9+"] },
    },
  ],
});
