import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { PARA_HOSTS } from "./base-test";
import { MOCK_CHAIN_BADGE } from "./mock-chain";
import { test } from "./mock-chain-start";
import { networkBadge, openSynced } from "./projects-menu";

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

test("a test that doesn't use Para can't reach it", async ({
  page,
  browser,
}) => {
  await openSynced(page, "/", MOCK_CHAIN_BADGE);
  expect(await answering(page)).toEqual([]);

  // Nor can a second browser the test opens itself.
  const context = await browser.newContext();
  const other = await context.newPage();
  await openSynced(other, "/", MOCK_CHAIN_BADGE);
  expect(await answering(other)).toEqual([]);
  await context.close();
});

test.describe("with Para", () => {
  test.use({ usesPara: true });

  // The one start outside tutorial 4 with Para reachable.
  test("the app starts with Para reachable, and again on a reload", async ({
    page,
  }) => {
    const portal = () =>
      page.waitForResponse(
        (response) => PARA_HOSTS.test(response.url()) && response.ok(),
      );
    const answered = portal();
    await openSynced(page, "/", MOCK_CHAIN_BADGE);
    await answered;
    const answeredAgain = portal();
    await page.reload();
    await answeredAgain;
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
    const names = source.match(
      /import \{([^}]*)\} from "@playwright\/test"/,
    )?.[1];
    if (names?.split(",").some((name) => /^test\b/.test(name.trim()))) {
      onPlaywrightTest.push(spec);
    }
  }
  expect(onPlaywrightTest).toEqual([]);
});
