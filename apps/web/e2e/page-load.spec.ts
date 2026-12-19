import { expect } from "@playwright/test";
import { MOCK_CHAIN_BADGE } from "./mock-chain";
import { test } from "./mock-chain-start";
import { networkBadge, openSynced } from "./projects-menu";

// A page load that never ends (a CDN that never answers) is given up after the
// config's navigationTimeout, and `openWhenReady` loads the page once more, as
// for a client that doesn't start. Shortened here, as the wait itself isn't
// what's checked: the config's is a minute.
test.use({ navigationTimeout: 5_000 });

test("a page load that hangs is tried once more", async ({ page }) => {
  let documents = 0;
  await page.route("**/accounts", async (route) => {
    if (route.request().resourceType() !== "document") {
      return route.continue();
    }
    documents++;
    // The first never gets an answer.
    if (documents > 1) {
      await route.continue();
    }
  });
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE);
  expect(documents).toBe(2);
});
