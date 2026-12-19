import { expect } from "@playwright/test";
import { test } from "./bread";
import { openSynced } from "./projects-menu";

// The app reconnects a wallet it remembers by itself after a page load, and
// "Select Wallet" goes away meanwhile: `bread.connect` (./bread.ts) waits for
// either.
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
