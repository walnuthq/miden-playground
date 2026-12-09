import { expect, type Page, test } from "@playwright/test";
import { COMPILED, waitForEditorText } from "../editor";
import {
  expectMockChainBadge,
  MOCK_ACCOUNT_URL,
  MOCK_TIMEOUT,
} from "../mock-chain";
import {
  changeKeyButton,
  createWalletWith,
  nonceRow,
  signatureSchemeRow,
} from "../signing-key";
import {
  logBrowserErrors,
  nextStep,
  selectOption,
  startTutorial,
  TRANSACTION_TIMEOUT,
  tutorialPanel,
} from "../tutorial";
import {
  closePanel,
  expectNoHorizontalOverflow,
  expectWithinDialog,
  expectWithinWidth,
} from "./layout";

// Tutorial 14 on a phone (spec/post-quantum-wallet-tutorial.md, PR D), down
// to 320 px (mobile-small): every page it visits, the panel's steps, the
// Create wallet, Upgrade Account and Change Signing Key dialogs fit the
// screen. Runs on the MockChain with apps/api for the compile, like the
// desktop spec, which covers leaving and resuming it.
const WALLET = "Phone Wallet";
const SCRIPT_NAME = "rotatable-auth";

// A completed step opens the closed panel on its Next button; opens it by
// hand when it hasn't yet. Retried: the step can open the panel between the
// bar's check and its click, which then waits on a bar that's gone.
const openPanel = async (page: Page) => {
  const next = tutorialPanel(page).nextStepButton;
  const bar = page.getByRole("button", { name: "Open tutorial" });
  await expect(async () => {
    if (await bar.isVisible()) {
      await bar.click({ timeout: 2_000 });
    }
    await expect(next).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: TRANSACTION_TIMEOUT });
};

// The panel's step fits: its text wraps, nothing scrolls sideways.
const expectPanelFits = async (page: Page) => {
  await expect
    .poll(() =>
      tutorialPanel(page)
        .root.locator(".overflow-y-auto")
        .first()
        .evaluate((element) => element.scrollWidth - element.clientWidth),
    )
    .toBeLessThanOrEqual(0);
  await expectNoHorizontalOverflow(page);
};

const openWallet = async (page: Page) => {
  await page.goto("/accounts");
  // The row's link is the account's ID.
  await page
    .getByRole("row")
    .filter({ hasText: WALLET })
    .getByRole("link")
    .first()
    .click();
  await expect(page).toHaveURL(MOCK_ACCOUNT_URL);
};

test("mobile: tutorial 14, upgrade a wallet to post-quantum signatures", async ({
  page,
}) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startTutorial(page, "Upgrade a wallet to post-quantum signatures");
  // The tutorial starts from Testnet: the switch to its chain is over once
  // the badge names it.
  await expectMockChainBadge(page);
  await expectPanelFits(page);

  await test.step("1. create an upgradable ECDSA wallet", async () => {
    await closePanel(page, 1);
    await createWalletWith(page, {
      name: WALLET,
      scheme: "ECDSA",
      upgradable: true,
    });
    await expectNoHorizontalOverflow(page);
    await openPanel(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });

  await test.step("2. its page", async () => {
    await closePanel(page, 2);
    await openWallet(page);
    await expect(signatureSchemeRow(page)).toContainText("ECDSA");
    await expectNoHorizontalOverflow(page);
    await page.getByRole("tab", { name: "Components" }).click();
    await expectNoHorizontalOverflow(page);
    await openPanel(page);
    await nextStep(page);
    await expectPanelFits(page);
  });

  await test.step("3. create the Rotatable Single Sig and compile it", async () => {
    await closePanel(page, 3);
    await page.goto("/scripts");
    await page.getByRole("button", { name: "Create new script" }).click();
    const dialog = page
      .getByRole("dialog")
      .filter({ hasText: "Create Script" });
    await dialog.getByLabel("Name").fill(SCRIPT_NAME);
    await selectOption(page, "Type", "Authentication Component");
    await selectOption(page, "Example", "Rotatable Single Sig");
    await expectWithinDialog(
      dialog.getByRole("button", { name: "Create" }),
      dialog,
    );
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
    await waitForEditorText(page, "pub proc set_public_key");
    await page.getByRole("button", { name: "Compile", exact: true }).click();
    await expect(page.getByText(COMPILED).last()).toBeVisible({
      timeout: TRANSACTION_TIMEOUT,
    });
    await expectNoHorizontalOverflow(page);
    // The compile that completes the step opens the panel.
    await nextStep(page);
    await expectPanelFits(page);
  });

  await test.step("4. upgrade the wallet to it", async () => {
    await closePanel(page, 4);
    await openWallet(page);
    await page.getByRole("button", { name: "Upgrade", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
    await selectOption(page, "Auth Component", SCRIPT_NAME);
    await expect(
      dialog.getByText("The new code declares the account's storage slots."),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    // The two commitments wrap inside the dialog.
    for (const label of ["Current:", "New:"]) {
      await expectWithinDialog(
        dialog.locator("p").filter({ hasText: label }),
        dialog,
      );
    }
    await dialog.getByRole("button", { name: "Preview" }).click();
    const upgrade = dialog.getByRole("button", { name: "Upgrade" });
    await expect(upgrade).toBeEnabled({ timeout: MOCK_TIMEOUT });
    await expectWithinDialog(upgrade, dialog);
    await upgrade.click();
    await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*2$/, {
      timeout: MOCK_TIMEOUT,
    });
    await openPanel(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });

  await test.step("5. switch to Falcon", async () => {
    await closePanel(page, 5);
    await expectWithinWidth(changeKeyButton(page));
    await changeKeyButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Change Signing Key" });
    await dialog.getByRole("button", { name: "Preview" }).click();
    const submit = dialog.getByRole("button", { name: "Change key" });
    await expect(submit).toBeEnabled({ timeout: MOCK_TIMEOUT });
    // The new key's commitment and the storage changes wrap inside it.
    await expectWithinDialog(
      dialog.locator("p").filter({ hasText: "Commitment:" }),
      dialog,
    );
    await expectWithinDialog(dialog.getByText("Storage changes:"), dialog);
    await expectWithinDialog(submit, dialog);
    await submit.click();
    await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
    await expect(signatureSchemeRow(page)).toContainText("Falcon", {
      timeout: MOCK_TIMEOUT,
    });
    await expectNoHorizontalOverflow(page);
    await openPanel(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });

  await test.step("6. the result", async () => {
    await closePanel(page, 6);
    await openWallet(page);
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*3$/);
    const bar = page.getByRole("button", { name: "Open tutorial" });
    if (await bar.isVisible()) {
      await bar.click();
    }
    await expect(
      panel.root.getByRole("button", { name: "Back to tutorials list" }),
    ).toBeEnabled({ timeout: MOCK_TIMEOUT });
    await expect(panel.root.getByText("This tutorial left out:")).toBeVisible();
    await expectPanelFits(page);
  });
});
