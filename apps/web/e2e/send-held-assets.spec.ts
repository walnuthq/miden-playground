import { expect, type Page, test } from "@playwright/test";
import { networkBadge, switcher } from "./projects-menu";
import {
  logBrowserErrors,
  startTutorial,
  TRANSACTION_TIMEOUT,
} from "./tutorial";

// An account holding assets from a faucet the app doesn't list (here: one
// deleted from the workspace after minting) can still send them: the Send
// dialog offers what the account holds, with the token read from the node, and
// the account's assets table shows the faucet's address and symbol. On Testnet
// the Playground creates wallets and faucets in a tutorial only: tutorial 1's
// workspace, its steps left aside.

const MOCK_TIMEOUT = 30_000;

const newMockChainSandbox = async (page: Page) => {
  await page.goto("/");
  await expect(networkBadge(page)).toContainText(/#\d+/, {
    timeout: TRANSACTION_TIMEOUT,
  });
  await switcher(page).click();
  // The menu is open once its other entries show.
  await expect(
    page.getByRole("menuitem", { name: "New Testnet sandbox" }),
  ).toBeVisible();
  await page.getByRole("menuitem", { name: "New MockChain sandbox" }).click();
  await expect(networkBadge(page)).toContainText(/MockChain\s*\|\s*#\d+/, {
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(page.getByText("No results.")).toBeVisible({
    timeout: TRANSACTION_TIMEOUT,
  });
};

const createWallet = async (page: Page, name: string, timeout: number) => {
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Create new wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Create Wallet" });
  await dialog.getByRole("textbox", { name: "Name" }).fill(name);
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden({ timeout });
};

// A public faucet of TOK with 2 decimals, not the 6 the app assumes by default.
const createFaucet = async (page: Page, timeout: number) => {
  await page.getByRole("button", { name: "Create new account" }).click();
  await page
    .getByRole("menuitem", { name: "Create new fungible faucet" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Create Fungible Faucet" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Token Faucet");
  await dialog.getByLabel("Token symbol").fill("TOK");
  await dialog.getByLabel("Decimals").fill("2");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden({ timeout });
};

const openAccount = async (page: Page, name: string) => {
  await page.goto("/accounts");
  await page.getByRole("cell", { name, exact: true }).click();
  await expect(page.getByRole("row", { name: /^Name/ })).toHaveText(
    new RegExp(`^Name\\s*${name}$`),
  );
};

const previewAndSubmit = async (
  page: Page,
  dialogName: RegExp,
  timeout: number,
) => {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByText("will be created as a result")).toBeVisible({
    timeout,
  });
  await dialog.getByRole("button", { name: "Submit" }).click();
  await expect(dialog).toBeHidden({ timeout });
};

// Mints 10 TOK to Wallet A, which consumes them.
const fundWalletA = async (page: Page, timeout: number) => {
  await openAccount(page, "Token Faucet");
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: "New mint transaction" }).click();
  const mint = page.getByRole("dialog", { name: /mint transaction$/ });
  await mint.getByRole("button", { name: "Select account" }).click();
  await page.getByRole("menuitemradio", { name: "Wallet A" }).click();
  await mint.getByRole("spinbutton", { name: "Amount" }).fill("10");
  await previewAndSubmit(page, /mint transaction$/, timeout);
  await openAccount(page, "Wallet A");
  const consumeAll = page.getByRole("button", { name: "Consume all notes" });
  await expect(consumeAll).toBeVisible({ timeout });
  await consumeAll.click();
  const consume = page.getByRole("dialog", { name: /consume transaction$/ });
  await expect(consume.getByText(/1 note will be consumed/)).toBeVisible({
    timeout,
  });
  await consume.getByRole("button", { name: "Submit" }).click();
  await expect(consume).toBeHidden({ timeout });
  await expect(tokRow(page).getByRole("cell").last()).toHaveText("10", {
    timeout,
  });
};

const deleteFaucet = async (page: Page) => {
  await page.goto("/accounts");
  const row = page.getByRole("row").filter({ hasText: "Token Faucet" });
  await row.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("menuitem", { name: "Delete account" }).click();
  await expect(row).toHaveCount(0);
};

// Wallet A's TOK row in its assets table. A tutorial wallet also holds the
// network's fee asset; the symbol may not be read yet, so leave that row out.
const tokRow = (page: Page) =>
  page
    .getByRole("row")
    .filter({ hasText: "Fungible Asset" })
    .filter({ hasNotText: "USDCX" });

const openSendDialog = async (page: Page) => {
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: "New send transaction" }).click();
  return page.getByRole("dialog", { name: /send transaction$/ });
};

test("send an asset whose faucet the app doesn't list (Testnet)", async ({
  page,
}) => {
  test.setTimeout(15 * 60_000);
  logBrowserErrors(page);
  await startTutorial(page, "Create and fund a wallet");
  await expect(page).toHaveURL(/\/accounts$/);

  await test.step("create the wallets and the faucet, fund Wallet A", async () => {
    await createWallet(page, "Wallet A", TRANSACTION_TIMEOUT);
    await createWallet(page, "Wallet B", TRANSACTION_TIMEOUT);
    await createFaucet(page, TRANSACTION_TIMEOUT);
    await fundWalletA(page, TRANSACTION_TIMEOUT);
  });

  await test.step("delete the faucet: its token is read from the node", async () => {
    await deleteFaucet(page);
    await openAccount(page, "Wallet A");
    // The faucet's address, its symbol, and the amount with its 2 decimals.
    await expect(tokRow(page)).toContainText(/mtst1/);
    await expect(tokRow(page).getByRole("cell").nth(2)).toHaveText("TOK", {
      timeout: 30_000,
    });
    await expect(tokRow(page).getByRole("cell").last()).toHaveText("10");
  });

  await test.step("send 2.5 TOK to Wallet B", async () => {
    const dialog = await openSendDialog(page);
    await dialog.getByPlaceholder("Select an account").click();
    await page.getByRole("option", { name: /Wallet B/ }).click();
    await dialog.getByRole("button", { name: "Select asset" }).click();
    await page.getByRole("menuitemradio", { name: "TOK · 10" }).click();
    await expect(dialog.getByRole("button", { name: "TOK" })).toBeVisible();
    await dialog.getByRole("spinbutton", { name: "Amount" }).fill("2.5");
    await previewAndSubmit(page, /send transaction$/, TRANSACTION_TIMEOUT);
    // 250 base units left the wallet: 2.5 at 2 decimals, not at 6.
    await expect(tokRow(page).getByRole("cell").last()).toHaveText("7.5", {
      timeout: TRANSACTION_TIMEOUT,
    });
  });
});

test("an asset whose decimals can't be known can't be sent (MockChain)", async ({
  page,
}) => {
  logBrowserErrors(page);
  await newMockChainSandbox(page);
  await createWallet(page, "Wallet A", MOCK_TIMEOUT);
  await createFaucet(page, MOCK_TIMEOUT);
  await fundWalletA(page, MOCK_TIMEOUT);
  await deleteFaucet(page);
  await openAccount(page, "Wallet A");
  // No node to ask: the amount in base units, never at a guessed precision.
  await expect(tokRow(page)).toContainText(/mmck1/);
  await expect(tokRow(page).getByRole("cell").last()).toHaveText(
    "1,000 base units",
  );
  const dialog = await openSendDialog(page);
  await dialog.getByRole("button", { name: "Select asset" }).click();
  const item = page.getByRole("menuitemradio", { name: /mmck1/ });
  await expect(item).toContainText("faucet not in this sandbox");
  await expect(item).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("button", { name: "Preview" })).toBeDisabled();
});
