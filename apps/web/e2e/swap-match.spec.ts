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
  openAccount,
  openMatchForm,
  openOrderNote,
  openOrderNoteOf,
  orderStatus,
  placeOrder,
  setUpSwapAccounts,
} from "./swap-orders";
import { logBrowserErrors } from "./tutorial";

// spec/dex-tutorial.md, PR C: matching two swap orders (PSWAP notes) on the
// MockChain sandbox the test starts on, after creating two faucets and three
// wallets through the UI (e2e/swap-orders.ts). Apart from swap-orders.spec.ts
// so that two workers share the four tests.

const MDN = "MDN Faucet";
const GLD = "GLD Faucet";

// Two opposite orders matched by a third wallet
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
    // 30 GLD for 100 MDN: another price, and the app offers exact matches
    // only.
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

// An order consumed a moment ago isn't offered to a match; then two
// remainders matched, after a reload and from a saved project.
test("swap orders: a consumed order leaves Match orders; remainders matched after a reload and a saved project", async ({
  page,
}) => {
  logBrowserErrors(page);
  // The empty sandbox the test starts on: no counter packages needed.
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await setUpSwapAccounts(page);

  await test.step("an order consumed a moment ago isn't offered to a match", async () => {
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    // Two orders on the other side, at the same price.
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "25",
      requested: "MDN",
      requestedAmount: "100",
    });
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "10",
      requested: "MDN",
      requestedAmount: "40",
    });
    const theOther = "10 GLD for 40 MDN · Wallet B";
    await openOrderNoteOf(page, {
      creator: "Wallet A",
      offers: "100 MDN",
      count: 3,
    });
    let dialog = await openMatchForm(page);
    await fieldButton(dialog, "Other order").click();
    // In the notes list's order, which isn't the orders'.
    await expect(page.getByRole("menuitemradio")).toHaveCount(2);
    for (const label of ["25 GLD for 100 MDN · Wallet B", theOther]) {
      await expect(
        page.getByRole("menuitemradio", { name: label, exact: true }),
      ).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    // A hidden tab stops the app's sync (network-badge.tsx), and with it the
    // notes list, which marks an order consumed a sync after its cancel: the
    // three orders' rows stay unconsumed (`count: 3`) while the cancelled
    // ones go from Match orders all the same (`spentNoteIds`).
    await setTabHidden(page, true);
    await openOrderNoteOf(page, {
      creator: "Wallet B",
      offers: "25 GLD",
      count: 3,
    });
    await cancelOrder(page);
    await openOrderNoteOf(page, {
      creator: "Wallet A",
      offers: "100 MDN",
      count: 3,
    });
    dialog = await openMatchForm(page);
    await fieldButton(dialog, "Other order").click();
    await expect(page.getByRole("menuitemradio")).toHaveText([theOther]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await openOrderNoteOf(page, {
      creator: "Wallet B",
      offers: "10 GLD",
      count: 3,
    });
    await cancelOrder(page);
    await openOrderNoteOf(page, {
      creator: "Wallet A",
      offers: "100 MDN",
      count: 3,
    });
    await expect(
      page.getByRole("button", { name: "Fill order" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Match orders" }),
    ).toHaveCount(0);
    await setTabHidden(page, false);
    await expectBalances(page, "Wallet B", { [GLD]: "1,000" });
  });

  await test.step("Wallet B fills 10 GLD: 60 MDN for 15 GLD left", async () => {
    await openOrderNote(page);
    await fillOrder(page, {
      account: "Wallet B",
      amount: "10",
      summary:
        "You pay 10 GLD and receive 40 MDN; 60 MDN for 15 GLD stays open.",
    });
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
