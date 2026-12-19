import { expect } from "@playwright/test";
import { test } from "./bread";
import { openSynced } from "./projects-menu";

// After a page load, the app reconnects a wallet it remembers by itself, and
// "Select Wallet" goes away: `bread.connect` (./bread.ts) must not wait for it.
test("connecting right after a page load, while the app reconnects by itself", async ({
  page,
  bread,
}) => {
  const connected = page.getByRole("button", { name: /Bread Wallet icon/ });
  await openSynced(page, "/");
  await bread.connect(page);
  await expect(connected).toBeVisible();

  await page.reload();
  await bread.connect(page);
  await expect(connected).toBeVisible();
});
