import type { Locator, Page } from "@playwright/test";
import { type Bread, expect, test } from "./bread";
import { breadUsdcxBalance } from "./bread-wallet";
import { componentRow, launchExample } from "./example";
import { act, ActionFailed, settled, submitDialog } from "./settled";
import {
  logBrowserErrors,
  pickAccount,
  selectOption,
  TRANSACTION_TIMEOUT,
} from "./tutorial";

// The deposit note is created by a new Bread Wallet (see ./bread.ts), funded
// from its "Fund your wallet" prompt while the bank is deployed, then consumed
// by the bank (No Auth, so without signing).
const newTransaction = async (page: Page, type: "consume" | "custom") => {
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: `New ${type} transaction` }).click();
  return page
    .getByRole("dialog")
    .filter({ hasText: `Configure ${type} transaction` });
};

const submit = async (page: Page) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Preview" }).click();
  const submitButton = dialog.getByRole("button", { name: "Submit" });
  await settled(page, "the preview", () => submitButton.isVisible());
  await submitDialog(dialog, "Submit");
};

// Storage slots are shown once the account is synced: open the Components
// tab again until the slot holds the expected value.
const expectStorageSlot = async (page: Page, name: string, value: RegExp) => {
  await expect(async () => {
    await page.getByRole("tab", { name: "Information" }).click();
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(componentRow(page, name)).toHaveText(value, {
      timeout: 10_000,
    });
  }).toPass({ timeout: TRANSACTION_TIMEOUT });
};

// The bank's balances map (apps/api/examples/miden-bank/bank-account): its
// row ends with its only entry's value, or with the entries' header when it
// has none.
const BALANCES = "bank_account::balances";

// The note transport, and its request that sends a private note.
const TRANSPORT = /transport\.miden\.io/;
const SEND = /\/SendNote/;

// The bank's consumable notes made with `script`, once committed. Not all its
// notes: the bank is public, and anyone on testnet can send it one.
const bankNotes = (page: Page, script: string) =>
  page
    .getByRole("row")
    .filter({ has: page.getByRole("button", { name: "Open menu" }) })
    .filter({ has: page.getByRole("link", { name: script, exact: true }) });

// The short ID of the bank's note made with `script`: the button of its row.
const bankNoteId = (page: Page, script: string) =>
  bankNotes(page, script).getByRole("button", { name: /^0x/ });

// The USDCX in the bank's vault, on its Information tab.
const bankVault = async (page: Page) =>
  Number(
    await page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: "USDCX", exact: true }) })
      .getByRole("cell")
      .last()
      .innerText(),
  );

// The app's toast when Bread says that nothing was sent: creating the note
// again can't make two.
const NOTHING_SENT = "Bread Wallet didn't send the transaction.";

// Creates a note for the bank with Bread, whose dialog `fill` completes, and
// waits on the bank's page until it's listed. Bread proves and submits after
// its approval, so it can still fail then, which the app reports with a toast.
// `spent` holds the short IDs of the notes the bank consumed: one listed again
// fails the test, rather than passing for the new note.
const createBankNote = (
  page: Page,
  bread: Bread,
  bankUrl: string,
  script: string,
  spent: string[],
  fill: (dialog: Locator) => Promise<void>,
) =>
  act(
    page,
    "the note to reach the bank",
    async () => {
      await page.goto("/notes");
      await page.getByRole("button", { name: "Add note" }).click();
      await page.getByRole("menuitem", { name: "Create note" }).click();
      const dialog = page
        .getByRole("dialog")
        .filter({ hasText: "Create Note" });
      await pickAccount(dialog, "Bank Account");
      await selectOption(page, "Script", script);
      await fill(dialog);
      const request = await bread.approve(
        () =>
          dialog.getByRole("button", { name: "Create", exact: true }).click(),
        { timeout: TRANSACTION_TIMEOUT },
      );
      expect(request).toContain("Confirm Transaction");
      await settled(page, "the note to be created", () => dialog.isHidden());
      // From the sidebar: a page load would lose the toast.
      await page
        .locator(`a[href="${new URL(bankUrl).pathname}"]`)
        .first()
        .click();
      await expect(page).toHaveURL(bankUrl);
    },
    async () => {
      const ids = await bankNoteId(page, script).allInnerTexts();
      const again = ids.find((id) => spent.includes(id));
      if (again) {
        throw new ActionFailed(`the consumed note ${again} is listed again`);
      }
      return ids.length === 1;
    },
    { retryIf: (error) => error.includes(NOTHING_SENT) },
  );

// The dialog reads the account's consumable notes once, as it opens: the
// page can list a note before the client finds it consumable. Open it again
// until the note is offered. Ends once the note is no longer listed, with its
// short ID.
const consumeNote = async (page: Page, script: string) => {
  // Which the dialog's options end with.
  const id = await bankNoteId(page, script).innerText();
  await expect(async () => {
    const open = page
      .getByRole("dialog")
      .filter({ hasText: "Configure consume transaction" });
    if (await open.isVisible()) {
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(open).toBeHidden();
    }
    const dialog = await newTransaction(page, "consume");
    await dialog.getByRole("combobox").click();
    await page
      .getByRole("option")
      .filter({ hasText: id })
      .click({ timeout: 10_000 });
    await expect(dialog.getByRole("combobox")).toHaveText("1 note selected");
  }).toPass({ timeout: TRANSACTION_TIMEOUT });
  await submit(page);
  await expect(bankNotes(page, script)).toHaveCount(0, {
    timeout: TRANSACTION_TIMEOUT,
  });
  return id;
};

test("example: miden bank deposit and withdrawal", async ({ page, bread }) => {
  logBrowserErrors(page);
  const funded = bread.fund();
  let bankUrl = "";
  let ownFunds = 0;
  const spent: string[] = [];

  await test.step("launch the example", async () => {
    await launchExample(page, {
      title: "Miden Bank",
      accountName: "Bank Account",
    });
    bankUrl = page.url();
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(componentRow(page, "initialize")).toBeVisible();
    await expectStorageSlot(page, "bank_account::initialized", /0$/);
  });

  await test.step("initialize the bank", async () => {
    // Deposits are refused until the bank is initialized.
    await newTransaction(page, "custom");
    await selectOption(page, "Transaction script", "init-tx-script");
    await submit(page);
    await expectStorageSlot(page, "bank_account::initialized", /1$/);
    await page.getByRole("tab", { name: "Information" }).click();
    ownFunds = await bankVault(page);
    expect(ownFunds).toBeGreaterThan(0);
  });

  await test.step("deposit 1 USDCX with a deposit note", async () => {
    await funded;
    await bread.connect(page);
    await createBankNote(
      page,
      bread,
      bankUrl,
      "deposit-note",
      spent,
      async (dialog) => {
        await dialog.getByRole("button", { name: "Add note assets" }).click();
        await dialog.getByRole("button", { name: "Select asset" }).click();
        await page.getByRole("menuitemradio", { name: "USDCX" }).click();
        await dialog.getByLabel("Amount").fill("1");
      },
    );
  });

  await test.step("consume the deposit note with the bank", async () => {
    spent.push(await consumeNote(page, "deposit-note"));
    // Balances are in base units: USDCX has 6 decimals.
    await expectStorageSlot(page, BALANCES, /1000000$/);
  });

  // What the Playground asks the note transport, to tell a note sent from
  // the fetches of every sync.
  const transportRequests: string[] = [];
  page.on("request", (request) => {
    if (TRANSPORT.test(request.url())) {
      transportRequests.push(new URL(request.url()).pathname);
    }
  });

  // Bread consumes the notes it receives by itself: its balance is read
  // before the bank pays, to see it go up by what the bank paid.
  // "private, resent": the note's first delivery fails, and the toast's
  // Resend delivers it.
  const withdraw = async (
    amount: number,
    payment: "public" | "private" | "private, resent",
    balances: RegExp,
  ) => {
    await test.step(`ask for ${amount} USDCX with a withdraw request note`, async () => {
      const fill = async (dialog: Locator) => {
        // The note's storage, typed by the example's schema: the asset's
        // faucet, the amount in base units, and the type of the note the bank
        // pays in.
        await dialog.getByRole("button", { name: "Select account" }).click();
        await page.getByRole("menuitemradio", { name: "USDCx Faucet" }).click();
        await dialog.getByLabel("Amount").fill(String(amount * 1_000_000));
        await dialog
          .getByLabel("NoteType (0 PRIVATE, 1 PUBLIC)")
          .fill(payment === "public" ? "1" : "0");
      };
      await createBankNote(
        page,
        bread,
        bankUrl,
        "withdraw-request-note",
        spent,
        fill,
      );
    });

    await test.step(`the bank pays it back in a P2ID note (${payment})`, async () => {
      const before = await breadUsdcxBalance(bread.walletPage);
      expect(before).not.toBeNull();
      const sent = () => transportRequests.filter((path) => SEND.test(path));
      const sentBefore = sent().length;
      if (payment === "private, resent") {
        await page.route(TRANSPORT, (route) =>
          SEND.test(route.request().url()) ? route.abort() : route.continue(),
        );
      }
      spent.push(await consumeNote(page, "withdraw-request-note"));
      await expectStorageSlot(page, BALANCES, balances);
      const undelivered = page
        .getByRole("listitem")
        .filter({ hasText: "A private note wasn't delivered." });
      if (payment === "private, resent") {
        // The transaction went through, and the note is only in this
        // browser's store: the toast stays, and sends it again.
        await expect(undelivered).toBeVisible();
        await page.unroute(TRANSPORT);
        await undelivered.getByRole("button", { name: "Resend" }).click();
        await expect(page.getByText("Private note delivered.")).toBeVisible();
      }
      // A public note is found on chain. A private one reaches Bread through
      // the note transport, where the Playground sends it once the bank's
      // transaction is committed.
      await expect
        .poll(async () => (await breadUsdcxBalance(bread.walletPage)) ?? 0, {
          message: "Bread's USDCX balance doesn't go up by the withdrawal",
          timeout: TRANSACTION_TIMEOUT,
        })
        .toBeGreaterThan((before ?? 0) + amount - 0.01);
      await expect(undelivered).toHaveCount(0);
      expect(sent().length > sentBefore).toBe(payment !== "public");
    });
  };

  await withdraw(0.5, "public", /500000$/);
  await withdraw(0.25, "private", /250000$/);
  // A zero balance is no entry: the map is empty again.
  await withdraw(0.25, "private, resent", /KeyValue$/);

  await test.step("the bank's vault holds its own funds again", async () => {
    // The deposit left in the P2ID notes: what remains is what the bank was
    // deployed with, which pays its transactions' fees.
    await page.getByRole("tab", { name: "Information" }).click();
    await expect.poll(() => bankVault(page)).toBeLessThanOrEqual(ownFunds);
    expect(await bankVault(page)).toBeGreaterThan(ownFunds - 0.01);
  });
});
