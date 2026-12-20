import { expect, type Page } from "@playwright/test";
import { expectMockChainBadge, MOCK_TIMEOUT } from "./mock-chain";
import { test } from "./mock-chain-start";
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
import {
  accountRows,
  expectSetupHeld,
  expectSyncHeldBack,
  holdSetup,
  switchToTutorial,
} from "./tutorial-setup";

// Tutorial 15's start-up accounts (two faucets and Wallets A, B and C), held
// in the middle of their setup as tutorial-setup.spec.ts holds tutorials 1
// and 2's, in a file of their own so that two workers share the setup tests.

const SWAP = "Trade assets with swap orders";
const SWAP_ID = "swap-assets";
const OTHER = "Upgrade a contract";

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
    await expectSyncHeldBack(page, save);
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
