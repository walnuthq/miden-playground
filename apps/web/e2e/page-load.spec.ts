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
  let held = 0;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const type = request.resourceType();
    // The page's, not those of its frames (Para's portal).
    if (type === "document" && request.frame() === page.mainFrame()) {
      documents++;
    }
    // The first load's scripts never get an answer: the document arrives, but
    // its `load` event never fires.
    if (documents === 1 && type === "script") {
      held++;
      return;
    }
    await route.fallback();
  });
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE);
  expect(held).toBeGreaterThan(0);
  expect(documents).toBe(2);
  // In the reports too, not only in the log.
  expect(test.info().annotations).toEqual([
    {
      type: "reload",
      description: expect.stringMatching(
        /^The page didn't load: \/accounts \(/,
      ),
    },
  ]);
});
