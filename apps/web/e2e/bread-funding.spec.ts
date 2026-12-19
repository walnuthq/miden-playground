import { expect, test } from "./bread";
import { startTutorial } from "./tutorial";

// `bread.fund` (./bread.ts) when the faucet refuses: Bread asks it for tokens
// from its full page, whose requests the test's context can route. The faucet
// refuses this way when it's rate-limited, over its cap or down (a 4xx, or a
// 503).
test("a refused faucet request fails the funding at once, with its cause", async ({
  context,
  bread,
}) => {
  await context.route(/\/get_tokens\?/, (route) =>
    route.fulfill({ status: 400, body: "refused by the e2e test" }),
  );
  const started = Date.now();
  const error = await bread.fund().then(
    () => null,
    (error: unknown) => error,
  );
  expect(String(error)).toContain(
    "Faucet token request failed with status 400: refused by the e2e test",
  );
  // Bread reports it within seconds: the old poll waited 6 minutes.
  expect(Date.now() - started).toBeLessThan(60_000);
});

// The specs start the funding, open the app meanwhile, and await the funding
// before they connect the wallet.
test("a funding that fails while the app starts is reported where it's awaited", async ({
  page,
  bread,
}) => {
  await bread.walletPage.route(/\/get_tokens\?/, (route) =>
    route.fulfill({ status: 400, body: "refused by the e2e test" }),
  );
  const refused = bread.walletPage.waitForResponse(/\/get_tokens\?/);
  const funded = bread.fund();
  await startTutorial(page, "Timelock P2ID note");
  await refused;
  await expect(
    bread.walletPage.getByRole("status").filter({ hasText: /^Failed\. / }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create new script" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // Longer than `fund`'s own poll: it has failed by now.
  await page.waitForTimeout(1_000);
  await expect(funded).rejects.toThrow(
    "Faucet token request failed with status 400: refused by the e2e test",
  );
});
