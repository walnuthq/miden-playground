import { expect } from "@playwright/test";
import { test } from "./bread";
import {
  importAccount,
  startExample,
  TESTNET_COUNTER_ADDRESS,
} from "./example";
import { pickAccount, selectOption } from "./tutorial";

// Bread Wallet answers a request as soon as it has queued the transaction: what
// happens to it next is only known by asking again. Its answers are replaced
// here, as nothing makes it fail on demand.
test("a transaction that fails in Bread Wallet after its approval is reported", async ({
  page,
  bread,
}) => {
  // For its note script.
  await startExample(page);
  await importAccount(page, "Recipient", TESTNET_COUNTER_ADDRESS);
  await bread.connect(page);
  await page.getByRole("link", { name: "Notes", exact: true }).click();
  await page.evaluate(() => {
    const { midenWallet } = window as unknown as {
      midenWallet: Record<string, unknown>;
    };
    midenWallet.requestTransaction = async () => ({ transactionId: "queued" });
    midenWallet.waitForTransaction = async (id: string) => ({
      errorMessage: `${id}: nothing was sent`,
    });
  });
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByRole("menuitem", { name: "Create note" }).click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Create Note" });
  await pickAccount(dialog, "Recipient");
  await selectOption(page, "Script", "increment-note");
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: "Bread Wallet didn't complete the transaction." }),
  ).toContainText("queued: nothing was sent");
});
