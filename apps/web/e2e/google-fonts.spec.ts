import { expect } from "@playwright/test";
import { MOCK_CHAIN_BADGE } from "./mock-chain";
import { test } from "./mock-chain-start";
import { openSynced } from "./projects-menu";

// A page waits for its stylesheets: one on a font host that doesn't answer
// hangs the load.
test("the app loads without Google Fonts", async ({ page }) => {
  const requested: string[] = [];
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => {
    requested.push(route.request().url());
    return route.abort();
  });
  await openSynced(page, "/", MOCK_CHAIN_BADGE);
  expect(requested).toEqual([]);

  // The wallet adapter's font, which its stylesheet takes from there.
  const inter = await page.evaluate(async () => {
    const faces = await document.fonts.load('600 16px "Inter"');
    return faces.map((face) => face.status);
  });
  expect(inter).toEqual(["loaded"]);
});
