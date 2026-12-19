import { expect, type Page } from "@playwright/test";
import {
  clientPanics,
  expectMockChainBadge,
  MOCK_ACCOUNT_URL,
  MOCK_SUBMIT,
  MOCK_TIMEOUT,
  syncDuringImports,
  syncsDuringImports,
  watchImports,
} from "./mock-chain";
import { test } from "./mock-chain-start";
import { openSubmenu } from "./projects-menu";
import { submitDialog } from "./settled";
import {
  expectBalances,
  fillOrder,
  openAccount,
  openOrderNote,
  placeOrder,
} from "./swap-orders";
import {
  expectStep,
  logBrowserErrors,
  nextStep,
  startTutorial,
  tutorialPanel,
} from "./tutorial";

// A MockChain tutorial's start-up accounts (tutorial 1's MDN Faucet; tutorial
// 2's faucet, Wallet A holding 1,000 MDN and Wallet B; tutorial 15's two
// faucets and Wallets A, B and C) are built when it
// opens, in a second or so: too little to hit by timing. These tests hold the
// setup in the middle, where one of its blocks is proven but the chain isn't
// saved yet, and reload or leave there. A switch waits for the setup
// (lib/utils/workspace-guard.ts); a reload cuts it, and it picks up where it
// stopped.

const TUTORIAL = "Create and fund a wallet";
const TUTORIAL_ID = "create-and-fund-wallet";
const TRANSFER = "Transfer assets between wallets";
const TRANSFER_ID = "transfer-assets-between-wallets";
const OTHER = "Upgrade a contract";
const SWAP = "Trade assets with swap orders";
const SWAP_ID = "swap-assets";

// The blocks of tutorial 15's setup, in order. Saves 1 to 5 are tutorial 2's
// (its faucet, Wallet A's commit, mint and consume): the cases below hold the
// ones only tutorial 15 has.
const SWAP_SAVES = [
  "the MDN Faucet's commit",
  "the GLD Faucet's commit",
  "Wallet A's commit",
  "Wallet A's mint",
  "Wallet A's consume",
  "Wallet B's commit",
  "Wallet B's mint",
  "Wallet B's consume",
  "Wallet C's commit",
];
const SWAP_HELD_SAVES = [2, 6, 7, 8, 9];

// The blocks of tutorial 2's setup, in order: each is a save of the chain.
const TRANSFER_SAVES = [
  "the faucet's commit",
  "Wallet A's commit",
  "the mint",
  "the consume",
];

declare global {
  interface Window {
    setupHeld?: boolean;
    setupBlocked?: boolean;
    releaseSetup?: () => void;
  }
}

// Holds the `save`th save of the chain (from 1) made once the tutorial's
// state is the persisted one: those are the setup's, a block each (the
// switch's own save comes before). A write transaction kept open on the
// chain's database makes that save wait behind it, until
// `window.releaseSetup()`. Once per tab: after a reload the setup runs free.
const holdSetup = (page: Page, tutorialId: string, save = 1) =>
  page.addInitScript(
    ({ heldTutorialId, heldSave }) => {
      if (sessionStorage.getItem("setupHeld")) {
        return;
      }
      // Opens the write transaction, then flags the save that waits behind it.
      const hold = () => {
        const open = indexedDB.open("PlaygroundMockChain");
        open.onsuccess = () => {
          const database = open.result;
          const transaction = database.transaction("chain", "readwrite");
          const store = transaction.objectStore("chain");
          let released = false;
          window.releaseSetup = () => {
            released = true;
          };
          // A transaction lives as long as it has requests.
          const spin = () => {
            if (!released) {
              store.count().onsuccess = spin;
            }
          };
          spin();
          transaction.oncomplete = () => database.close();
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...args) {
            if (this.name === "chain") {
              window.setupBlocked = true;
              IDBObjectStore.prototype.put = put;
            }
            return put.apply(this, args);
          };
          window.setupHeld = true;
        };
      };
      const timer = setInterval(() => {
        let tutorialId = "";
        try {
          tutorialId = JSON.parse(
            localStorage.getItem("state") ?? "{}",
          ).tutorialId;
        } catch {
          return;
        }
        if (tutorialId !== heldTutorialId) {
          return;
        }
        clearInterval(timer);
        sessionStorage.setItem("setupHeld", "1");
        if (heldSave === 1) {
          hold();
          return;
        }
        // Lets the saves before it through: the transaction is opened once
        // the one right before has asked for its write, and queues behind it.
        let saves = 0;
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          const request = put.apply(this, args);
          if (this.name === "chain" && ++saves === heldSave - 1) {
            IDBObjectStore.prototype.put = put;
            hold();
          }
          return request;
        };
      }, 5);
    },
    { heldTutorialId: tutorialId, heldSave: save },
  );

const accountRows = (page: Page, name: string) =>
  page.getByRole("row", { name: new RegExp(name) });

const faucetRows = (page: Page) => accountRows(page, "MDN Faucet");

const expectSetupHeld = (page: Page) =>
  page.waitForFunction(() => window.setupBlocked === true, null, {
    timeout: MOCK_TIMEOUT,
  });

// Starts tutorial 1 and waits for its setup to be stuck on its save.
const startHeldTutorial = async (page: Page) => {
  await holdSetup(page, TUTORIAL_ID);
  await startTutorial(page, TUTORIAL);
  await expectMockChainBadge(page);
  await expectSetupHeld(page);
  await expect(faucetRows(page)).toHaveCount(0);
};

// Starts tutorial 2 and waits for its setup to be stuck on its `save`th save.
const startHeldTransfer = async (page: Page, save: number) => {
  await holdSetup(page, TRANSFER_ID, save);
  await startTutorial(page, TRANSFER);
  await expectMockChainBadge(page);
  await expectSetupHeld(page);
  // Wallet B comes last: the setup isn't over.
  await expect(accountRows(page, "Wallet B")).toHaveCount(0);
  await expect(tutorialPanel(page).nextStepButton).toBeDisabled();
};

// Tutorial 2 as it should be whatever happened to its setup: one of each
// account, Wallet A holding the 1,000 MDN of one mint, Wallet B new, and a
// store and a chain that agree, shown by a send that goes through and a note
// Wallet B consumes.
const expectTransferWorks = async (page: Page) => {
  const panel = tutorialPanel(page);
  const assetRow = page.getByRole("row").filter({ hasText: "MDN Faucet" });
  const expectAccounts = async () => {
    await page.goto("/accounts");
    await expect(accountRows(page, "Wallet B")).toHaveCount(1, {
      timeout: MOCK_TIMEOUT,
    });
    await expect(accountRows(page, "Wallet A")).toHaveCount(1);
    await expect(faucetRows(page)).toHaveCount(1);
  };
  await expectAccounts();
  await panel.openLink("Wallet B", MOCK_ACCOUNT_URL);
  await expect(page.getByRole("row", { name: /^Nonce/ })).toHaveText(
    /^Nonce\s*0$/,
  );
  await panel.openLink("Wallet A", MOCK_ACCOUNT_URL);
  await expect(assetRow.getByRole("cell").last()).toHaveText("1,000", {
    timeout: MOCK_TIMEOUT,
  });
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: "New send transaction" }).click();
  const send = page.getByRole("dialog", { name: /send transaction$/ });
  await send.getByPlaceholder("Select an account").click();
  await page.getByRole("option", { name: /Wallet B/ }).click();
  await send.getByRole("button", { name: "Select asset" }).click();
  await page.getByRole("menuitemradio", { name: /MDN/ }).click();
  await send.getByRole("spinbutton", { name: "Amount" }).fill("100");
  await send.getByRole("button", { name: "Preview" }).click();
  await expect(send.getByText("will be created as a result")).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await send.getByRole("button", { name: "Submit" }).click();
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  await panel.openLink("Wallet B", MOCK_ACCOUNT_URL);
  await page.getByRole("button", { name: "Consume all notes" }).click();
  const consume = page.getByRole("dialog", { name: /consume transaction$/ });
  await expect(
    consume.getByText(/1 note will be consumed as a result/),
  ).toBeVisible({ timeout: MOCK_TIMEOUT });
  await consume.getByRole("button", { name: "Submit" }).click();
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  await expect(assetRow.getByRole("cell").last()).toHaveText("100", {
    timeout: MOCK_TIMEOUT,
  });
  // Still one of each: nothing built a second account meanwhile.
  await expectAccounts();
};

// Starts, or resumes, a tutorial from the switcher: without a page load.
const switchToTutorial = async (page: Page, title: string) => {
  const menu = await openSubmenu(page, "Tutorials");
  await menu.getByRole("menuitem", { name: title }).click();
};

// The tutorial as it should be whatever happened to its setup: one MDN
// Faucet, and a store and a chain that agree, shown by a mint that goes
// through and a note the wallet consumes.
const expectTutorialWorks = async (page: Page) => {
  const panel = tutorialPanel(page);
  await expect(faucetRows(page)).toHaveCount(1, { timeout: MOCK_TIMEOUT });
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Create new wallet" }).click();
  const wallet = page.getByRole("dialog", { name: "Create Wallet" });
  await submitDialog(wallet, "Create", MOCK_SUBMIT);
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  await panel.openLink("faucet page", MOCK_ACCOUNT_URL);
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: "New mint transaction" }).click();
  const mint = page.getByRole("dialog", { name: /mint transaction$/ });
  await mint.getByRole("button", { name: "Select account" }).click();
  await page.getByRole("menuitemradio", { name: "Wallet A" }).click();
  await mint.getByRole("spinbutton", { name: "Amount" }).fill("100");
  await mint.getByRole("button", { name: "Preview" }).click();
  await expect(mint.getByText("will be created as a result")).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await mint.getByRole("button", { name: "Submit" }).click();
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  await panel.openLink("Click here", /\/notes\/0x[0-9a-f]+$/);
  await page
    .getByRole("button", { name: "Consume note with Wallet A" })
    .click();
  const submit = page.getByRole("button", { name: "Submit" });
  await expect(submit).toBeVisible({ timeout: MOCK_TIMEOUT });
  await submit.click();
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  // Still one: nothing built a second faucet meanwhile.
  await page.goto("/accounts");
  await expect(faucetRows(page)).toHaveCount(1, { timeout: MOCK_TIMEOUT });
};

test("a reload during a tutorial's setup builds its accounts again", async ({
  page,
}) => {
  logBrowserErrors(page);
  await startHeldTutorial(page);
  await page.reload();
  await expectMockChainBadge(page);
  await expectStep(page, 1);
  await expectTutorialWorks(page);
});

test("a switch during a tutorial's setup waits for it", async ({ page }) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startHeldTutorial(page);

  await test.step("leave for another MockChain tutorial: the switch waits", async () => {
    await switchToTutorial(page, OTHER);
    // Nothing moves while the setup runs: leaving saves the tutorial, and
    // its store isn't dumped, nor cleared, under the setup.
    await page.waitForTimeout(1_000);
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(panel.root.getByText(TUTORIAL)).toBeVisible();
    await page.evaluate(() => window.releaseSetup?.());
    await expect(panel.root.getByText(OTHER)).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await expectMockChainBadge(page);
    await expect(page.getByText("Failed to initialize")).toHaveCount(0);
  });

  await test.step("resume tutorial 1: one faucet, on a chain that works", async () => {
    await switchToTutorial(page, TUTORIAL);
    await expect(panel.root.getByText(TUTORIAL)).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await expect(page).toHaveURL(/\/accounts$/);
    await expectStep(page, 1);
    await expectTutorialWorks(page);
  });
});

// The store is imported first, then its chain replaces the client's: a sync
// between the two read a store ahead of the chain, which panics the client.
test("a sync while a tutorial is resumed doesn't crash the MockChain", async ({
  page,
}) => {
  logBrowserErrors(page);
  const panics = clientPanics(page);
  const panel = tutorialPanel(page);
  await watchImports(page);
  await startTutorial(page, TUTORIAL);
  await expectMockChainBadge(page);
  await expect(faucetRows(page)).toHaveCount(1, { timeout: MOCK_TIMEOUT });
  await switchToTutorial(page, OTHER);
  await expect(panel.root.getByText(OTHER)).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await expectMockChainBadge(page);
  await syncDuringImports(page);
  await switchToTutorial(page, TUTORIAL);
  await expect(panel.root.getByText(TUTORIAL)).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await expectMockChainBadge(page);
  expect(await syncsDuringImports(page)).toBeGreaterThan(0);
  await expectTutorialWorks(page);
  expect(panics).toEqual([]);
});

for (const [index, block] of TRANSFER_SAVES.entries()) {
  test(`tutorial 2: a reload during ${block} picks the setup up`, async ({
    page,
  }) => {
    logBrowserErrors(page);
    await startHeldTransfer(page, index + 1);
    await page.reload();
    await expectMockChainBadge(page);
    await expectStep(page, 1);
    await expectTransferWorks(page);
  });
}

test("tutorial 2: a switch during the setup waits for it", async ({ page }) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  // Held at the mint: Wallet A is in the app state, without its tokens.
  await startHeldTransfer(page, 3);

  await test.step("leave for another MockChain tutorial: the switch waits", async () => {
    await switchToTutorial(page, OTHER);
    await page.waitForTimeout(1_000);
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(panel.root.getByText(TRANSFER)).toBeVisible();
    await page.evaluate(() => window.releaseSetup?.());
    await expect(panel.root.getByText(OTHER)).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await expectMockChainBadge(page);
    await expect(page.getByText("Failed to initialize")).toHaveCount(0);
  });

  await test.step("resume tutorial 2: its three accounts, on a chain that works", async () => {
    await switchToTutorial(page, TRANSFER);
    await expect(panel.root.getByText(TRANSFER)).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await expectMockChainBadge(page);
    await expectStep(page, 1);
    await expectTransferWorks(page);
  });
});

// Starts tutorial 15 and waits for its setup to be stuck on its `save`th
// save.
const startHeldSwap = async (page: Page, save: number) => {
  await holdSetup(page, SWAP_ID, save);
  await startTutorial(page, SWAP);
  await expectMockChainBadge(page);
  await expectSetupHeld(page);
  // Wallet C comes last: the setup isn't over.
  await expect(accountRows(page, "Wallet C")).toHaveCount(0);
  await expect(tutorialPanel(page).nextStepButton).toBeDisabled();
};

// Tutorial 15 as it should be whatever happened to its setup: one of each
// account, Wallet A holding 1,000 MDN, Wallet B 1,000 GLD, Wallet C committed
// and empty, and a store and a chain that agree, shown by an order of Wallet
// B that Wallet A fills.
const expectSwapWorks = async (page: Page) => {
  const expectAccounts = async () => {
    await page.goto("/accounts");
    await expect(accountRows(page, "Wallet C")).toHaveCount(1, {
      timeout: MOCK_TIMEOUT,
    });
    for (const name of ["Wallet A", "Wallet B", "MDN Faucet", "GLD Faucet"]) {
      await expect(accountRows(page, name)).toHaveCount(1);
    }
  };
  await expectAccounts();
  await nextStep(page, { timeout: MOCK_TIMEOUT });
  await expectBalances(page, "Wallet A", { "MDN Faucet": "1,000" });
  await expectBalances(page, "Wallet B", { "GLD Faucet": "1,000" });
  await openAccount(page, "Wallet C");
  await expect(page.getByRole("row", { name: /^Nonce/ })).toHaveText(
    /^Nonce\s*1$/,
  );
  await placeOrder(page, {
    account: "Wallet B",
    offered: "GLD",
    offeredAmount: "10",
    requested: "MDN",
    requestedAmount: "40",
  });
  await openOrderNote(page);
  await fillOrder(page, {
    account: "Wallet A",
    amount: "20",
    summary: "You pay 20 MDN and receive 5 GLD; 5 GLD for 20 MDN stays open.",
  });
  await expectBalances(page, "Wallet A", {
    "MDN Faucet": "980",
    "GLD Faucet": "5",
  });
  // Still one of each: nothing built a second account meanwhile.
  await expectAccounts();
};

for (const save of SWAP_HELD_SAVES) {
  test(`tutorial 15: a reload during ${SWAP_SAVES[save - 1]} picks the setup up`, async ({
    page,
  }) => {
    logBrowserErrors(page);
    await startHeldSwap(page, save);
    await page.reload();
    await expectMockChainBadge(page);
    await expectStep(page, 1);
    await expectSwapWorks(page);
  });
}

test("tutorial 15: a switch during the setup waits for it", async ({
  page,
}) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  // Held at Wallet B's mint: Wallet B is in the app state, without its tokens.
  await startHeldSwap(page, 7);

  await test.step("leave for another MockChain tutorial: the switch waits", async () => {
    await switchToTutorial(page, OTHER);
    await page.waitForTimeout(1_000);
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(panel.root.getByText(SWAP)).toBeVisible();
    await page.evaluate(() => window.releaseSetup?.());
    await expect(panel.root.getByText(OTHER)).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await expectMockChainBadge(page);
    await expect(page.getByText("Failed to initialize")).toHaveCount(0);
  });

  await test.step("resume tutorial 15: its five accounts, on a chain that works", async () => {
    await switchToTutorial(page, SWAP);
    await expect(panel.root.getByText(SWAP)).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await expectMockChainBadge(page);
    await expectStep(page, 1);
    await expectSwapWorks(page);
  });
});
