import { expect, type Page, test } from "@playwright/test";
import { MOCK_CHAIN_BADGE, MOCK_TIMEOUT } from "./mock-chain";
import { networkBadge, switcher } from "./projects-menu";
import { logBrowserErrors, TRANSACTION_TIMEOUT } from "./tutorial";

// One workspace per browser: the tabs share the persisted app state, the
// network and the client stores. A tab that switches workspaces takes it
// (`lib/workspace-claim.ts`), and the others stop instead of syncing against
// a store the switch deleted ("block with number 0 not found in data store",
// on every sync until a reload) and writing their accounts over the next
// workspace's state.

const REPLACED = "This workspace was replaced in another tab";
// What a tab whose store was deleted under it logged on every sync.
const STORE_GONE = "block with number 0 not found";
// Two periods of the SDK's auto-sync, and four of the app's own loop.
const SYNC_PERIODS_MS = 12_000;

const openAccounts = async (page: Page, network: RegExp) => {
  await page.goto("/accounts");
  await expect(networkBadge(page)).toContainText(network, {
    timeout: TRANSACTION_TIMEOUT,
  });
};

const TESTNET = /Testnet\s*\|\s*#\d+/;

const newSandbox = async (page: Page, name: "Testnet" | "MockChain") => {
  await switcher(page).click();
  await page.getByRole("menuitem", { name: `New ${name} sandbox` }).click();
  await expect(page).toHaveURL(/\/accounts$/, { timeout: MOCK_TIMEOUT });
};

const createWallet = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Create new wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Create Wallet" });
  await dialog.getByRole("textbox", { name: "Name" }).fill(name);
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden({ timeout: TRANSACTION_TIMEOUT });
  await expect(page.getByRole("row", { name: new RegExp(name) })).toBeVisible();
};

// The messages a page logs about a store that's gone, from now on.
const storeErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes(STORE_GONE)) {
      errors.push(message.text().slice(0, 200));
    }
  });
  return errors;
};

// The names of the accounts in the persisted app state, which the tabs share.
const persistedAccounts = (page: Page) =>
  page.evaluate(() =>
    (
      JSON.parse(localStorage.getItem("state") ?? "{}") as {
        accounts?: { name: string }[];
      }
    ).accounts?.map(({ name }) => name),
  );

test("a switch to another network stops the other tab", async ({
  page,
  context,
}) => {
  logBrowserErrors(page);
  await openAccounts(page, TESTNET);
  const testnetAccounts = await persistedAccounts(page);
  const errors = storeErrors(page);

  const second = await context.newPage();
  logBrowserErrors(second);
  await openAccounts(second, TESTNET);
  await newSandbox(second, "MockChain");
  await expect(networkBadge(second)).toContainText(MOCK_CHAIN_BADGE, {
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(second.getByText("No results.")).toBeVisible({
    timeout: TRANSACTION_TIMEOUT,
  });
  await createWallet(second, "Wallet A");

  await test.step("the first tab stopped, without a sync error", async () => {
    await expect(page.getByText(REPLACED)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Reset local data" }),
    ).toHaveCount(0);
    await page.waitForTimeout(SYNC_PERIODS_MS);
    expect(errors).toEqual([]);
  });

  await test.step("and left the state to the tab that switched", async () => {
    expect(testnetAccounts).not.toEqual(["Wallet A"]);
    expect(await persistedAccounts(second)).toEqual(["Wallet A"]);
  });

  await test.step("a tab opened after the switch isn't stopped by it", async () => {
    const third = await context.newPage();
    await third.goto("/accounts");
    // The sandbox's own rule: one tab at a time.
    await expect(
      third.getByText("the MockChain sandbox is open in another tab"),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expect(third.getByText(REPLACED)).toHaveCount(0);
    await third.close();
  });

  await test.step("reloaded, the first tab runs the new workspace", async () => {
    await second.close();
    await page.getByRole("button", { name: "Reload" }).click();
    await expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE, {
      timeout: TRANSACTION_TIMEOUT,
    });
    await expect(page.getByRole("row", { name: /Wallet A/ })).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await createWallet(page, "Wallet B");
  });
});

test("a switch on the same network stops the other tab", async ({
  page,
  context,
}) => {
  logBrowserErrors(page);
  await openAccounts(page, TESTNET);
  const errors = storeErrors(page);

  const second = await context.newPage();
  logBrowserErrors(second);
  await openAccounts(second, TESTNET);
  // Both tabs run the same workspace until one switches.
  await expect(page.getByText(REPLACED)).toHaveCount(0);
  await newSandbox(second, "Testnet");
  await expect(page.getByText(REPLACED)).toBeVisible();
  await expect(networkBadge(second)).toContainText(TESTNET, {
    timeout: TRANSACTION_TIMEOUT,
  });
  await page.waitForTimeout(SYNC_PERIODS_MS);
  expect(errors).toEqual([]);

  await test.step("the screen fits a 320 px phone", async () => {
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 658 });
    await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    if (viewport) {
      await page.setViewportSize(viewport);
    }
  });

  await test.step("reloaded, the first tab runs the new sandbox next to it", async () => {
    await page.getByRole("button", { name: "Reload" }).click();
    await expect(networkBadge(page)).toContainText(TESTNET, {
      timeout: TRANSACTION_TIMEOUT,
    });
    await expect(page.getByRole("row", { name: /Faucet/ })).toBeVisible();
    await expect(page.getByText(REPLACED)).toHaveCount(0);
    await expect(second.getByText(REPLACED)).toHaveCount(0);
  });
});
