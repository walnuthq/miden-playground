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
  // 6 is what the machine takes, not a service's limit: no test that stays off
  // Para (e2e/base-test.ts) adds to its rate limit, and the local API never
  // answered 429, even at 8. Full suite on 12 cores, 2026-12-19: 11.8 min at 4
  // workers, 9 at 6, 9.7 to 10 at 8, where each test runs slower and one of two
  // runs had failures the others don't (a click on an editor still scrolling, a
  // note that never showed up). Production takes 6 too: 11.2 min, none flaky.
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
