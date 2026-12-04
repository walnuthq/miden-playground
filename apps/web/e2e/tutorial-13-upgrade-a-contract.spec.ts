import { expect, type Page, test } from "@playwright/test";
import { COMPILED, scriptHeader } from "./editor";
import { componentRow, invoke, invokeAndSubmit } from "./example";
import {
  expectStep,
  logBrowserErrors,
  nextStep,
  selectOption,
  startTutorial,
  TRANSACTION_TIMEOUT,
  tutorialPanel,
} from "./tutorial";

// Tutorial 13 needs no wallet: the contract uses No Auth, so anyone (the
// Playground included) can increment and upgrade it. The script is created
// and compiled through apps/api: run it along with the dev server.
const TITLE = "Upgrade a contract";
// Not "counter-account": the Counter Contract example deploys that package
// with the Upgrade Manager too, so the registry has a verified copy of the
// code the account runs. Under another name it's listed next to the script
// ("Running on the account"); under that one it would replace the script on
// the Components tab, "Changed since deploy" included.
const SCRIPT_NAME = "upgradable-counter";
const ACCOUNT_NAME = "My Upgradable Counter";
// The step 4 button's edit (lib/utils/tutorial-code.ts).
const INCREMENT = 5;

const expectCount = async (page: Page, count: number) => {
  const result = componentRow(page, "get_count").getByRole("cell").last();
  await expect(async () => {
    await invoke(page, "get_count");
    await expect(result).toHaveText(new RegExp(`^${count}\\s*Invoke$`), {
      timeout: 10_000,
    });
  }).toPass({ timeout: TRANSACTION_TIMEOUT });
};

// Leaves the tutorial for another one, then resumes it from its card: the
// account is found again from the saved state, by its components.
const leaveAndResume = async (page: Page, other: string, step: number) => {
  await startTutorial(page, other);
  await page.goto("/");
  const showAll = page.getByRole("button", { name: /Show all \d+ tutorials/ });
  await expect(showAll).toBeEnabled({ timeout: TRANSACTION_TIMEOUT });
  await showAll.click();
  await page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText(TITLE, { exact: true }) })
    .getByRole("button", { name: "Resume tutorial" })
    .click();
  await expectStep(page, step);
};

const openAccount = async (page: Page) => {
  await page.goto("/accounts");
  await page.getByRole("link", { name: ACCOUNT_NAME }).click();
  await expect(page).toHaveURL(/\/accounts\/mtst1[0-9a-z]+$/);
  await page.getByRole("tab", { name: "Components" }).click();
};

test("tutorial 13: upgrade a contract", async ({ page }) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startTutorial(page, TITLE);
  await expect(page).toHaveURL(/\/scripts$/);

  await test.step("1. create the counter script and compile it unchanged", async () => {
    await page.getByRole("button", { name: "Create new script" }).click();
    const dialog = page
      .getByRole("dialog")
      .filter({ hasText: "Create Script" });
    await dialog.getByLabel("Name").fill(SCRIPT_NAME);
    await selectOption(page, "Type", "Account Component");
    await selectOption(page, "Example", "Counter Contract");
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
    await expect(scriptHeader(page).name).toHaveText(SCRIPT_NAME);
    await expect(panel.nextStepButton).toBeDisabled();
    await page.getByRole("button", { name: "Compile" }).click();
    await expect(page.getByText(COMPILED).last()).toBeVisible({
      timeout: TRANSACTION_TIMEOUT,
    });
    await nextStep(page);
  });

  await test.step("2. deploy it with the Upgradable box checked", async () => {
    await panel.openLink("accounts page", /\/accounts$/);
    await page.getByRole("button", { name: "Create new account" }).click();
    await page.getByRole("menuitem", { name: "Deploy account" }).click();
    const dialog = page
      .getByRole("dialog")
      .filter({ hasText: "Deploy Account" });
    await dialog.getByLabel("Name").fill(ACCOUNT_NAME);
    await expect(dialog.getByRole("combobox").nth(1)).toContainText("No Auth");
    await selectOption(page, "Account Component", SCRIPT_NAME);
    const upgradable = dialog.getByRole("checkbox", { name: "Upgradable" });
    await expect(upgradable).not.toBeChecked();
    await upgradable.click();
    await expect(upgradable).toBeChecked();
    await dialog.getByRole("button", { name: "Deploy" }).click();
    await expect(dialog).toBeHidden({ timeout: TRANSACTION_TIMEOUT });
    await nextStep(page);
  });

  await test.step("3. increment it once", async () => {
    await panel.openLink(
      "Open your counter contract's page",
      /\/accounts\/mtst1[0-9a-z]+$/,
    );
    await page.getByRole("tab", { name: "Components" }).click();
    // The Upgrade Manager's procedure has no Invoke button.
    await expect(componentRow(page, "upgrade")).toBeVisible();
    await expect(
      componentRow(page, "upgrade").getByRole("button", { name: "Invoke" }),
    ).toHaveCount(0);
    await expectCount(page, 0);
    await invokeAndSubmit(page, "increment_count");
    await expectCount(page, 1);
    await nextStep(page);
  });

  await test.step("resume after step 3", async () => {
    await leaveAndResume(page, "Create and fund a wallet", 4);
  });

  await test.step(`4. change the increment to ${INCREMENT} and compile`, async () => {
    await panel.openLink("your script", /\/scripts\/[0-9a-f-]{36}$/, {
      breadcrumb: SCRIPT_NAME,
    });
    await panel.root
      .getByRole("button", { name: `Change it to add.${INCREMENT} for me` })
      .click();
    await expect(scriptHeader(page).status).toHaveText("Draft");
    await page.getByRole("button", { name: "Compile" }).click();
    await expect(page.getByText(COMPILED).last()).toBeVisible({
      timeout: TRANSACTION_TIMEOUT,
    });
    await nextStep(page);
  });

  await test.step("5. the account runs an older build", async () => {
    await expect(panel.nextStepButton).toBeDisabled();
    await panel.openLink(
      "Open your counter contract's page",
      /\/accounts\/mtst1[0-9a-z]+$/,
    );
    await expect(
      // The alert, not the panel's quote of it.
      page.getByRole("alert").filter({
        hasText: `This account runs an older build of ${SCRIPT_NAME}`,
      }),
    ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
    await page.getByRole("tab", { name: "Components" }).click();
    // Tutorials skip verification: the workspace's script stays, marked.
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toBeVisible();
    // The registry may list a verified copy of the code the account runs
    // (the example's package), with its own increment_count and Invoke.
    // The panel quotes the label too: count the table's cells only.
    await expect(
      page.getByRole("cell", { name: "Not on the account", exact: true }),
    ).toHaveCount(1);
    await nextStep(page);
  });

  await test.step("6. upgrade it", async () => {
    await page
      .getByRole("alert")
      .getByRole("button", { name: "Upgrade account" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
    await expect(
      dialog.getByText("The new code declares the account's storage slots."),
    ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
    await expect(
      dialog.getByText("anyone can submit this upgrade"),
    ).toBeVisible();
    // Cancelling leaves the step undone: it completes from the account's code.
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(panel.nextStepButton).toBeDisabled();
    await page
      .getByRole("alert")
      .getByRole("button", { name: "Upgrade account" })
      .click();
    await expect(
      dialog.getByText("The new code declares the account's storage slots."),
    ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
    await dialog.getByRole("button", { name: "Preview" }).click();
    const upgrade = dialog.getByRole("button", { name: "Upgrade" });
    await expect(upgrade).toBeEnabled({ timeout: TRANSACTION_TIMEOUT });
    await upgrade.click();
    await expect(dialog).toBeHidden({ timeout: TRANSACTION_TIMEOUT });
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toHaveCount(0, { timeout: TRANSACTION_TIMEOUT });
    await nextStep(page);
  });

  await test.step("resume after step 6", async () => {
    await leaveAndResume(page, "Transfer assets between wallets", 7);
    await openAccount(page);
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toHaveCount(0, { timeout: TRANSACTION_TIMEOUT });
  });

  await test.step(`7. the count is kept, then goes up by ${INCREMENT}`, async () => {
    await expectCount(page, 1);
    // The last tutorial: no "Next tutorial".
    const back = panel.root.getByRole("button", {
      name: "Back to tutorials list",
    });
    await expect(back).toBeDisabled();
    await invokeAndSubmit(page, "increment_count");
    await expectCount(page, 1 + INCREMENT);
    await expect(back).toBeEnabled({ timeout: TRANSACTION_TIMEOUT });
    await expect(panel.root.getByText("This tutorial left out:")).toBeVisible();
  });
});
