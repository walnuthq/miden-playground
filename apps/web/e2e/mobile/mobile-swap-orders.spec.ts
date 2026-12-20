import { expect } from "@playwright/test";
import { MOCK_CHAIN_BADGE } from "../mock-chain";
import { test } from "../mock-chain-start";
import { openSynced } from "../projects-menu";
import {
  fieldButton,
  openFillForm,
  openOrderNote,
  openPreview,
  openSwapOrderForm,
  orderStatus,
  placeOrder,
  setUpSwapAccounts,
} from "../swap-orders";
import { logBrowserErrors } from "../tutorial";
import {
  expectNoHorizontalOverflow,
  expectWithinDialog,
  expectWithinWidth,
} from "./layout";

// spec/dex-tutorial.md, PR B: the swap form, an order's note page and the fill
// dialog fit a phone, down to 320 px. The order id (up to 20 digits) and the
// creator's address are the long values.
test("mobile: swap orders fit the screen", async ({ page }) => {
  logBrowserErrors(page);
  // The empty sandbox the test starts on: no counter packages needed.
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await setUpSwapAccounts(page);

  await test.step("the swap form fits", async () => {
    const dialog = await openSwapOrderForm(page, "Wallet A");
    for (const label of ["Offered asset", "Requested asset"]) {
      await expectWithinDialog(fieldButton(dialog, label), dialog);
    }
    for (const label of ["Offered amount", "Requested amount"]) {
      await expectWithinDialog(dialog.getByLabel(label), dialog);
    }
    await expectWithinDialog(
      dialog.getByRole("button", { name: "Preview" }),
      dialog,
    );
    await expectNoHorizontalOverflow(page);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  await test.step("the order's note page fits", async () => {
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await openOrderNote(page);
    await expect(orderStatus(page)).toHaveText("Open: 100 MDN for 25 GLD");
    for (const row of ["Creator", "Order ID", "Payback note type"]) {
      await expectWithinWidth(
        page.getByRole("row", { name: new RegExp(`^${row}`) }),
      );
    }
    for (const name of ["Fill order", "Cancel order"]) {
      await expectWithinWidth(page.getByRole("button", { name }));
    }
    await expectNoHorizontalOverflow(page);
  });

  await test.step("the fill dialog and its preview fit", async () => {
    const dialog = await openFillForm(page);
    await dialog.getByLabel(/^Amount/).fill("10");
    await expectWithinDialog(dialog.getByTestId("fill-order-summary"), dialog);
    await expectWithinDialog(fieldButton(dialog, "Filling account"), dialog);
    await expectNoHorizontalOverflow(page);
    const preview = await openPreview(page, "the fill's preview", () =>
      dialog.getByRole("button", { name: "Preview" }).click(),
    );
    await expectWithinDialog(
      preview.getByRole("button", { name: "Submit" }),
      preview,
    );
    await expectNoHorizontalOverflow(page);
  });
});
