import { expect, test } from "@playwright/test";
import { expectMockChainBadge } from "../mock-chain";
import {
  fieldButton,
  openFillForm,
  openMatchForm,
  openOrderNote,
  openOrderNoteOf,
  openSwapOrderForm,
  orderStatus,
  placeOrder,
  setUpSwapAccounts,
} from "../swap-orders";
import { logBrowserErrors, TRANSACTION_TIMEOUT } from "../tutorial";
import {
  expectNoHorizontalOverflow,
  expectWithinDialog,
  expectWithinWidth,
} from "./layout";

// spec/dex-tutorial.md, PRs B and C: the swap form, an order's note page, the
// fill dialog and the match dialog fit a phone, down to 320 px. The order id
// (up to 20 digits) and the creator's address are the long values.
test("mobile: swap orders fit the screen", async ({ page }) => {
  test.setTimeout(10 * 60_000);
  logBrowserErrors(page);
  // From the home page's card: the switcher is in the sidebar sheet here.
  await page.goto("/");
  const create = page.getByRole("button", {
    name: "Create new MockChain sandbox",
  });
  await expect(create).toBeEnabled({ timeout: TRANSACTION_TIMEOUT });
  await create.click();
  await expect(page).toHaveURL(/\/accounts$/, { timeout: TRANSACTION_TIMEOUT });
  await expectMockChainBadge(page);
  await expect(page.getByText("No results.")).toBeVisible({
    timeout: TRANSACTION_TIMEOUT,
  });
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
    await dialog.getByRole("button", { name: "Preview" }).click();
    const preview = page.getByRole("dialog", {
      name: "Preview fill transaction",
    });
    const submit = preview.getByRole("button", { name: "Submit" });
    await expect(submit).toBeVisible({ timeout: 60_000 });
    await expectWithinDialog(submit, preview);
    await expectNoHorizontalOverflow(page);
    await page.keyboard.press("Escape");
    await expect(preview).toBeHidden();
  });

  await test.step("the match dialog and its preview fit", async () => {
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "25",
      requested: "MDN",
      requestedAmount: "100",
    });
    await openOrderNoteOf(page, {
      creator: "Wallet A",
      offers: "100 MDN",
      count: 2,
    });
    await expectWithinWidth(page.getByRole("button", { name: "Match orders" }));
    await expectNoHorizontalOverflow(page);
    const dialog = await openMatchForm(page);
    await expect(fieldButton(dialog, "Other order")).toHaveText(
      "25 GLD for 100 MDN · Wallet B",
    );
    for (const label of ["Other order", "Executing account"]) {
      await expectWithinDialog(fieldButton(dialog, label), dialog);
    }
    await expectWithinDialog(
      dialog.getByTestId("match-orders-summary"),
      dialog,
    );
    await expectNoHorizontalOverflow(page);
    await fieldButton(dialog, "Other order").click();
    await expectWithinWidth(page.getByRole("menuitemradio").first());
    await expectNoHorizontalOverflow(page);
    await page.keyboard.press("Escape");
    await dialog.getByRole("button", { name: "Preview" }).click();
    const preview = page.getByRole("dialog", {
      name: "Preview match transaction",
    });
    const submit = preview.getByRole("button", { name: "Submit" });
    await expect(submit).toBeVisible({ timeout: 60_000 });
    await expectWithinDialog(submit, preview);
    await expectNoHorizontalOverflow(page);
  });
});
