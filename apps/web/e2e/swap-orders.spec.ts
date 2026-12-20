import { expect } from "@playwright/test";
import {
  MOCK_CHAIN_BADGE,
  MOCK_TIMEOUT,
  newMockChainSandbox,
} from "./mock-chain";
import { test } from "./mock-chain-start";
import { setTabHidden } from "./node-health";
import { clickProjectsItem, openSynced, switcher } from "./projects-menu";
import {
  assetAmount,
  cancelOrder,
  consumeAllNotes,
  expectBalances,
  fieldButton,
  fillOrder,
  matchOrders,
  goToPage,
  openAccount,
  openCurrentNote,
  openFillForm,
  openMatchForm,
  openOrderNote,
  openOrderNoteOf,
  openPreview,
  openSwapOrderForm,
  orderStatus,
  pickFiller,
  placeOrder,
  setUpSwapAccounts,
} from "./swap-orders";
import { logBrowserErrors } from "./tutorial";

// spec/dex-tutorial.md, PR B: place, fill and cancel swap orders (the standard
// PSWAP note) on a MockChain sandbox, the spike's worked example ("Spike
// findings, 2") in 6-decimal tokens.

const MDN = "MDN Faucet";
const GLD = "GLD Faucet";

test("swap orders: place, fill part, collect the payback, cancel the rest", async ({
  page,
}) => {
  logBrowserErrors(page);
  // The empty sandbox the test starts on: no counter packages needed.
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await test.step("set up two faucets and three wallets", async () => {
    await setUpSwapAccounts(page);
  });

  await test.step("the swap form refuses what it can't place", async () => {
    const dialog = await openSwapOrderForm(page, "Wallet A");
    await fieldButton(dialog, "Offered asset").click();
    await page.getByRole("menuitemradio", { name: /^MDN/ }).click();
    await dialog.getByLabel("Offered amount").fill("1000.5");
    await fieldButton(dialog, "Requested asset").click();
    // The offered asset isn't offered as the requested one.
    await expect(
      page.getByRole("menuitemradio", { name: "MDN", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("menuitemradio", { name: "GLD", exact: true }).click();
    await dialog.getByLabel("Requested amount").fill("25");
    await expect(dialog.getByRole("alert")).toHaveText(
      "The account holds only 1,000 MDN.",
    );
    await dialog.getByLabel("Offered amount").fill("0");
    await expect(dialog.getByRole("alert")).toHaveText(
      "The offered amount must be above 0.",
    );
    await dialog.getByRole("button", { name: "Preview" }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  await test.step("Wallet A places 100 MDN for 25 GLD", async () => {
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await expectBalances(page, "Wallet A", { [MDN]: "900" });
  });

  await test.step("the order's note page reads it", async () => {
    await openOrderNote(page);
    await expect(page.getByRole("row", { name: /^Creator/ })).toContainText(
      "Wallet A",
    );
    await expect(page.getByRole("row", { name: /^Offers/ })).toContainText(
      "100 MDN",
    );
    await expect(page.getByRole("row", { name: /^Asks for/ })).toContainText(
      "25 GLD",
    );
    await expect(page.getByRole("row", { name: /^Order ID/ })).toContainText(
      /\d+/,
    );
    await expect(orderStatus(page)).toHaveText("Open: 100 MDN for 25 GLD");
    await expect(
      page.getByRole("button", { name: "Fill order" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Cancel order" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Consume note/ }),
    ).toHaveCount(0);
  });

  await test.step("the consume dialog doesn't list the order", async () => {
    await openAccount(page, "Wallet B");
    await page.getByRole("button", { name: "Create new transaction" }).click();
    await page
      .getByRole("menuitem", { name: "New consume transaction" })
      .click();
    const dialog = page.getByRole("dialog", { name: /consume transaction$/ });
    await dialog.getByRole("combobox").click();
    await expect(page.getByText("No consumable notes found.")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  await test.step("the fill dialog refuses too much", async () => {
    await openOrderNote(page);
    const dialog = await openFillForm(page);
    // Wallet B, which holds the requested asset, is picked first.
    await expect(fieldButton(dialog, "Filling account")).toHaveText("Wallet B");
    await dialog.getByLabel(/^Amount/).fill("25.5");
    await expect(dialog.getByRole("alert")).toHaveText(
      "This order asks for 25 GLD at most.",
    );
    await pickFiller(page, "Wallet C");
    await dialog.getByLabel(/^Amount/).fill("10");
    await expect(dialog.getByRole("alert")).toHaveText(
      "The account holds only 0 GLD.",
    );
    await dialog.getByRole("button", { name: "Preview" }).click();
    await expect(dialog).toBeVisible();
    // The creator can't fill its own order.
    await fieldButton(dialog, "Filling account").click();
    await expect(
      page.getByRole("menuitemradio", { name: "Wallet A" }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  await test.step("Wallet B fills 10 GLD: 40 MDN for it, 60 for 15 left", async () => {
    // Back from the preview finds the form as it was left.
    const dialog = await openFillForm(page);
    await dialog.getByLabel(/^Amount/).fill("10");
    const preview = await openPreview(page, "the fill's preview", () =>
      dialog.getByRole("button", { name: "Preview" }).click(),
    );
    await expect(preview).toHaveAccessibleName("Preview fill transaction");
    await preview.getByRole("button", { name: "Back" }).click();
    await expect(dialog.getByLabel(/^Amount/)).toHaveValue("10");
    await expect(fieldButton(dialog, "Filling account")).toHaveText("Wallet B");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    // A hidden tab stops the app's sync (network-badge.tsx), and with it the
    // notes list, which marks the order consumed a sync after the fill. The
    // order's actions go at once all the same: they go by the transaction
    // (`spentNoteIds`).
    await setTabHidden(page, true);
    await fillOrder(page, {
      account: "Wallet B",
      amount: "10",
      summary:
        "You pay 10 GLD and receive 40 MDN; 60 MDN for 15 GLD stays open.",
    });
    await expect(page.getByRole("button", { name: "Fill order" })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: "Cancel order" }),
    ).toHaveCount(0);
    await goToPage(page, "Notes", /\/notes$/);
    const orders = page.getByRole("row").filter({ hasText: "pswap" });
    await expect(orders).toHaveCount(1);
    await expect(orders).toContainText("Committed");
    await page.goBack();
    await setTabHidden(page, false);
    await expect(orderStatus(page)).toHaveText(
      "Open: 60 MDN for 15 GLD (current note)",
      { timeout: MOCK_TIMEOUT },
    );
    await expectBalances(page, "Wallet B", { [MDN]: "40", [GLD]: "990" });
    await expectBalances(page, "Wallet A", { [MDN]: "900" });
  });

  await test.step("Consume all notes takes the payback and leaves the remainder open", async () => {
    await consumeAllNotes(page, "Wallet A", 1);
    await expectBalances(page, "Wallet A", { [MDN]: "900", [GLD]: "10" });
    await openOrderNote(page);
    await expect(page.getByRole("row", { name: /^Fill round/ })).toContainText(
      "1",
    );
    await expect(orderStatus(page)).toHaveText("Open: 60 MDN for 15 GLD");
  });

  await test.step("Wallet A cancels the remainder: 60 MDN back", async () => {
    await cancelOrder(page);
    await expect(orderStatus(page)).toHaveText(/^Cancelled/, {
      timeout: MOCK_TIMEOUT,
    });
    await expectBalances(page, "Wallet A", { [MDN]: "960", [GLD]: "10" });
    await expectBalances(page, "Wallet B", { [MDN]: "40", [GLD]: "990" });
  });
});

test("swap orders: an open order survives a reload and a saved project", async ({
  page,
}) => {
  logBrowserErrors(page);
  // The empty sandbox the test starts on: no counter packages needed.
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await setUpSwapAccounts(page);

  await test.step("a fractional fill: 10.5 GLD against 100 MDN for 25 GLD", async () => {
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await openOrderNote(page);
    await fillOrder(page, {
      account: "Wallet B",
      amount: "10.5",
      summary:
        "You pay 10.5 GLD and receive 42 MDN; 58 MDN for 14.5 GLD stays open.",
    });
    await expect(orderStatus(page)).toHaveText(
      "Open: 58 MDN for 14.5 GLD (current note)",
      { timeout: MOCK_TIMEOUT },
    );
    await expectBalances(page, "Wallet B", { [MDN]: "42", [GLD]: "989.5" });
  });

  await test.step("after a reload the remainder can still be filled", async () => {
    await openSynced(page, page.url(), MOCK_CHAIN_BADGE);
    await openOrderNote(page);
    await expect(orderStatus(page)).toHaveText("Open: 58 MDN for 14.5 GLD");
    // 4.5 of 14.5 on 58: exactly 18 MDN.
    await fillOrder(page, {
      account: "Wallet B",
      amount: "4.5",
      summary:
        "You pay 4.5 GLD and receive 18 MDN; 40 MDN for 10 GLD stays open.",
    });
    await expect(orderStatus(page)).toHaveText(
      "Open: 40 MDN for 10 GLD (current note)",
      { timeout: MOCK_TIMEOUT },
    );
    await expectBalances(page, "Wallet B", { [MDN]: "60", [GLD]: "985" });
  });

  await test.step("saved, left for a new sandbox, reopened: still open", async () => {
    await clickProjectsItem(page, "Save");
    const save = page.getByRole("dialog", { name: /^Save Project/ });
    await save.getByLabel("Name").fill("Swap orders");
    await save.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Project saved.").last()).toBeVisible();
    await expect(switcher(page)).toContainText("Swap orders");
    await newMockChainSandbox(page);
    await clickProjectsItem(page, "Swap orders MockChain");
    await expect(switcher(page)).toContainText("Swap orders", {
      timeout: MOCK_TIMEOUT,
    });
    await expectBalances(page, "Wallet B", { [MDN]: "60", [GLD]: "985" });
    await openOrderNote(page);
    await expect(orderStatus(page)).toHaveText("Open: 40 MDN for 10 GLD");
  });

  await test.step("then filled again and cancelled", async () => {
    await fillOrder(page, {
      account: "Wallet B",
      amount: "2.5",
      summary:
        "You pay 2.5 GLD and receive 10 MDN; 30 MDN for 7.5 GLD stays open.",
    });
    await expect(orderStatus(page)).toHaveText(
      "Open: 30 MDN for 7.5 GLD (current note)",
      { timeout: MOCK_TIMEOUT },
    );
    await openCurrentNote(page);
    await cancelOrder(page);
    await expect(orderStatus(page)).toHaveText(/^Cancelled/, {
      timeout: MOCK_TIMEOUT,
    });
    await expectBalances(page, "Wallet A", { [MDN]: "930" });
    await expectBalances(page, "Wallet B", { [MDN]: "70", [GLD]: "982.5" });
  });
});

// spec/dex-tutorial.md, PR C: two opposite orders matched by a third wallet
// ("Spike findings, 3"), in 6-decimal tokens.
test("swap orders: match two orders through a third wallet", async ({
  page,
}) => {
  logBrowserErrors(page);
  // The empty sandbox the test starts on: no counter packages needed.
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await setUpSwapAccounts(page);

  await test.step("an order with nothing on the other side has no Match orders", async () => {
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await openOrderNote(page);
    await expect(
      page.getByRole("button", { name: "Fill order" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Match orders" }),
    ).toHaveCount(0);
  });

  await test.step("an order at another price isn't offered", async () => {
    // 30 GLD for 100 MDN: 5 GLD would be left with no owner.
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "30",
      requested: "MDN",
      requestedAmount: "100",
    });
    await openOrderNoteOf(page, {
      creator: "Wallet A",
      offers: "100 MDN",
      count: 2,
    });
    await expect(
      page.getByRole("button", { name: "Fill order" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Match orders" }),
    ).toHaveCount(0);
  });

  await test.step("equal orders: Wallet C matches them, neither creator is offered", async () => {
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "25",
      requested: "MDN",
      requestedAmount: "100",
    });
    await expectBalances(page, "Wallet B", { [GLD]: "945" });
    await openOrderNoteOf(page, {
      creator: "Wallet A",
      offers: "100 MDN",
      count: 3,
    });
    const dialog = await openMatchForm(page);
    await expect(fieldButton(dialog, "Other order")).toHaveText(
      "25 GLD for 100 MDN · Wallet B",
    );
    // Only the order at the same price.
    await fieldButton(dialog, "Other order").click();
    await expect(page.getByRole("menuitemradio")).toHaveText([
      "25 GLD for 100 MDN · Wallet B",
    ]);
    await page.keyboard.press("Escape");
    await expect(fieldButton(dialog, "Executing account")).toHaveText(
      "Wallet C",
    );
    // Neither creator can execute the match.
    await fieldButton(dialog, "Executing account").click();
    await expect(page.getByRole("menuitemradio")).toHaveText(["Wallet C"]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await matchOrders(page, {
      counterpart: "25 GLD for 100 MDN · Wallet B",
      account: "Wallet C",
      summary: [
        "Wallet A receives 25 GLD; the order is filled.",
        "Wallet B receives 100 MDN; the order is filled.",
      ],
      created: 2,
    });
    await expect(orderStatus(page)).toHaveText(/^Filled/, {
      timeout: MOCK_TIMEOUT,
    });
    await expect(
      page.getByRole("button", { name: "Match orders" }),
    ).toHaveCount(0);
  });

  await test.step("each creator collects; Wallet C's vault doesn't change", async () => {
    await consumeAllNotes(page, "Wallet A", 1);
    await consumeAllNotes(page, "Wallet B", 1);
    await expectBalances(page, "Wallet A", { [MDN]: "900", [GLD]: "25" });
    await expectBalances(page, "Wallet B", { [MDN]: "100", [GLD]: "945" });
    await openAccount(page, "Wallet C");
    await expect(assetAmount(page, MDN)).toHaveCount(0);
    await expect(assetAmount(page, GLD)).toHaveCount(0);
  });

  await test.step("unequal orders: matched from the smaller, the larger stays open", async () => {
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "10",
      requested: "MDN",
      requestedAmount: "40",
    });
    await expectBalances(page, "Wallet A", { [MDN]: "800", [GLD]: "25" });
    await expectBalances(page, "Wallet B", { [MDN]: "100", [GLD]: "935" });
    // Wallet B's 30 GLD order is still open, on the same side as this one.
    await openOrderNoteOf(page, {
      creator: "Wallet B",
      offers: "10 GLD",
      count: 3,
    });
    await matchOrders(page, {
      counterpart: "100 MDN for 25 GLD · Wallet A",
      account: "Wallet C",
      summary: [
        "Wallet B receives 40 MDN; the order is filled.",
        "Wallet A receives 10 GLD; 60 MDN for 15 GLD stays open.",
      ],
      created: 3,
    });
    await expect(orderStatus(page)).toHaveText(/^Filled/, {
      timeout: MOCK_TIMEOUT,
    });
    await openOrderNoteOf(page, {
      creator: "Wallet A",
      offers: "60 MDN",
      count: 2,
    });
    await expect(page.getByRole("row", { name: /^Asks for/ })).toContainText(
      "15 GLD",
    );
    await expect(orderStatus(page)).toHaveText("Open: 60 MDN for 15 GLD");
    await consumeAllNotes(page, "Wallet A", 1);
    await consumeAllNotes(page, "Wallet B", 1);
    await expectBalances(page, "Wallet A", { [MDN]: "800", [GLD]: "35" });
    await expectBalances(page, "Wallet B", { [MDN]: "140", [GLD]: "935" });
    await openAccount(page, "Wallet C");
    await expect(assetAmount(page, MDN)).toHaveCount(0);
    await expect(assetAmount(page, GLD)).toHaveCount(0);
  });
});

// Two remainders matched, after a reload and from a saved project; and an
// order's actions go the moment it's consumed, not a sync later.
test("swap orders: remainders matched after a reload and a saved project", async ({
  page,
}) => {
  logBrowserErrors(page);
  // The empty sandbox the test starts on: no counter packages needed.
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await setUpSwapAccounts(page);

  await test.step("a filled order offers nothing more, at once", async () => {
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await openOrderNote(page);
    await fillOrder(page, {
      account: "Wallet B",
      amount: "10",
      summary:
        "You pay 10 GLD and receive 40 MDN; 60 MDN for 15 GLD stays open.",
    });
    // The notes list marks the note consumed a sync later (seconds): a
    // click in between would act on a consumed order.
    await expect(page.getByRole("button", { name: "Fill order" })).toBeHidden({
      timeout: 1000,
    });
    await expect(page.getByRole("button", { name: "Cancel order" })).toBeHidden(
      { timeout: 1000 },
    );
  });

  await test.step("the other side, filled in part by Wallet A", async () => {
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "25",
      requested: "MDN",
      requestedAmount: "100",
    });
    await openOrderNoteOf(page, {
      creator: "Wallet B",
      offers: "25 GLD",
      count: 2,
    });
    // Wallet A is the creator of the other order, not of this one.
    await fillOrder(page, {
      account: "Wallet A",
      amount: "40",
      summary:
        "You pay 40 MDN and receive 10 GLD; 15 GLD for 60 MDN stays open.",
    });
    await expectBalances(page, "Wallet A", { [MDN]: "860", [GLD]: "10" });
  });

  await test.step("reloaded, saved, left and reopened: both remainders are open", async () => {
    await openSynced(page, page.url(), MOCK_CHAIN_BADGE);
    await clickProjectsItem(page, "Save");
    const save = page.getByRole("dialog", { name: /^Save Project/ });
    await save.getByLabel("Name").fill("Remainders");
    await save.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Project saved.").last()).toBeVisible();
    await newMockChainSandbox(page);
    await clickProjectsItem(page, "Remainders MockChain");
    await expect(switcher(page)).toContainText("Remainders", {
      timeout: MOCK_TIMEOUT,
    });
  });

  await test.step("Wallet C matches the two remainders", async () => {
    await openOrderNoteOf(page, {
      creator: "Wallet A",
      offers: "60 MDN",
      count: 2,
    });
    await expect(page.getByRole("row", { name: /^Fill round/ })).toContainText(
      "1",
    );
    await matchOrders(page, {
      counterpart: "15 GLD for 60 MDN · Wallet B",
      account: "Wallet C",
      summary: [
        "Wallet A receives 15 GLD; the order is filled.",
        "Wallet B receives 60 MDN; the order is filled.",
      ],
      created: 2,
    });
    await expect(orderStatus(page)).toHaveText(/^Filled/, {
      timeout: MOCK_TIMEOUT,
    });
  });

  await test.step("each creator collects two paybacks; Wallet C holds nothing", async () => {
    await consumeAllNotes(page, "Wallet A", 2);
    await consumeAllNotes(page, "Wallet B", 2);
    await expectBalances(page, "Wallet A", { [MDN]: "860", [GLD]: "35" });
    await expectBalances(page, "Wallet B", { [MDN]: "140", [GLD]: "965" });
    await openAccount(page, "Wallet C");
    await expect(assetAmount(page, MDN)).toHaveCount(0);
    await expect(assetAmount(page, GLD)).toHaveCount(0);
  });
});
