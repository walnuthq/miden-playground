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
  // Checks the Bread Wallet version (see e2e/global-setup.ts).
  globalSetup: "./e2e/global-setup.ts",
  // Each test has its own browser store and creates its own accounts, so spec
  // files run in parallel. What they do share can't collide within a run:
  // tutorial 6's count check tolerates other increments.
  //
  // Only tutorial 4 and a test of para-start.spec.ts reach Para
  // (e2e/base-test.ts), whose rate limit held this at 4. The limit is now most
  // likely the machine. Full suite on 12 cores, 2026-12-19, with no 429 from the
  // local API in any run:
  //   4 workers: 11.8 min, load 9.
  //   6 workers: 9 min twice, load 17, the median test 1.13x as long as at 4.
  //   8 workers: 9.7 and 10 min, load 25 to 35, the median test 1.5 to 1.7x. One
  //     of the two runs had two flaky tests of a kind not seen at 4 or 6: a click
  //     that landed off screen, a note not listed within 3 minutes.
  //   6 workers against production: 11.2 min, none flaky.
  fullyParallel: false,
  workers: 6,
  forbidOnly: !!process.env.CI,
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
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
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
    // the badge of an unreachable node
    // and the two upgrade tutorials must fit there too.
    {
      name: "mobile-small",
      testMatch:
        /mobile\/mobile-(sandbox|header|node-health|tutorial-script|upgrade-tutorial|post-quantum-tutorial)\.spec\.ts/,
      use: { ...devices["Galaxy S9+"] },
    },
  ],
});
