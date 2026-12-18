import { expect, type Page } from "@playwright/test";
import {
  expectMockChainBadge,
  MOCK_ACCOUNT_URL,
  MOCK_TIMEOUT,
} from "./mock-chain";
import { test } from "./mock-chain-start";
import {
  logBrowserErrors,
  nextStep,
  startTutorial,
  tutorialPanel,
} from "./tutorial";

// The tutorial runs on the MockChain: the Playground builds its MDN Faucet, a
// Wallet A holding 1,000 MDN and an empty Wallet B when it opens
// (components/tutorials/use-tutorial-setup.ts).
const mdnBalance = async (page: Page) => {
  const row = page.getByRole("row").filter({ hasText: "MDN Faucet" });
  const amount = (await row.getByRole("cell").last().textContent()) ?? "";
  expect(amount).toMatch(/^[\d,]+(\.\d+)?$/);
  return Number(amount.replaceAll(",", ""));
};

test("tutorial 2: transfer assets between wallets", async ({ page }) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  // The URL changes before the account page renders the new account: wait for
  // it, or a menu opened on the old page gets unmounted mid-click.
  const openWallet = async (name: string) => {
    await panel.openLink(name, MOCK_ACCOUNT_URL);
    await expect(page.getByRole("row", { name: /^Name/ })).toHaveText(
      new RegExp(`^Name\\s*${name}$`),
    );
  };
  await startTutorial(page, "Transfer assets between wallets");
  await expectMockChainBadge(page);
  await expect(page).toHaveURL(/\/accounts$/);

  await test.step("1. explore the accounts", async () => {
    await openWallet("Wallet B");
    await expect(page.getByRole("row", { name: /^Nonce/ })).toHaveText(
      /^Nonce\s*0$/,
    );
    await openWallet("Wallet A");
    expect(await mdnBalance(page)).toBe(1_000);
    // The setup's transactions aren't the user's: none is listed.
    await page.goto("/transactions");
    await expect(page.getByText("No results.")).toBeVisible();
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("2. send 100 MDN from Wallet A to Wallet B", async () => {
    await openWallet("Wallet A");
    await page.getByRole("button", { name: "Create new transaction" }).click();
    await page.getByRole("menuitem", { name: "New send transaction" }).click();
    // Titled "Configure send transaction", then "Preview send transaction".
    const dialog = page.getByRole("dialog", { name: /send transaction$/ });
    await dialog.getByPlaceholder("Select an account").click();
    await page.getByRole("option", { name: /Wallet B/ }).click();
    await dialog.getByRole("button", { name: "Select asset" }).click();
    await page.getByRole("menuitemradio", { name: /MDN/ }).click();
    await dialog.getByRole("spinbutton", { name: "Amount" }).fill("100");
    await dialog.getByRole("button", { name: "Preview" }).click();
    await expect(
      dialog.getByText(/1 note will be created as a result/),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    // The MockChain charges no fee.
    await expect(
      dialog.getByText("This transaction will not pay any fees"),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Submit" }).click();
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("3. inspect the transaction and its output note", async () => {
    await panel.openLink("opening it", /\/transactions\/0x[0-9a-f]+$/);
    await expect(
      page.getByRole("row").filter({ hasText: "p2id" }).filter({
        hasText: "100 MDN",
      }),
    ).toBeVisible();
    await panel.openLink("note ID", /\/notes\/0x[0-9a-f]+$/);
    // The note page renders once the next state sync stores the output note.
    await expect(
      page.getByRole("row", { name: /Target Account ID/ }),
    ).toContainText("(Wallet B)", { timeout: MOCK_TIMEOUT });
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("4. consume the MDN note with Wallet B", async () => {
    await openWallet("Wallet B");
    await expect(
      page.getByRole("row").filter({ hasText: "(Wallet A)" }).filter({
        hasText: "100 MDN",
      }),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await page.getByRole("button", { name: "Consume all notes" }).click();
    const dialog = page.getByRole("dialog", { name: /consume transaction$/ });
    await expect(
      dialog.getByText(/1 note will be consumed as a result/),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await dialog.getByRole("button", { name: "Submit" }).click();
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expect
      .poll(() => mdnBalance(page), { timeout: MOCK_TIMEOUT })
      .toBe(100);
    await expect(page.getByRole("row", { name: /^Nonce/ })).toHaveText(
      /^Nonce\s*1$/,
    );
  });

  await test.step("5. Wallet B holds the transferred MDN", async () => {
    await expect(
      panel.root.getByRole("link", { name: "Wallet B" }),
    ).toBeVisible();
    await expect(panel.nextTutorialButton).toBeVisible();
  });
});
