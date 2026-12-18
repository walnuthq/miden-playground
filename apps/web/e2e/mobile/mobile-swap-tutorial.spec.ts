import { expect, type Page, test } from "@playwright/test";
import { expectMockChainBadge, MOCK_TIMEOUT } from "../mock-chain";
import {
  cancelOrder,
  consumeAllNotes,
  fillOrder,
  matchOrders,
  openOrderNote,
  openOrderNoteOf,
  orderStatus,
  placeOrder,
} from "../swap-orders";
import {
  logBrowserErrors,
  nextStep,
  startTutorial,
  tutorialPanel,
} from "../tutorial";
import {
  closePanel,
  expectNoHorizontalOverflow,
  expectPanelFits,
  openPanel,
} from "./layout";

// Tutorial 15 on a phone (spec/dex-tutorial.md, PR D), down to 320 px
// (mobile-small): every page it visits and the panel's steps fit the screen.
// The swap, fill and match dialogs are checked by mobile-swap-orders.spec.ts;
// the desktop spec covers leaving and resuming the tutorial.
// On a phone toasts show at the top, over the header's sidebar toggle, and a
// toast under the mouse stays (Playwright's mouse rests where it last
// clicked): moved away from them, they expire.
const leaveToasts = (page: Page) => page.mouse.move(1, 300);

test("mobile: tutorial 15, trade assets with swap orders", async ({ page }) => {
  test.setTimeout(10 * 60_000);
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startTutorial(page, "Trade assets with swap orders");
  // The tutorial starts from Testnet: the switch to its chain is over once
  // the badge names it.
  await expectMockChainBadge(page);
  await expectPanelFits(page);

  await test.step("1. the five accounts", async () => {
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });

  await test.step("2. place an order", async () => {
    await closePanel(page, 2);
    await leaveToasts(page);
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await expectNoHorizontalOverflow(page);
    await openPanel(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    // The script quotes scroll inside their blocks.
    await expectPanelFits(page);
  });

  await test.step("3. read the order", async () => {
    await closePanel(page, 3);
    await leaveToasts(page);
    await openOrderNote(page);
    await expectNoHorizontalOverflow(page);
    await openPanel(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });

  await test.step("4. fill part of it", async () => {
    await closePanel(page, 4);
    await leaveToasts(page);
    await fillOrder(page, {
      account: "Wallet B",
      amount: "10",
      summary:
        "You pay 10 GLD and receive 40 MDN; 60 MDN for 15 GLD stays open.",
    });
    await expectNoHorizontalOverflow(page);
    await openPanel(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });

  await test.step("5. collect the payback", async () => {
    await closePanel(page, 5);
    await leaveToasts(page);
    await consumeAllNotes(page, "Wallet A", 1);
    await expectNoHorizontalOverflow(page);
    await openPanel(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });

  await test.step("6. cancel the remainder", async () => {
    await closePanel(page, 6);
    await leaveToasts(page);
    await openOrderNote(page);
    await expect(page.getByRole("row", { name: /^Fill round/ })).toContainText(
      "1",
    );
    await expectNoHorizontalOverflow(page);
    await cancelOrder(page);
    await openPanel(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });

  await test.step("7. two opposite orders", async () => {
    await closePanel(page, 7);
    await leaveToasts(page);
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await leaveToasts(page);
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "25",
      requested: "MDN",
      requestedAmount: "100",
    });
    await openPanel(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectPanelFits(page);
  });

  await test.step("8. match them, then the ending", async () => {
    await closePanel(page, 8);
    await leaveToasts(page);
    await openOrderNoteOf(page, {
      creator: "Wallet A",
      offers: "100 MDN",
      count: 2,
    });
    await expectNoHorizontalOverflow(page);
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
    await expectNoHorizontalOverflow(page);
    const bar = page.getByRole("button", { name: "Open tutorial" });
    if (await bar.isVisible()) {
      await bar.click();
    }
    await expect(
      panel.root.getByRole("button", { name: "Back to tutorials list" }),
    ).toBeEnabled({ timeout: MOCK_TIMEOUT });
    await expect(panel.root.getByText("This tutorial left out:")).toBeVisible();
    await expectPanelFits(page);
  });
});
