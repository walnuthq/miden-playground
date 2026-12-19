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

  // The wallet adapter's font comes with the app, in each weight it uses. Para's
  // stylesheet has an Inter too, with no weight, which would stand in for them.
  const inter = await page.evaluate(async () => {
    const faces = await Promise.all(
      [400, 500, 600].map((weight) =>
        document.fonts.load(`${weight} 16px "Inter"`),
      ),
    );
    return faces.flat().map(({ weight, status }) => `${weight} ${status}`);
  });
  expect(inter).toEqual(
    expect.arrayContaining(["400 loaded", "500 loaded", "600 loaded"]),
  );
});
