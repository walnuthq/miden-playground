import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { PARA_HOSTS, test as testnetTest } from "./base-test";
import { MOCK_CHAIN_BADGE } from "./mock-chain";
import { test } from "./mock-chain-start";
import { networkBadge, openSynced, TESTNET_BADGE } from "./projects-menu";
import { CLIENT_READY_TIMEOUT } from "./settled";
import { logBrowserErrors, startTutorial } from "./tutorial";

// What Para's SDK calls on each page load, in both its environments.
const PARA_URLS = [
  "https://api.beta.getpara.com/touch",
  "https://app.beta.getpara.com/v2/warm",
  "https://api.getpara.com/touch",
  "https://app.getpara.com/v2/warm",
];

// Which of them answer. `no-cors`: any answer counts, even one the page may
// not read.
const answering = (page: Page) =>
  page.evaluate(async (urls) => {
    const answered = await Promise.all(
      urls.map((url) =>
        fetch(url, { mode: "no-cors" }).then(
          () => true,
          () => false,
        ),
      ),
    );
    return urls.filter((_, index) => answered[index]);
  }, PARA_URLS);

// What Para's SDK logs for a call that failed without a reason.
const PARA_ERROR = "ParaApiError: Unknown error";

// Starts the app until Para's SDK has logged that error, and returns what
// `logBrowserErrors` printed of it.
const printedParaErrors = async (page: Page) => {
  const printed: string[] = [];
  const { log } = console;
  console.log = (...args: unknown[]) => {
    printed.push(args.join(" "));
    log(...args);
  };
  try {
    logBrowserErrors(page);
    const failed = page.waitForEvent("console", (message) =>
      message.text().startsWith(PARA_ERROR),
    );
    await openSynced(page, "/", MOCK_CHAIN_BADGE);
    await failed;
  } finally {
    console.log = log;
  }
  return printed.filter((line) => line.includes(PARA_ERROR));
};

test("a test that doesn't use Para can't reach it", async ({
  page,
  browser,
}) => {
  await openSynced(page, "/", MOCK_CHAIN_BADGE);
  expect(await answering(page)).toEqual([]);

  // Nor can a second browser context the test opens itself.
  const context = await browser.newContext();
  const other = await context.newPage();
  await openSynced(other, "/", MOCK_CHAIN_BADGE);
  expect(await answering(other)).toEqual([]);
  await context.close();
});

test("Para's errors aren't logged for a test that can't reach it", async ({
  page,
}) => {
  expect(await printedParaErrors(page)).toEqual([]);
});

test.describe("with Para", () => {
  test.use({ usesPara: true });

  // Stubbed, unlike elsewhere: the SDK logs the same error for an answer that
  // gives no reason, and here it has to be one Para isn't refused for.
  test("Para's errors are logged", async ({ page }) => {
    await page.route(PARA_HOSTS, (route) => route.fulfill({ status: 500 }));
    expect(await printedParaErrors(page)).not.toEqual([]);
  });

  // The one start outside tutorial 4 with Para reachable.
  test("the app starts with Para reachable", async ({ page }) => {
    const answered = page.waitForResponse(
      (response) => PARA_HOSTS.test(response.url()) && response.ok(),
    );
    await openSynced(page, "/", MOCK_CHAIN_BADGE);
    await answered;
    await expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE);
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  });
});

// On Testnet, where tutorial 4 runs.
testnetTest.describe("with Para slow to answer", () => {
  testnetTest.use({ usesPara: true });

  // Para's provider can hold the page back until its client is ready, which
  // made the app's start as long as Para's answers. The page mustn't wait, and
  // a wallet picked before Para is ready opens once it is.
  testnetTest("the app starts before Para has answered", async ({ page }) => {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(PARA_HOSTS, async (route) => {
      await released;
      await route.continue().catch(() => {});
    });
    await page.goto("/");
    await expect(networkBadge(page)).toContainText(TESTNET_BADGE, {
      timeout: CLIENT_READY_TIMEOUT,
    });

    // Tutorial 4 is the one page that offers Para.
    await startTutorial(page, "Private transfers");
    await page.getByRole("button", { name: "Select Wallet" }).click();
    await page.getByRole("menuitem", { name: "Para Wallet" }).click();
    release();
    await expect(
      page.getByRole("dialog", { name: /Authentication Modal/ }),
    ).toBeVisible({ timeout: CLIENT_READY_TIMEOUT });
  });
});

// A spec on Playwright's own `test` would call Para on every page load without
// anyone noticing.
test("every spec takes its `test` from the suite", async () => {
  const files = await readdir(import.meta.dirname, { recursive: true });
  const specs = files.filter((file) => file.endsWith(".spec.ts"));
  expect(specs).toContain("para-start.spec.ts");
  const onPlaywrightTest = [];
  for (const spec of specs) {
    const source = await readFile(path.join(import.meta.dirname, spec), "utf8");
    const imports = source.matchAll(
      /import ([^;]*) from "@playwright\/test";/g,
    );
    // `test`, renamed or not, or the whole module.
    if ([...imports].some(([, names = ""]) => /\btest\b|\*/.test(names))) {
      onPlaywrightTest.push(spec);
    }
  }
  expect(onPlaywrightTest).toEqual([]);
});
