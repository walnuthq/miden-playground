import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import {
  type BrowserContext,
  type BrowserType,
  expect,
  type Page,
  type Request,
  type Response,
  type TestInfo,
} from "@playwright/test";
import { test as base } from "./base-test";
import {
  breadUsdcxBalance,
  dropCachedWorker,
  unlockWallet,
} from "./bread-wallet";
import { fullRunOnly } from "./quick";
import { isSaved } from "./run-files";
import { act } from "./settled";
import { TRANSACTION_TIMEOUT } from "./tutorial";

// Bread Wallet (Miden's browser extension) for tutorials that sign with a
// connected wallet. Extensions only load in Playwright's own Chromium, in a
// persistent context, so these tests launch their own browser.
//
// - The unpacked extension is installed in the repo's .bread-wallet/extension
//   by `pnpm bread-wallet` (see .bread-wallet/update.mjs).
//   BREAD_EXTENSION_DIR overrides it. Tests using this fixture are skipped
//   when neither exists.
// - By default, each test onboards a brand new Bread wallet, like a new
//   Playground user. It has no funds: tutorials mint what they need.
// - BREAD_PROFILE_DIR and BREAD_PASSWORD (optional): run on a copy of a
//   Chromium profile where Bread has already been onboarded, e.g. to reuse a
//   funded wallet. With BREAD_PROFILE_IN_PLACE=1, run on the profile itself
//   instead of a copy: a wallet that transacts on a real chain (the Mainnet
//   one) must keep its state, or its copy's transactions leave the profile's
//   account behind the chain. Tests sharing it then can't run in parallel. The profile must come from Playwright's Chromium: Chrome
//   and Chromium builds can store the extension's IndexedDB differently, and
//   Bread then starts with an empty account database. The extension ID comes
//   from the `key` that `pnpm bread-wallet` adds to the manifest, so it's the
//   same wherever the repo lives.

const POPUP_TIMEOUT = 60_000;

// Funding from Bread's "Fund your wallet" prompt (`bread.fund`) goes in three
// stages, each with a signal of its own (Bread 1.19.5; times measured on
// 2026-12-19 on a good connection, 19 fundings: 19 to 49 s in all, 30 s median):
// 1. Bread asks the faucet for a note, from its full page: metadata, a proof
//    of work it solves in a worker, then the token request (4 to 27 s after
//    the click). The prompt shows "Failed." with the reason within seconds
//    when the faucet refuses (a 4xx, a 503) or can't be reached, when the
//    challenge isn't solved, or when the whole request takes over 60 s.
//    A token request that Bread gives up on (15 s without an answer) or that
//    gets another 5xx leaves the outcome unknown: the faucet may have minted,
//    and Bread keeps waiting for the note.
// 2. The note reaches the wallet (11 to 21 s after the faucet's answer): the
//    prompt stops showing "Funding". Bread stops waiting 3 min after the
//    token request, with "An earlier request may still arrive."
// 3. Bread consumes it by itself (4 to 12 s), and the balance shows.
// Nothing is asked again: once the token request is out, Bread warns that
// asking again "could fund your wallet twice", and a second note landing later
// would skew a balance check. A failure before it could be asked again, but a
// faucet that fails to give its metadata is down for longer than a test, and a
// proof of work that ran out of time (bad luck, on a busy machine) is left to
// the test's retry.
const FAUCET_TOKENS = /\/get_tokens\?/;
const FUNDING = "Your funds will be available shortly";
const UNRESOLVED = "An earlier request may still arrive.";
// How long a note can still come after a token request that got no answer
// (or a 5xx): the 15 s Bread gave the faucet again, plus three times the
// slowest arrival measured.
const NOTE_GRACE_AFTER_NO_ANSWER = 90_000;
// Bread ends the wait of a request that never went out after 65 s.
const REQUEST_SENT_WITHIN = 65_000;
// How long the "Funding" prompt must stay away to count as gone: Bread hides
// all its prompts while it reloads the balances.
const FUNDING_GONE_FOR = 2_000;

const isConfirmPopup = (page: Page) => page.url().includes("/confirm.html");

export type Bread = {
  // Bread's full page, kept open for the whole test: Bread syncs (and
  // auto-consumes received notes) from its UI, not from its service worker.
  walletPage: Page;
  // Connects Bread to the Playground from the header's "Select Wallet"
  // button, approving the connection request if the site isn't already
  // authorized.
  connect: (page: Page) => Promise<void>;
  // Funds the wallet with USDCX from Bread's "Fund your wallet" prompt, for
  // tutorials that expect a wallet funded in earlier tutorials. It takes about
  // 30 s, on Bread's own page: start it, open the app and do the steps that
  // need no wallet, then await it before `connect`. Only that await reports a
  // failure. A funding still running when the test ends is stopped.
  fund: () => Promise<void>;
  // Disconnects Bread from the Playground (its wallet stays imported).
  disconnect: (page: Page) => Promise<void>;
  // Runs `action`, waits for the Bread popup it opens and clicks `button`.
  // Returns the popup text, e.g. to check what's being signed.
  approve: (
    action: () => Promise<unknown>,
    options?: { button?: string; timeout?: number },
  ) => Promise<string>;
  // Runs `action` and approves every Bread popup that opens until `until`
  // resolves, e.g. the "Opaque signature request" prompts of a guardian
  // wallet, which come in varying numbers. Returns how many were approved.
  approveAll: (
    action: () => Promise<unknown>,
    until: () => Promise<unknown>,
  ) => Promise<number>;
};

type BreadProfile = { userDataDir: string; password: string };

const DEFAULT_EXTENSION_DIR = path.resolve(
  import.meta.dirname,
  "../../../.bread-wallet/extension",
);

const breadConfig = () => {
  const {
    BREAD_EXTENSION_DIR: extensionDir = DEFAULT_EXTENSION_DIR,
    BREAD_PROFILE_DIR: profileDir,
    BREAD_PASSWORD: password,
    BREAD_PROFILE_IN_PLACE: inPlace,
  } = process.env;
  if (!existsSync(path.join(extensionDir, "manifest.json"))) {
    return null;
  }
  return profileDir && password
    ? {
        extensionDir,
        profile: { dir: profileDir, password, inPlace: inPlace === "1" },
      }
    : { extensionDir, profile: null };
};

// Chromium's lock files would make a profile's copy look in use.
const notALock = (source: string) =>
  !path.basename(source).startsWith("Singleton");

const launch = (
  chromium: BrowserType,
  userDataDir: string,
  extensionDir: string,
  options: { baseURL?: string; viewport?: { width: number; height: number } },
) =>
  chromium.launchPersistentContext(userDataDir, {
    ...options,
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
      // Bread centres its popups on the last focused window, and fails with
      // "Invalid value for bounds" when one would be mostly off screen:
      // headless Chromium's default screen is smaller than the viewport.
      "--screen-info={0,0 2560x1600}",
      `--window-size=${options.viewport?.width ?? 1280},${options.viewport?.height ?? 720}`,
    ],
  });

const openWalletPage = async (context: BrowserContext) => {
  const worker =
    context
      .serviceWorkers()
      .find((worker) => worker.url().startsWith("chrome-extension://")) ??
    (await context.waitForEvent("serviceworker"));
  const url = `chrome-extension://${new URL(worker.url()).host}/fullpage.html`;
  // On a new profile, Bread opens its welcome page by itself.
  const page =
    context.pages().find((page) => page.url().startsWith(url)) ??
    (await context.newPage());
  if (!page.url().startsWith(url)) {
    await page.goto(url);
  }
  return page;
};

const walletButton = (walletPage: Page) => (name: string | RegExp) =>
  walletPage.getByRole("button", { name, exact: typeof name === "string" });

// Sets a new install to Testnet, before it has a wallet.
const presetTestnet = async (context: BrowserContext) => {
  const walletPage = await openWalletPage(context);
  const button = walletButton(walletPage);
  // Since 1.17.7, a new install onboards on Mainnet, which is invite-only,
  // unless a network was saved in Developer Settings before setup
  // (0xMiden/wallet#1813). The Testnet build presets Testnet: save it.
  await expect(button("I have a code")).toBeVisible({
    timeout: POPUP_TIMEOUT,
  });
  // "Pin Bread" hint, shown over the welcome page.
  if (await button("Got it").isVisible()) {
    await button("Got it").click();
  }
  await walletPage.goto(
    new URL("fullpage.html#/developer-settings", walletPage.url()).href,
  );
  await walletPage.getByTestId("dev-endpoint-preset-testnet").click();
  await walletPage.getByTestId("dev-endpoints-save").click();
  await expect(button("Get started")).toBeVisible({ timeout: POPUP_TIMEOUT });
  // Saving reloads the service worker's client, within 4 s: let it, before the
  // browser is closed and its profile copied.
  await walletPage.waitForTimeout(5_000);
};

// Creates a wallet with a Guardian-backed private account (the default), on an
// install set to Testnet, and returns its password.
const onboard = async (context: BrowserContext) => {
  const walletPage = await openWalletPage(context);
  const button = walletButton(walletPage);
  const password = `e2e-${randomBytes(12).toString("hex")}-1`;
  await button("Get started").click({ timeout: POPUP_TIMEOUT });
  // Testnet warning.
  await button("I understand").click();
  await walletPage
    .getByRole("textbox", { name: "Password", exact: true })
    .fill(password);
  await walletPage
    .getByRole("textbox", { name: "Verify password" })
    .fill(password);
  await button("Continue").click();
  // "Meet your Guardian", then "Choose your Guardian": take the suggested
  // provider. It varies, and providers that are offline can't be picked.
  await button("Continue").click();
  await button(/^Continue with /).click();
  // Usage data: not always asked, Bread can go straight to creating the
  // wallet.
  await expect(button("Not now").or(button("Open wallet"))).toBeVisible({
    timeout: POPUP_TIMEOUT,
  });
  if (await button("Not now").isVisible()) {
    await button("Not now").click();
  }
  // "Open wallet" closes the onboarding tab once the account is created.
  const closed = walletPage.waitForEvent("close");
  await button("Open wallet").click({ timeout: POPUP_TIMEOUT });
  await closed;
  return password;
};

// The full page is also where the wallet gets unlocked: a popup that has to
// unlock first closes without handling its request.
const unlock = async (context: BrowserContext, password: string) => {
  const walletPage = await openWalletPage(context);
  await unlockWallet(walletPage, password);
  return walletPage;
};

// Runs `body`, then `cleanup` whatever happened. When `body` failed, its
// error is the one thrown: a cleanup that fails too is only logged.
const withCleanup = async <T>(
  body: () => Promise<T>,
  cleanup: () => Promise<unknown>,
): Promise<T> => {
  let result: T;
  try {
    result = await body();
  } catch (error) {
    await cleanup().catch((cleanupError: unknown) =>
      console.warn("[bread] cleanup failed too:", cleanupError),
    );
    throw error;
  }
  await cleanup();
  return result;
};

// Deletes a test's profile copy. After a failed test, a failed removal is only
// logged: the test's own error is the one to read.
const removeProfile = async (userDataDir: string, testInfo: TestInfo) => {
  try {
    await rm(userDataDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
  } catch (error) {
    if (testInfo.status === testInfo.expectedStatus) {
      throw error;
    }
    console.warn(`[bread] ${userDataDir} wasn't deleted:`, error);
  }
};

// Runs `body` on a new profile folder, then deletes it.
const withProfileDir = async (
  testInfo: TestInfo,
  body: (userDataDir: string) => Promise<unknown>,
) => {
  const userDataDir = await mkdtemp(path.join(tmpdir(), "bread-profile-"));
  await withCleanup(
    () => body(userDataDir),
    // Chromium can release the profile's files a moment after it exits.
    () => removeProfile(userDataDir, testInfo),
  );
};

// How long a test waits for another one's Testnet profile, which takes 7 s to
// make, 20 or so on a busy machine.
const TESTNET_PROFILE_TIMEOUT = 40_000;

// Copies into `userDataDir` a profile where Bread is installed and set to
// Testnet, without a wallet. Making it is the same for every wallet: the first
// test of a run does it and saves it in the run's output folder, and those that
// start meanwhile wait for it. One that waits too long makes its own: the first
// can have failed, or been stopped. (Playwright's UI mode keeps the folder:
// restart it after a Bread update.)
const copyTestnetProfile = async (
  chromium: BrowserType,
  userDataDir: string,
  extensionDir: string,
  testInfo: TestInfo,
) => {
  const saved = path.join(testInfo.project.outputDir, "bread-testnet");
  await mkdir(testInfo.project.outputDir, { recursive: true });
  // Only the first test can create it. Nobody deletes it: it says that a test
  // started, not that one is at work.
  const isFirst = await mkdir(`${saved}.started`).then(
    () => true,
    () => false,
  );
  if (!isFirst) {
    const deadline = Date.now() + TESTNET_PROFILE_TIMEOUT;
    while (!(await isSaved(saved)) && Date.now() < deadline) {
      await setTimeout(250);
    }
  }
  if (!(await isSaved(saved))) {
    const own = await mkdtemp(`${saved}.`);
    const context = await launch(chromium, own, extensionDir, {});
    await withCleanup(
      () => presetTestnet(context),
      () => context.close(),
    );
    // Renamed into place: another test never copies half a profile. It fails if
    // another test saved its own meanwhile, which then serves this one too.
    await rename(own, saved).catch(async (error: unknown) => {
      if (!(await isSaved(saved))) {
        throw error;
      }
      await rm(own, { recursive: true, force: true });
    });
  }
  await cp(saved, userDataDir, { recursive: true, filter: notALock });
};

// Creates a wallet in `userDataDir` and returns its password. Dapp requests made
// in the browser session that onboarded the wallet are never answered: it's
// onboarded in a browser of its own, and used in the next one.
const onboardProfile = async (
  chromium: BrowserType,
  userDataDir: string,
  extensionDir: string,
  testInfo: TestInfo,
) => {
  await copyTestnetProfile(chromium, userDataDir, extensionDir, testInfo);
  const context = await launch(chromium, userDataDir, extensionDir, {});
  // Closed even when onboarding fails: the running browser would keep writing
  // to the profile, and its removal fail.
  return withCleanup(
    () => onboard(context),
    () => context.close(),
  );
};

// Skips the test, before any browser is launched, when Bread isn't installed.
const requireBread = (testInfo: TestInfo) => {
  const config = breadConfig();
  testInfo.skip(
    !config,
    "Run `pnpm bread-wallet` to run Bread Wallet tests (see e2e/bread.ts)",
  );
  return config!;
};

const breadTest = base.extend<{
  breadProfile: BreadProfile;
  bread: Bread;
  // The full page of a second, new wallet, in a browser of its own: someone
  // for `bread`'s wallet to send to. Only for the tests that ask for it.
  otherWalletPage: Page;
}>({
  // The profile the test's browser runs on: a fresh copy, deleted afterwards,
  // or the configured profile itself with BREAD_PROFILE_IN_PLACE=1.
  breadProfile: async ({ playwright }, use, testInfo) => {
    const { extensionDir, profile } = requireBread(testInfo);
    if (profile?.inPlace) {
      await dropCachedWorker(profile.dir);
      await use({ userDataDir: profile.dir, password: profile.password });
      return;
    }
    await withProfileDir(testInfo, async (userDataDir) => {
      if (profile) {
        await cp(profile.dir, userDataDir, {
          recursive: true,
          filter: notALock,
        });
        await dropCachedWorker(userDataDir);
        await use({ userDataDir, password: profile.password });
      } else {
        const password = await onboardProfile(
          playwright.chromium,
          userDataDir,
          extensionDir,
          testInfo,
        );
        await use({ userDataDir, password });
      }
    });
  },
  otherWalletPage: async ({ playwright }, use, testInfo) => {
    const { extensionDir } = requireBread(testInfo);
    await withProfileDir(testInfo, async (userDataDir) => {
      const password = await onboardProfile(
        playwright.chromium,
        userDataDir,
        extensionDir,
        testInfo,
      );
      const context = await launch(
        playwright.chromium,
        userDataDir,
        extensionDir,
        {},
      );
      await withCleanup(
        async () => use(await unlock(context, password)),
        () => context.close(),
      );
    });
  },
  context: async ({ playwright, baseURL, viewport, breadProfile }, use) => {
    const context = await launch(
      playwright.chromium,
      breadProfile.userDataDir,
      breadConfig()!.extensionDir,
      { baseURL, viewport: viewport ?? undefined },
    );
    await use(context);
    await context.close();
  },
  page: async ({ context }, use) => {
    // Reuse the blank tab the persistent context opens with.
    const blank = context.pages().find((page) => page.url() === "about:blank");
    await use(blank ?? (await context.newPage()));
  },
  bread: async ({ context, page, breadProfile }, use) => {
    const walletPage = await unlock(context, breadProfile.password);

    // Clicks the popup's approve button and returns the popup text.
    const confirmPopup = async (
      popup: Page,
      button: string | RegExp,
      timeout: number,
    ) => {
      const approveButton = popup.getByRole("button", {
        name: button,
        exact: typeof button === "string",
      });
      await expect(approveButton).toBeEnabled({ timeout });
      // innerText, not textContent: rendered text keeps line breaks between fields.
      const text = await popup.locator("body").innerText();
      await approveButton.click();
      // Bread closes its popup once the request is handled, but headless
      // windows can stay open, blank: wait for either, then close it.
      await Promise.race([
        popup.waitForEvent("close", { timeout }),
        expect(approveButton).toBeHidden({ timeout }),
      ]).catch((error) => {
        if (!popup.isClosed()) {
          throw error;
        }
      });
      if (!popup.isClosed()) {
        await popup.close();
      }
      return text;
    };

    const approve: Bread["approve"] = async (
      action,
      { button = "Confirm", timeout = POPUP_TIMEOUT } = {},
    ) => {
      let popup: Page | undefined;
      const onPage = (opened: Page) => {
        if (isConfirmPopup(opened)) {
          popup ??= opened;
        }
      };
      context.on("page", onPage);
      try {
        // A wallet's request isn't repeated here: Bread submits the
        // transaction itself, after its approval.
        await act(
          page,
          "Bread's popup to open",
          action,
          async () => popup !== undefined,
          { timeout, retries: 0 },
        );
      } finally {
        context.off("page", onPage);
      }
      return confirmPopup(popup!, button, timeout);
    };

    const approveAll: Bread["approveAll"] = async (action, until) => {
      let approved = 0;
      let done = false;
      const popups: Page[] = [];
      // A popup can show several queued requests in turn: keep approving
      // until it closes or `until` resolves.
      const drive = async (popup: Page) => {
        const approveButton = popup.getByRole("button", {
          name: /^(Confirm|Sign|Approve)$/,
        });
        while (!done && !popup.isClosed()) {
          try {
            await approveButton.click({ timeout: 1_000, trial: true });
            await approveButton.click({ timeout: 1_000 });
            approved++;
            await approveButton.waitFor({ state: "hidden", timeout: 5_000 });
          } catch {
            // Not ready yet, already approved, or closed.
          }
        }
      };
      const onPage = (popup: Page) => {
        if (isConfirmPopup(popup)) {
          popups.push(popup);
          void drive(popup);
        }
      };
      context.on("page", onPage);
      try {
        await action();
        await until();
      } finally {
        done = true;
        context.off("page", onPage);
        // Headless popups can stay open, blank, once handled.
        for (const popup of popups) {
          if (!popup.isClosed()) {
            await popup.close();
          }
        }
      }
      return approved;
    };

    const connect: Bread["connect"] = async (page) => {
      const connected = page.getByRole("button", { name: /Bread Wallet icon/ });
      if (await connected.isVisible()) {
        return;
      }
      // Without the injected provider, the Playground offers to install Bread.
      await page.waitForFunction(() => "midenWallet" in window, null, {
        timeout: POPUP_TIMEOUT,
      });
      // The Playground reconnects a remembered wallet on load: its prompt can
      // be open already, or open at any time.
      let popup = context.pages().find(isConfirmPopup);
      const onPage = (opened: Page) => {
        if (isConfirmPopup(opened)) {
          popup ??= opened;
        }
      };
      context.on("page", onPage);
      try {
        const selectWallet = page.getByRole("button", {
          name: "Select Wallet",
        });
        // "Select Wallet" goes away for good when the Playground reconnects
        // by itself, which can happen between any two of these: short waits,
        // and a look at the connection before each attempt.
        const timeout = 1_000;
        await expect(async () => {
          if (popup || (await connected.isVisible())) {
            return;
          }
          // A menu when several wallets are offered (e.g. Bread and Para).
          const hasMenu =
            (await selectWallet.getAttribute("aria-haspopup", { timeout })) ===
            "menu";
          await selectWallet.click({ timeout });
          if (hasMenu) {
            await page
              .getByRole("menuitem", { name: "Bread Wallet" })
              .click({ timeout });
          }
        }).toPass({ timeout: POPUP_TIMEOUT, intervals: [250] });
        // An already authorized site is connected without a popup.
        await expect
          .poll(
            async () => popup !== undefined || (await connected.isVisible()),
            {
              message: "Bread neither connected nor asked to",
              timeout: POPUP_TIMEOUT,
            },
          )
          .toBe(true);
      } finally {
        context.off("page", onPage);
      }
      if (popup) {
        // "I understand the risk" is often unchecked, and Connect then fails.
        // It's a visually hidden input under a custom box: click it directly.
        const risk = popup.getByRole("checkbox");
        await risk.waitFor({ timeout: POPUP_TIMEOUT });
        if (!(await risk.isChecked())) {
          await risk.dispatchEvent("click");
        }
        await expect(risk).toBeChecked();
        await popup
          .getByRole("button", { name: "Connect", exact: true })
          .click();
        // Bread can leave its popup open once connected, on its home page: wait
        // for either, then close it, as in `confirmPopup`.
        await Promise.race([
          popup.waitForEvent("close", { timeout: POPUP_TIMEOUT }),
          connected.waitFor({ timeout: POPUP_TIMEOUT }),
        ]);
        if (!popup.isClosed()) {
          await popup.close();
        }
      }
      await expect(connected).toBeVisible({ timeout: POPUP_TIMEOUT });
    };

    const runFunding = async () => {
      const started = Date.now();
      const fail = (why: string): never => {
        const elapsed = Math.round((Date.now() - started) / 1_000);
        throw new Error(
          `Bread Wallet's funding failed after ${elapsed} s: ${why}`,
        );
      };
      // The faucet's answer to Bread's token request, from the full page.
      let tokens: { at: number; answer: string; minted: boolean } | undefined;
      const answered = (answer: string, minted: boolean) => {
        tokens = { at: Date.now(), answer, minted };
      };
      const answer = () => tokens?.answer ?? "none";
      const onResponse = (response: Response) => {
        if (FAUCET_TOKENS.test(response.url())) {
          answered(`HTTP ${response.status()}`, response.ok());
        }
      };
      const onRequestFailed = (request: Request) => {
        // A body that fails after its headers doesn't undo the mint.
        if (FAUCET_TOKENS.test(request.url()) && !tokens?.minted) {
          answered(`no answer (${request.failure()?.errorText})`, false);
        }
      };
      // Bread's page alone: the app asks the same faucet for each account it
      // deploys on testnet, maybe at the same time.
      walletPage.on("response", onResponse);
      walletPage.on("requestfailed", onRequestFailed);
      const funding = walletPage.getByText(FUNDING).first();
      const failure = walletPage
        .getByRole("status")
        .filter({ hasText: /^Failed\. / })
        .first();
      let fundingGoneAt: number | undefined;
      let arrivedAt: number | undefined;
      try {
        // A wallet without USDCX shows this prompt on its home page.
        await walletPage
          .getByRole("button", { name: /^Fund your wallet/ })
          .click();
        for (;;) {
          // A positive balance, not just "0.00" gone: while Bread loads (or
          // fails to load) the balance, the row shows no amount.
          if (((await breadUsdcxBalance(walletPage)) ?? 0) > 0) {
            return;
          }
          if (await failure.isVisible()) {
            const text = await failure.textContent().catch(() => null);
            fail(
              `Bread's request to the faucet failed: ${text?.replace(/^Failed\. /, "")}`,
            );
          }
          if (await walletPage.getByText(UNRESOLVED).first().isVisible()) {
            fail(
              `the faucet's note never reached the wallet (faucet's answer: ${answer()}), and Bread stopped waiting for it`,
            );
          }
          const now = Date.now();
          if (
            tokens &&
            !tokens.minted &&
            now - tokens.at > NOTE_GRACE_AFTER_NO_ANSWER
          ) {
            fail(
              `the faucet's token request got ${tokens.answer}, and no note came in the ${NOTE_GRACE_AFTER_NO_ANSWER / 1_000} s after it`,
            );
          }
          fundingGoneAt = (await funding.isVisible())
            ? undefined
            : (fundingGoneAt ?? now);
          const fundingGone =
            fundingGoneAt !== undefined &&
            now - fundingGoneAt >= FUNDING_GONE_FOR;
          if (arrivedAt === undefined && fundingGone && tokens?.minted) {
            arrivedAt = now;
          }
          if (fundingGone && !tokens && now - started > REQUEST_SENT_WITHIN) {
            fail("Bread stopped waiting before its token request went out");
          }
          if (
            arrivedAt !== undefined &&
            now - arrivedAt > TRANSACTION_TIMEOUT
          ) {
            fail(
              `the faucet's note reached the wallet, but Bread didn't add it to its balance in the ${TRANSACTION_TIMEOUT / 60_000} min after it`,
            );
          }
          if (now - started > 2 * TRANSACTION_TIMEOUT) {
            fail(
              `its USDCX balance stays empty (faucet's answer: ${answer()})`,
            );
          }
          await walletPage.waitForTimeout(250);
        }
      } finally {
        walletPage.off("response", onResponse);
        walletPage.off("requestfailed", onRequestFailed);
      }
    };

    // The funding in progress, until it ends.
    let running: Promise<void> | undefined;
    const fund: Bread["fund"] = () => {
      const funding = runFunding();
      // It can fail before the test awaits it, which would otherwise be an
      // unhandled rejection: the test's await still throws.
      running = funding
        .catch(() => {})
        .finally(() => {
          running = undefined;
        });
      return funding;
    };

    const disconnect: Bread["disconnect"] = async (page) => {
      await page.getByRole("button", { name: /Bread Wallet icon/ }).click();
      await page.getByRole("menuitem", { name: "Disconnect" }).click();
      await expect(
        page.getByRole("button", { name: "Select Wallet" }),
      ).toBeVisible();
    };

    await use({ walletPage, connect, fund, disconnect, approve, approveAll });

    // The test ended before its funding, on a failure of its own: closing
    // Bread's page ends whatever the funding is waiting for.
    if (running) {
      await walletPage.close();
      await running;
    }
  },
});

export const test = fullRunOnly(breadTest);

export { expect };
