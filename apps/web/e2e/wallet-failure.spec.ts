import { expect, type Page } from "@playwright/test";
import { test } from "./bread";
import {
  importAccount,
  startExample,
  TESTNET_COUNTER_ADDRESS,
} from "./example";
import { ActionFailed, settled } from "./settled";
import { pickAccount, selectOption } from "./tutorial";

// Bread Wallet answers a request as soon as it has queued the transaction: what
// happens to it next is only known by asking again. Its answers are replaced
// here, as nothing makes it fail on demand.

// Creates a note with Bread, whose `waitForTransaction` then answers `error`.
const createNoteAnswered = async (page: Page, error: string) => {
  await page.evaluate((error) => {
    const { midenWallet } = window as unknown as {
      midenWallet: Record<string, unknown>;
    };
    midenWallet.requestTransaction = async () => ({ transactionId: "queued" });
    midenWallet.waitForTransaction = async (id: string) => ({
      errorMessage: `${id}: ${error}`,
    });
  }, error);
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByRole("menuitem", { name: "Create note" }).click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Create Note" });
  await pickAccount(dialog, "Recipient");
  await selectOption(page, "Script", "increment-note");
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toBeHidden();
};

const toast = (page: Page, title: string) =>
  page.getByRole("listitem").filter({ hasText: title });

// Whether `settled` has gone through the toast: it marks each error toast it
// reads. It then either failed, or went on waiting for this.
const readBySettled = (page: Page, title: string) => () =>
  toast(page, title).and(page.locator("[data-e2e-read]")).isVisible();

test("a transaction that fails in Bread Wallet after its approval is reported", async ({
  page,
  bread,
}) => {
  // For its note script.
  await startExample(page);
  await importAccount(page, "Recipient", TESTNET_COUNTER_ADDRESS);
  await bread.connect(page);
  await page.getByRole("link", { name: "Notes", exact: true }).click();

  // The transaction may have landed: the step's own signal says whether.
  await test.step("an unknown outcome doesn't fail the step", async () => {
    const title = "Bread Wallet couldn't confirm the transaction.";
    await createNoteAnswered(page, "no confirmation in time");
    await expect(toast(page, title)).toContainText(
      "queued: no confirmation in time",
    );
    await settled(page, "the toast to be read", readBySettled(page, title));
  });

  await test.step("a transaction Bread didn't send fails it", async () => {
    const title = "Bread Wallet didn't send the transaction.";
    await createNoteAnswered(page, "nothing was sent");
    await expect(toast(page, title)).toContainText("queued: nothing was sent");
    const error = await settled(
      page,
      "the toast to be read",
      readBySettled(page, title),
    ).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(ActionFailed);
    expect((error as ActionFailed).message).toContain(title);
  });
});
