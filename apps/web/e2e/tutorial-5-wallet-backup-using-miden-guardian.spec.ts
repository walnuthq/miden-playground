import { expect } from "@playwright/test";
import { test } from "./base-test";
import { settled, submitDialog } from "./settled";
import {
  logBrowserErrors,
  nextStep,
  SIGNER_KEY_PATTERN,
  startTutorial,
  tutorialPanel,
} from "./tutorial";

// Deploys a guardian wallet signed by a key the Playground generates, copies
// that key, funds the wallet through a consume proposal co-signed by Miden
// Guardian, then restores it from Miden Guardian with the key once the
// tutorial has deleted it. No wallet extension: the Playground signs.

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("tutorial 5: wallet backup using Miden Guardian", async ({ page }) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startTutorial(page, "Wallet backup using Miden Guardian");
  let signerKey = "";

  await test.step("1. deploy a guardian wallet", async () => {
    await panel.openLink("accounts page", /\/accounts$/);
    await page.getByRole("button", { name: "Create new account" }).click();
    await page
      .getByRole("menuitem", { name: "Deploy guardian wallet" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Deploy Guardian Wallet" });
    await dialog.getByLabel("Name").fill("Guardian Wallet");
    await submitDialog(dialog, "Deploy", { repeatable: true });
    await page
      .getByRole("row")
      .filter({ hasText: "Guardian Wallet" })
      .getByRole("link")
      .first()
      .click();
    await expect(page).toHaveURL(/\/accounts\/mtst1[0-9a-z]+$/);
    await nextStep(page);
  });

  await test.step("2. save the signer key", async () => {
    await panel.openLink("Guardian", /\?tab=guardian$/);
    await page.getByRole("button", { name: "Copy signer key" }).click();
    await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible();
    signerKey = await page.evaluate(() => navigator.clipboard.readText());
    expect(signerKey).toMatch(SIGNER_KEY_PATTERN);
    await nextStep(page);
  });

  await test.step("3. mint 10 USDCx to the guardian wallet", async () => {
    await panel.root.getByRole("button", { name: "Mint" }).click();
    await nextStep(page);
  });

  await test.step("4. propose to consume the note", async () => {
    await page.getByRole("tab", { name: "Information" }).click();
    await page
      .getByRole("row")
      .filter({ hasText: "USDC" })
      .getByRole("button", { name: "Open menu" })
      .click();
    await page.getByRole("menuitem", { name: /^Consume note with / }).click();
    await nextStep(page);
  });

  await test.step("5. sign and execute the proposal", async () => {
    await panel.openLink("Guardian", /\?tab=guardian$/);
    const proposal = page.getByRole("row").filter({ hasText: "Consume" });
    const status = proposal.getByRole("cell").nth(3);
    const openMenu = () =>
      proposal.getByRole("button", { name: "Open menu" }).click();
    await expect(status).toHaveText(/pending/i);
    await openMenu();
    await page.getByRole("menuitem", { name: "Sign proposal" }).click();
    await settled(page, "the proposal to be signed", async () =>
      /ready/i.test(await status.innerText({ timeout: 1_000 })),
    );
    await openMenu();
    await page.getByRole("menuitem", { name: "Execute proposal" }).click();
    await settled(page, "the proposal to be executed", async () =>
      panel.nextStepButton.isEnabled({ timeout: 1_000 }),
    );
    // The guardian wallet is still signed by the key the Playground holds.
    await expect(
      page.getByRole("button", { name: "Copy signer key" }),
    ).toBeEnabled();
    await expect(
      panel.root.getByText("This tutorial has changed."),
    ).toHaveCount(0);
    // Moving on deletes the guardian wallet from the Playground.
    await nextStep(page);
  });

  await test.step("6. restore the guardian wallet", async () => {
    await panel.openLink("accounts page", /\/accounts$/);
    await expect(
      page.getByRole("row").filter({ hasText: "Guardian Wallet" }),
    ).toHaveCount(0);
    // The step offers the key back, read from the keystore.
    // Step 2 left the key in the clipboard: clear it first.
    await page.evaluate(() => navigator.clipboard.writeText(""));
    const copyKey = panel.root
      .getByRole("listitem")
      .filter({ hasText: "Signer key" })
      .getByRole("button");
    await expect(copyKey).toBeEnabled();
    await copyKey.click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(signerKey);
    await page.getByRole("button", { name: "Create new account" }).click();
    await page
      .getByRole("menuitem", { name: "Restore guardian wallet" })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Restore Guardian Wallet",
    });
    await dialog.getByLabel("Name").fill("Guardian Wallet");
    await dialog.getByLabel("Signer key").fill(signerKey);
    await submitDialog(dialog, "Restore");
    await nextStep(page);
  });

  await test.step("7. done", async () => {
    await expect(panel.nextTutorialButton).toBeVisible();
  });
});
