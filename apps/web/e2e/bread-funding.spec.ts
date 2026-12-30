import type { Page } from "@playwright/test";
import { expect, test } from "./bread";
import { startTutorial } from "./tutorial";

// `bread.fund` (./bread.ts) when the faucet refuses: Bread asks it for tokens
// from its full page, whose requests can be routed. The faucet refuses this way
// when it's rate-limited, over its cap or down (a 4xx, or a 503).
//
// Bread first solves the faucet's proof of work, by trying random nonces: about
// 2 million hashes on average for Testnet's target, with 30 s to find one. A
// busy machine can run out of time, and Bread then reports that rather than the
// refusal. So the challenge is routed too: a hash wins when its first 8 bytes
// are under the target, and all are under 2 ** 64.
const refuseFunding = async (walletPage: Page) => {
  await walletPage.route(/\/pow\?/, (route) =>
    route.fulfill({ json: { challenge: "00".repeat(32), target: 2 ** 64 } }),
  );
  await walletPage.route(/\/get_tokens\?/, (route) =>
    route.fulfill({ status: 400, body: "refused by the e2e test" }),
  );
};

const REFUSED =
  "Faucet token request failed with status 400: refused by the e2e test";

test("a refused faucet request fails the funding at once, with its cause", async ({
  bread,
}) => {
  await refuseFunding(bread.walletPage);
  const started = Date.now();
  await expect(bread.fund()).rejects.toThrow(REFUSED);
  // Bread reports it within seconds: the old poll waited 6 minutes.
  expect(Date.now() - started).toBeLessThan(60_000);
});

// The specs start the funding, open the app meanwhile, and await the funding
// before they connect the wallet.
test("a funding that fails while the app starts is reported where it's awaited", async ({
  page,
  bread,
}) => {
  await refuseFunding(bread.walletPage);
  const funded = bread.fund();
  await startTutorial(page, "Timelock P2ID note");
  await expect(
    bread.walletPage
      .getByRole("status")
      .filter({ hasText: /^Failed\. / })
      .first(),
  ).toBeVisible({ timeout: 60_000 });
  // `fund` polls every 250 ms: give it time to fail before it's awaited.
  await page.waitForTimeout(1_000);
  await page.getByRole("button", { name: "Create new script" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(funded).rejects.toThrow(REFUSED);
});
