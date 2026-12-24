import { defineConfig, devices } from "@playwright/test";

// End-to-end tests. They run against a live Playground. Those that need a real
// network run on testnet, where transactions are proven and submitted for real:
// expect minutes per test. The others start on the MockChain
// (e2e/mock-chain-start.ts) and take seconds.
//
// PLAYWRIGHT_BASE_URL selects the deployment (default: local dev server, which
// must already be running, along with apps/api for tutorials that compile
// scripts).
export default defineConfig({
  testDir: "./e2e",
  // Checks that the Playground answers, and the Bread Wallet version (see
  // e2e/global-setup.ts).
  globalSetup: "./e2e/global-setup.ts",
  // Each test has its own browser store and creates its own accounts, so spec
  // files run in parallel. What they do share can't collide within a run:
  // tutorial 6's count check tolerates other increments.
  //
  // Measured on 12 cores (2026-12-24), once passing tests recorded less (`trace`
  // and `video` below). Before that, 8 workers were no faster than 6.
  //   28 MockChain tests, twice at each count:
  //     6 workers: 137 and 141 s. 8: 113 and 115 s. 10: 104 and 105 s.
  //   Full suite, on a good connection:
  //     8 workers: 10.0 and 11.1 min (14.2 at 6, recording as before).
  //     10 workers: not known, its only run was on a bad connection.
  // On a bad one, `maxFailures` stopped a run at 8 workers too: before suspecting
  // the count, look for requests to unrelated hosts (Monaco's CDN) that time out.
  // The API's rate limit (60 a minute, all workers together) refused nothing.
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
    {
      name: "mobile-safari",
      testMatch: /mobile\/.*\.spec\.ts/,
      use: { ...devices["iPhone 14"] },
    },
    {
      name: "mobile-chrome",
      testMatch: /mobile\/.*\.spec\.ts/,
      use: { ...devices["Pixel 7"] },
    },
    // The narrowest phones (320 px): every page of a sandbox, a tutorial's
    // read-only script page, the header of a wallet tutorial (its widest),
    // the badge of an unreachable node, the two upgrade tutorials, and the
    // swap order dialogs and an order's note page must fit there too.
    {
      name: "mobile-small",
      testMatch:
        /mobile\/mobile-(sandbox|header|node-health|tutorial-script|upgrade-tutorial|post-quantum-tutorial|swap-orders|swap-tutorial)\.spec\.ts/,
      use: { ...devices["Galaxy S9+"] },
    },
  ],
});
