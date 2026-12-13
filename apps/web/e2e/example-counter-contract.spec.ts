import { expect, type Page, test } from "@playwright/test";
import { COMPILED, replaceInEditor } from "./editor";
import {
  componentRow,
  invoke,
  invokeAndSubmit,
  launchExample,
  previewDialog,
} from "./example";
import { logBrowserErrors, TRANSACTION_TIMEOUT } from "./tutorial";

// Each launch deploys a new counter contract (No Auth, so the Playground
// increments it without a wallet): its count starts at 0.
const expectCount = async (page: Page, count: number) => {
  const result = componentRow(page, "get_count").getByRole("cell").last();
  await expect(async () => {
    await invoke(page, "get_count");
    await expect(result).toHaveText(new RegExp(`^${count}\\s*Invoke$`), {
      timeout: 10_000,
    });
  }).toPass({ timeout: TRANSACTION_TIMEOUT });
};

// The account's nonce, from its Information tab; back on Components after.
const nonce = async (page: Page) => {
  await page.getByRole("tab", { name: "Information" }).click();
  const value = page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "Nonce", exact: true }) })
    .getByRole("cell")
    .last();
  await expect(value).toHaveText(/^\d+$/);
  const text = await value.textContent();
  await page.getByRole("tab", { name: "Components" }).click();
  return Number(text);
};

test("example: counter contract", async ({ page }) => {
  logBrowserErrors(page);

  await test.step("launch the example", async () => {
    await launchExample(page, {
      title: "Counter Contract",
      accountName: "Counter Contract",
    });
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(
      componentRow(page, "counter_account::count_map"),
    ).toBeVisible();
    await expectCount(page, 0);
  });

  await test.step("a cancelled preview submits nothing", async () => {
    const nonceBefore = await nonce(page);
    await invoke(page, "increment_count");
    const dialog = previewDialog(page, "increment_count");
    // The preview shows the counter's storage change before anything is
    // submitted.
    await expect(
      dialog.getByRole("cell", { name: "count_map", exact: true }),
    ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
    await expect(dialog.getByRole("button", { name: "Submit" })).toBeEnabled();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Transaction submitted.")).toHaveCount(0);
    await expectCount(page, 0);
    // No transaction was added: the account's nonce didn't move.
    expect(await nonce(page)).toBe(nonceBefore);
  });

  await test.step("increment the counter", async () => {
    await invokeAndSubmit(page, "increment_count");
    await expect(page.getByText("Transaction submitted.")).toBeVisible();
    // Procedures can't be invoked while the transaction is submitted.
    await expectCount(page, 1);
  });

  // spec/account-upgrades.md: the example's account carries the Upgrade
  // Manager, so a new build of the counter replaces its code in place.
  const accountUrl = page.url();
  const codeCommitment = async () => {
    await page.getByRole("tab", { name: "Information" }).click();
    const row = page.getByRole("row").filter({ hasText: "Code commitment" });
    await expect(row).toContainText(/0x[0-9a-f]{64}/);
    return /0x[0-9a-f]{64}/.exec((await row.textContent()) ?? "")?.[0];
  };
  const before = await codeCommitment();

  await test.step("change the increment to 5 and compile", async () => {
    await page.getByRole("tab", { name: "Components" }).click();
    // The sidebar lists the script under the same name once the workspace's
    // scripts have loaded.
    await page
      .getByRole("tabpanel", { name: "Components" })
      .getByRole("link", { name: "counter-account" })
      .click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
    await replaceInEditor(page, "add.1", "add.5");
    await page.getByRole("button", { name: "Compile" }).click();
    await expect(page.getByText(COMPILED).last()).toBeVisible({
      timeout: TRANSACTION_TIMEOUT,
    });
    await page.goto(accountUrl);
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(
      page.getByText("This account runs an older build of", { exact: false }),
    ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
    // The registry has the build the account runs (verified at launch): the
    // tab lists that copy alone, unlabelled, with its Invoke, and the newer
    // workspace build only through the notice's link.
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toHaveCount(0, { timeout: TRANSACTION_TIMEOUT });
    await expect(page.getByText("Not on the account")).toHaveCount(0);
    await expect(
      page.getByText("Running on the account", { exact: true }),
    ).toHaveCount(0);
    await expect(
      page
        .getByRole("row")
        .filter({ has: page.getByText("increment_count", { exact: true }) })
        // The procedure's own row, not the tables' rows holding it.
        .filter({ hasNotText: "get_count" })
        .first()
        .getByRole("button", { name: "Invoke" }),
    ).toBeEnabled();
    await expect(
      page.getByRole("alert").getByRole("link", { name: "counter-account" }),
    ).toHaveAttribute("href", /\/scripts\/[0-9a-f-]{36}$/);
  });

  await test.step("upgrade the account", async () => {
    await page.getByRole("tab", { name: "Information" }).click();
    await page.getByRole("button", { name: "Upgrade", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
    await expect(
      dialog.getByText("The new code declares the account's storage slots."),
    ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
    await dialog.getByRole("button", { name: "Preview" }).click();
    const upgrade = dialog.getByRole("button", { name: "Upgrade" });
    await expect(upgrade).toBeEnabled({ timeout: TRANSACTION_TIMEOUT });
    await upgrade.click();
    await expect(dialog).toBeHidden({ timeout: TRANSACTION_TIMEOUT });
    await expect(async () => {
      expect(await codeCommitment()).not.toBe(before);
    }).toPass({ timeout: TRANSACTION_TIMEOUT });
  });

  await test.step("the count is kept and the next increment adds 5", async () => {
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toHaveCount(0, {
      timeout: TRANSACTION_TIMEOUT,
    });
    await expectCount(page, 1);
    await invokeAndSubmit(page, "increment_count");
    await expectCount(page, 6);
  });
});
