import { expect, type Page, test } from "@playwright/test";
import { COMPILED, waitForEditorText } from "../editor";
import { componentRow, invoke, invokeAndSubmit } from "../example";
import {
  expectMockChainBadge,
  MOCK_ACCOUNT_URL,
  MOCK_TIMEOUT,
} from "../mock-chain";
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
} from "./layout";

// Tutorial 13 on a phone (spec/upgrade-tutorial.md), down to 320 px
// (mobile-small): every page it visits, the panel's steps and the upgrade
// dialog fit the screen. The editor is read-only there, so step 4 uses its
// button. Runs on the MockChain with apps/api for the compiles, like the
// desktop spec.
const SCRIPT_NAME = "upgradable-counter";
const ACCOUNT_NAME = "Phone Counter";

// A completed step opens the closed panel on its Next button; opens it by
// hand when it hasn't yet.
const openPanel = async (page: Page) => {
  const next = tutorialPanel(page).nextStepButton;
  const bar = page.getByRole("button", { name: "Open tutorial" });
  await expect(next.or(bar).first()).toBeVisible({
    timeout: TRANSACTION_TIMEOUT,
  });
  if (await bar.isVisible()) {
    await bar.click();
  }
  await expect(next).toBeVisible();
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

const expectCount = async (page: Page, count: number) => {
  const result = componentRow(page, "get_count").getByRole("cell").last();
  await expect(async () => {
    await invoke(page, "get_count");
    await expect(result).toHaveText(new RegExp(`^${count}\\s*Invoke$`), {
      timeout: 10_000,
    });
  }).toPass({ timeout: MOCK_TIMEOUT });
};

const openAccount = async (page: Page) => {
  await page.goto("/accounts");
  // The row's link is the account's ID.
  await page
    .getByRole("row")
    .filter({ hasText: ACCOUNT_NAME })
    .getByRole("link")
    .first()
    .click();
  await expect(page).toHaveURL(MOCK_ACCOUNT_URL);
};

test("mobile: tutorial 13, upgrade a contract", async ({ page }) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startTutorial(page, "Upgrade a contract");
  // The tutorial starts from Testnet: the switch to its chain is over once
  // the badge names it.
  await expectMockChainBadge(page);
  await expectPanelFits(page);

  await test.step("1. create the script and compile it", async () => {
    await closePanel(page, 1);
    await page.getByRole("button", { name: "Create new script" }).click();
    const dialog = page
      .getByRole("dialog")
      .filter({ hasText: "Create Script" });
    await dialog.getByLabel("Name").fill(SCRIPT_NAME);
    await selectOption(page, "Type", "Account Component");
    await selectOption(page, "Example", "Counter Contract");
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
    await waitForEditorText(page, "add.1");
    await page.getByRole("button", { name: "Compile", exact: true }).click();
    await expect(page.getByText(COMPILED).last()).toBeVisible({
      timeout: TRANSACTION_TIMEOUT,
    });
    await expectNoHorizontalOverflow(page);
    // The compile that completes the step opens the panel.
    await nextStep(page);
    await expectPanelFits(page);
  });

  await test.step("2. deploy it upgradable", async () => {
    await closePanel(page, 2);
    await page.goto("/accounts");
    await page.getByRole("button", { name: "Create new account" }).click();
    await page.getByRole("menuitem", { name: "Deploy account" }).click();
    const dialog = page
      .getByRole("dialog")
      .filter({ hasText: "Deploy Account" });
    await dialog.getByLabel("Name").fill(ACCOUNT_NAME);
    await selectOption(page, "Account Component", SCRIPT_NAME);
    const upgradable = dialog.getByRole("checkbox", { name: "Upgradable" });
    await upgradable.click();
    await expect(upgradable).toBeChecked();
    await expectWithinDialog(upgradable, dialog);
    await dialog.getByRole("button", { name: "Deploy" }).click();
    await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
    await openPanel(page);
    await nextStep(page);
    await expectPanelFits(page);
  });

  await test.step("3. increment it once", async () => {
    await closePanel(page, 3);
    await openAccount(page);
    await page.getByRole("tab", { name: "Components" }).click();
    await expectNoHorizontalOverflow(page);
    await invokeAndSubmit(page, "increment_count");
    await expectCount(page, 1);
    await openPanel(page);
    await nextStep(page);
  });

  await test.step("4. change the increment with the button and compile", async () => {
    await panel.root.getByRole("link", { name: "your script" }).click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
    await expect(panel.nextStepButton).toBeVisible();
    await panel.root
      .getByRole("button", { name: "Change it to add.5 for me" })
      .click();
    await waitForEditorText(page, "add.5");
    await page.getByRole("button", { name: "Compile", exact: true }).click();
    await expect(page.getByText(COMPILED).last()).toBeVisible({
      timeout: TRANSACTION_TIMEOUT,
    });
    await nextStep(page);
    await expectPanelFits(page);
  });

  await test.step("5. the account runs an older build", async () => {
    await closePanel(page, 5);
    await openAccount(page);
    const notice = page.getByRole("alert").filter({
      hasText: `This account runs an older build of ${SCRIPT_NAME}`,
    });
    await expect(notice).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expectNoHorizontalOverflow(page);
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(
      page.getByRole("cell", { name: "Not on the account", exact: true }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await openPanel(page);
    await nextStep(page);
    await expectPanelFits(page);
  });

  await test.step("6. upgrade it", async () => {
    await closePanel(page, 6);
    await page
      .getByRole("alert")
      .getByRole("button", { name: "Upgrade account" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
    const layout = dialog.getByText(
      "The new code declares the account's storage slots.",
    );
    await expect(layout).toBeVisible({ timeout: MOCK_TIMEOUT });
    // The two commitments wrap inside the dialog.
    for (const label of ["Current:", "New:"]) {
      await expectWithinDialog(
        dialog.locator("p").filter({ hasText: label }),
        dialog,
      );
    }
    await expectWithinDialog(
      dialog.getByRole("button", { name: "Preview" }),
      dialog,
    );
    await dialog.getByRole("button", { name: "Preview" }).click();
    const upgrade = dialog.getByRole("button", { name: "Upgrade" });
    await expect(upgrade).toBeEnabled({ timeout: MOCK_TIMEOUT });
    await expectWithinDialog(upgrade, dialog);
    await upgrade.click();
    await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toHaveCount(0, { timeout: MOCK_TIMEOUT });
    await openPanel(page);
    await nextStep(page);
    await expectPanelFits(page);
  });

  await test.step("7. increment it again", async () => {
    await closePanel(page, 7);
    await expectCount(page, 1);
    await invokeAndSubmit(page, "increment_count");
    await expectCount(page, 6);
    const bar = page.getByRole("button", { name: "Open tutorial" });
    if (await bar.isVisible()) {
      await bar.click();
    }
    await expect(
      panel.root.getByRole("button", { name: "Back to tutorials list" }),
    ).toBeEnabled({ timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });
});
