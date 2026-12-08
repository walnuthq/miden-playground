import { expect, type Page, test } from "@playwright/test";
import { MOCK_TIMEOUT, newMockChainSandbox } from "./mock-chain";
import { logBrowserErrors } from "./tutorial";

// An account holding assets from a faucet the app doesn't list (here: one
// deleted from the workspace after minting). On a real network the Send
// dialog offers what the account holds, with the token read from the node;
// the MockChain has no node to ask, and it's the only place left where the
// Playground creates wallets and faucets, so only that side is covered here.

const createWallet = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Create new wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Create Wallet" });
  await dialog.getByRole("textbox", { name: "Name" }).fill(name);
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
};

// A public faucet of TOK with 2 decimals, not the 6 the app assumes by default.
const createFaucet = async (page: Page) => {
  await page.getByRole("button", { name: "Create new account" }).click();
  await page
    .getByRole("menuitem", { name: "Create new fungible faucet" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Create Fungible Faucet" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Token Faucet");
  await dialog.getByLabel("Token symbol").fill("TOK");
  await dialog.getByLabel("Decimals").fill("2");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
};

const openAccount = async (page: Page, name: string) => {
  await page.goto("/accounts");
  await page.getByRole("cell", { name, exact: true }).click();
  await expect(page.getByRole("row", { name: /^Name/ })).toHaveText(
    new RegExp(`^Name\\s*${name}$`),
  );
};

const previewAndSubmit = async (page: Page, dialogName: RegExp) => {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByText("will be created as a result")).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await dialog.getByRole("button", { name: "Submit" }).click();
  await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
};

// Mints 10 TOK to the wallet, which consumes them.
const fundWallet = async (page: Page, wallet: string) => {
  await openAccount(page, "Token Faucet");
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: "New mint transaction" }).click();
  const mint = page.getByRole("dialog", { name: /mint transaction$/ });
  await mint.getByRole("button", { name: "Select account" }).click();
  await page.getByRole("menuitemradio", { name: wallet }).click();
  await mint.getByRole("spinbutton", { name: "Amount" }).fill("10");
  await previewAndSubmit(page, /mint transaction$/);
  await openAccount(page, wallet);
  const consumeAll = page.getByRole("button", { name: "Consume all notes" });
  await expect(consumeAll).toBeVisible({ timeout: MOCK_TIMEOUT });
  await consumeAll.click();
  const consume = page.getByRole("dialog", { name: /consume transaction$/ });
  await expect(consume.getByText(/1 note will be consumed/)).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await consume.getByRole("button", { name: "Submit" }).click();
  await expect(consume).toBeHidden({ timeout: MOCK_TIMEOUT });
  await expect(tokRow(page).getByRole("cell").last()).toHaveText("10", {
    timeout: MOCK_TIMEOUT,
  });
};

const deleteFaucet = async (page: Page) => {
  await page.goto("/accounts");
  const row = page.getByRole("row").filter({ hasText: "Token Faucet" });
  await row.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("menuitem", { name: "Delete account" }).click();
  await expect(row).toHaveCount(0);
};

// The wallet's TOK row in its assets table.
const tokRow = (page: Page) =>
  page.getByRole("row").filter({ hasText: "Fungible Asset" });

const openSendDialog = async (page: Page) => {
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: "New send transaction" }).click();
  return page.getByRole("dialog", { name: /send transaction$/ });
};

test("an asset whose decimals can't be known can't be sent (MockChain)", async ({
  page,
}) => {
  logBrowserErrors(page);
  await newMockChainSandbox(page);
  await createWallet(page, "Wallet A");
  await createFaucet(page);
  await fundWallet(page, "Wallet A");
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
