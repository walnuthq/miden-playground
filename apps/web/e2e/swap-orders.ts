import { rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  createWallet,
  MOCK_CHAIN_BADGE,
  MOCK_SUBMIT,
  MOCK_TIMEOUT,
  openAccount,
} from "./mock-chain";
import { goToPage } from "./projects-menu";
import { openSynced } from "./projects-menu";
import { act, settled, submitDialog } from "./settled";

// Swap orders on a MockChain sandbox (spec/dex-tutorial.md): two 6-decimal
// faucets, MDN Faucet and GLD Faucet, and three wallets, Wallet A holding
// 1,000 MDN, Wallet B 1,000 GLD, Wallet C nothing.

// The dropdown button under a dialog's field label (the dropdowns aren't
// linked to their labels).
export const fieldButton = (dialog: Locator, label: string) =>
  dialog
    .getByText(label, { exact: true })
    .locator("xpath=following::button[1]");

// The open account's balance of the token whose faucet is `faucet`: the last
// cell of its assets row, which reads "<symbol> (<faucet name>) … <amount>".
export const assetAmount = (page: Page, faucet: string) =>
  page
    .getByRole("row")
    .filter({ hasText: `(${faucet})` })
    .getByRole("cell")
    .last();

export const expectBalances = async (
  page: Page,
  account: string,
  balances: Record<string, string>,
) => {
  await openAccount(page, account);
  for (const [faucet, amount] of Object.entries(balances)) {
    await expect(assetAmount(page, faucet)).toHaveText(amount, {
      timeout: MOCK_TIMEOUT,
    });
  }
};

const createFaucet = async (page: Page, name: string, symbol: string) => {
  await goToPage(page, "Accounts");
  await page.getByRole("button", { name: "Create new account" }).click();
  await page
    .getByRole("menuitem", { name: "Create new fungible faucet" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Create Fungible Faucet" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Token symbol").fill(symbol);
  await dialog.getByLabel("Decimals").fill("6");
  await submitDialog(dialog, "Create", MOCK_SUBMIT);
};

// The Create Transaction dialog at its preview step.
export const transactionPreview = (page: Page) =>
  page.getByRole("dialog", { name: /^Preview / });

// Runs `open`, which brings the Create Transaction dialog to its preview
// (Preview at the configure step, an order's Cancel order), and waits for
// it. A failed execution shows an error toast and fails at once.
export const openPreview = async (
  page: Page,
  what: string,
  open: () => Promise<unknown>,
) => {
  const preview = transactionPreview(page);
  const submit = preview.getByRole("button", { name: "Submit" });
  await act(page, what, open, () => submit.isVisible(), MOCK_SUBMIT);
  return preview;
};

// Previews the open Create Transaction dialog's configure step, then submits.
export const previewAndSubmit = async (page: Page, dialogName: RegExp) => {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await openPreview(page, "the transaction's preview", () =>
    dialog.getByRole("button", { name: "Preview" }).click(),
  );
  await submitTransactionPreview(page);
};

// Submits the Create Transaction dialog's preview, once it shows.
export const submitTransactionPreview = async (page: Page) => {
  const preview = transactionPreview(page);
  await settled(
    page,
    "the transaction's preview",
    () => preview.getByRole("button", { name: "Submit" }).isVisible(),
    { timeout: MOCK_TIMEOUT },
  );
  await submitDialog(preview, "Submit", MOCK_SUBMIT);
};

const mint = async (
  page: Page,
  {
    faucet,
    wallet,
    amount,
  }: { faucet: string; wallet: string; amount: string },
) => {
  await openAccount(page, faucet);
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: "New mint transaction" }).click();
  const dialog = page.getByRole("dialog", { name: /mint transaction$/ });
  await dialog.getByRole("button", { name: "Select account" }).click();
  await page.getByRole("menuitemradio", { name: wallet }).click();
  await dialog.getByRole("spinbutton", { name: "Amount" }).fill(amount);
  await previewAndSubmit(page, /mint transaction$/);
};

// "Consume all notes" on the account's page: the preview lists `count` notes.
export const consumeAllNotes = async (
  page: Page,
  account: string,
  count: number,
) => {
  await openAccount(page, account);
  await page.getByRole("button", { name: "Consume all notes" }).click();
  const dialog = page.getByRole("dialog", { name: /consume transaction$/ });
  await expect(
    dialog.getByText(new RegExp(`^${count} notes? will be consumed`)),
  ).toBeVisible({ timeout: MOCK_TIMEOUT });
  await submitTransactionPreview(page);
};

// The start-up state above, built through the UI.
const setUpSwapAccounts = async (page: Page) => {
  await createFaucet(page, "MDN Faucet", "MDN");
  await createFaucet(page, "GLD Faucet", "GLD");
  for (const name of ["Wallet A", "Wallet B", "Wallet C"]) {
    await goToPage(page, "Accounts");
    await createWallet(page, name);
  }
  await mint(page, {
    faucet: "MDN Faucet",
    wallet: "Wallet A",
    amount: "1000",
  });
  await mint(page, {
    faucet: "GLD Faucet",
    wallet: "Wallet B",
    amount: "1000",
  });
  for (const wallet of ["Wallet A", "Wallet B"]) {
    await openAccount(page, wallet);
    // Listed once the app's sync loop has stored the note.
    await expect(
      page.getByRole("button", { name: "Consume all notes" }),
    ).toBeEnabled({
      timeout: MOCK_TIMEOUT,
    });
    await consumeAllNotes(page, wallet, 1);
  }
  await expectBalances(page, "Wallet A", { "MDN Faucet": "1,000" });
  await expectBalances(page, "Wallet B", { "GLD Faucet": "1,000" });
};

const openSandbox = (page: Page) =>
  openSynced(page, "/accounts", MOCK_CHAIN_BADGE);

// Opens the app on the start-up state above. The UI takes 15 s to build it, more
// on a phone, so the first test of a run saves it (the app's local storage, the
// client's store and its chain) and the next ones start from it, on any engine.
// Two tests that start together both build it. It's kept in the run's output
// folder, which each run empties as it starts (but in Playwright's UI mode:
// restart that after a change to the app's stored state).
export const openSwapAccounts = async (page: Page) => {
  const context = page.context();
  const saved = path.join(test.info().project.outputDir, "swap-accounts.json");
  const isSaved = await stat(saved).then(
    () => true,
    () => false,
  );
  const partial = `${saved}.${test.info().testId}`;
  if (isSaved) {
    await context.setStorageState(saved);
  } else {
    await openSandbox(page);
    await setUpSwapAccounts(page);
    // Saved with the app closed, so that no sync is writing.
    await page.goto("about:blank");
    const state = await context.storageState({ indexedDB: true });
    await writeFile(partial, JSON.stringify(state));
    // As the next tests will find it.
    await context.setStorageState(partial);
  }
  await openSandbox(page);
  await expectBalances(page, "Wallet A", { "MDN Faucet": "1,000" });
  await expectBalances(page, "Wallet B", { "GLD Faucet": "1,000" });
  if (!isSaved) {
    // It works. Renamed into place: another test never reads half a file.
    await rename(partial, saved);
  }
};

// "New swap order" from the account's transaction menu.
export const openSwapOrderForm = async (page: Page, account: string) => {
  await openAccount(page, account);
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: "New swap order" }).click();
  return page.getByRole("dialog", { name: "Configure swap transaction" });
};

export const placeOrder = async (
  page: Page,
  {
    account,
    offered,
    offeredAmount,
    requested,
    requestedAmount,
  }: {
    account: string;
    offered: string;
    offeredAmount: string;
    requested: string;
    requestedAmount: string;
  },
) => {
  const dialog = await openSwapOrderForm(page, account);
  await fieldButton(dialog, "Offered asset").click();
  await page
    .getByRole("menuitemradio", { name: new RegExp(`^${offered}`) })
    .click();
  await dialog.getByLabel("Offered amount").fill(offeredAmount);
  await fieldButton(dialog, "Requested asset").click();
  await page
    .getByRole("menuitemradio", { name: requested, exact: true })
    .click();
  await dialog.getByLabel("Requested amount").fill(requestedAmount);
  await previewAndSubmit(page, /^Configure swap transaction$/);
};

// The note page of the account's open order: its row on the Notes page reads
// the built-in script's name, and isn't consumed.
export const openOrderNote = async (page: Page) => {
  await goToPage(page, "Notes");
  const row = page
    .getByRole("row")
    .filter({ hasText: "pswap" })
    .filter({ hasNotText: /consumed/i });
  await expect(row).toHaveCount(1, { timeout: MOCK_TIMEOUT });
  // The ID cell: the Script cell links to the script.
  await row.getByRole("cell").first().click();
  await expect(page).toHaveURL(/\/notes\/0x[0-9a-f]+$/);
};

// The order's status line, under its decoded storage.
export const orderStatus = (page: Page) =>
  page.getByTestId("swap-order-status");

// Follows the status line to the order's current note.
export const openCurrentNote = async (page: Page) => {
  await page.getByRole("link", { name: "current note" }).click();
  await expect(page.getByRole("row", { name: /^Fill round/ })).toBeVisible();
};

export const openFillForm = async (page: Page) => {
  await page.getByRole("button", { name: "Fill order" }).click();
  return page.getByRole("dialog", { name: "Configure fill transaction" });
};

export const pickFiller = async (page: Page, account: string) => {
  const dialog = page.getByRole("dialog", {
    name: "Configure fill transaction",
  });
  await fieldButton(dialog, "Filling account").click();
  await page.getByRole("menuitemradio", { name: account, exact: true }).click();
};

export const fillOrder = async (
  page: Page,
  {
    account,
    amount,
    summary,
  }: { account: string; amount: string; summary: string },
) => {
  const dialog = await openFillForm(page);
  await pickFiller(page, account);
  await dialog.getByLabel(/^Amount/).fill(amount);
  await expect(dialog.getByTestId("fill-order-summary")).toHaveText(summary);
  await previewAndSubmit(page, /^Configure fill transaction$/);
};

export const cancelOrder = async (page: Page) => {
  await openPreview(page, "Cancel order's preview", () =>
    page.getByRole("button", { name: "Cancel order" }).click(),
  );
  await submitTransactionPreview(page);
};

// The note page of an open order of `creator` offering `offers` ("100 MDN"),
// among `count` open orders: each row is opened until its page names them
// (the Notes table shows no assets, and hides its Sender on a phone).
export const openOrderNoteOf = async (
  page: Page,
  {
    creator,
    offers,
    count,
  }: { creator: string; offers: string; count: number },
) => {
  await goToPage(page, "Notes");
  const rows = page
    .getByRole("row")
    .filter({ hasText: "pswap" })
    .filter({ hasNotText: /consumed/i });
  await expect(rows).toHaveCount(count, { timeout: MOCK_TIMEOUT });
  for (let index = 0; index < count; index++) {
    await rows.nth(index).getByRole("cell").first().click();
    await expect(page).toHaveURL(/\/notes\/0x[0-9a-f]+$/);
    const creatorRow = page.getByRole("row", { name: /^Creator/ });
    await expect(creatorRow).toBeVisible();
    const offersRow = page.getByRole("row", { name: /^Offers/ });
    if (
      (await creatorRow.textContent())?.includes(creator) &&
      (await offersRow.textContent())?.includes(offers)
    ) {
      return;
    }
    await goToPage(page, "Notes");
    await expect(rows).toHaveCount(count);
  }
  throw new Error(`No open order of ${creator} offers ${offers}.`);
};

// The Create Transaction dialog at a match's configure step.
const matchForm = (page: Page) =>
  page.getByRole("dialog", { name: "Configure match transaction" });

export const openMatchForm = async (page: Page) => {
  await page.getByRole("button", { name: "Match orders" }).click();
  return matchForm(page);
};

export const pickCounterpart = async (page: Page, label: string) => {
  await fieldButton(matchForm(page), "Other order").click();
  await page.getByRole("menuitemradio", { name: label, exact: true }).click();
};

export const pickExecutor = async (page: Page, account: string) => {
  await fieldButton(matchForm(page), "Executing account").click();
  await page.getByRole("menuitemradio", { name: account, exact: true }).click();
};

// "Match orders" on the open order's note page: the other order (its label,
// "25 GLD for 100 MDN · Wallet B"), the executing account, and the lines of
// what each creator receives. The preview consumes both orders and creates
// `created` notes: a payback per order, and a remainder when one is left.
export const matchOrders = async (
  page: Page,
  {
    counterpart,
    account,
    summary,
    created,
  }: {
    counterpart: string;
    account: string;
    summary: string[];
    created: number;
  },
) => {
  const dialog = await openMatchForm(page);
  await pickCounterpart(page, counterpart);
  await pickExecutor(page, account);
  await expect(
    dialog.getByTestId("match-orders-summary").locator("p"),
  ).toHaveText([
    ...summary,
    `${account} pays nothing and receives nothing: each order fills the other.`,
  ]);
  const preview = await openPreview(page, "the match's preview", () =>
    dialog.getByRole("button", { name: "Preview" }).click(),
  );
  await expect(preview).toHaveAccessibleName("Preview match transaction");
  await expect(preview.getByText(/^2 notes will be consumed/)).toBeVisible();
  await expect(
    preview.getByText(new RegExp(`^${created} notes will be created`)),
  ).toBeVisible();
  await submitTransactionPreview(page);
};
