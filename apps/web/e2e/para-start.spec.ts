import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { PARA_HOSTS } from "./base-test";
import { MOCK_CHAIN_BADGE } from "./mock-chain";
import { test } from "./mock-chain-start";
import { networkBadge, openSynced } from "./projects-menu";
import { logBrowserErrors } from "./tutorial";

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
