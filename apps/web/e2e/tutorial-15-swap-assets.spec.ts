import { expect } from "@playwright/test";
import {
  expectMockChainBadge,
  leaveAndResume,
  MOCK_TIMEOUT,
  openAccount,
} from "./mock-chain";
import { test } from "./mock-chain-start";
import { goToPage } from "./projects-menu";
import {
  assetAmount,
  cancelOrder,
  consumeAllNotes,
  expectBalances,
  fillOrder,
  matchOrders,
  openOrderNote,
  orderStatus,
  placeOrder,
} from "./swap-orders";
import {
  logBrowserErrors,
  nextStep,
  startTutorial,
  tutorialPanel,
} from "./tutorial";

// Tutorial 15 (spec/dex-tutorial.md, PR D) runs on the MockChain and needs no
// wallet: its setup builds two 6-decimal faucets, MDN and GLD, Wallet A with
// 1,000 MDN, Wallet B with 1,000 GLD and an empty Wallet C. The steps follow
// the spec's worked example: 100 MDN for 25 GLD, 10 GLD filled.
const TITLE = "Trade assets with swap orders";
const MDN = "MDN Faucet";
const GLD = "GLD Faucet";
const NOTE_URL = /\/notes\/0x[0-9a-f]+$/;

test("tutorial 15: trade assets with swap orders", async ({
  page,
  realNetworks,
}) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startTutorial(page, TITLE);
  // On a MockChain of its own.
  await expectMockChainBadge(page);
  await expect(page).toHaveURL(/\/accounts$/);

  await test.step("1. the five accounts the setup builds", async () => {
    await expect(page.getByRole("row", { name: /Wallet C/ })).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectBalances(page, "Wallet A", { [MDN]: "1,000" });
    await expectBalances(page, "Wallet B", { [GLD]: "1,000" });
  });

  await test.step("2. Wallet A places 100 MDN for 25 GLD", async () => {
    await expect(panel.nextStepButton).toBeDisabled();
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await expect(
      panel.root.getByText("Wallet A placed an order: 100 MDN for 25 GLD."),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectBalances(page, "Wallet A", { [MDN]: "900" });
  });

  await test.step("3. the order's note page, and the script it runs", async () => {
    await expect(panel.nextStepButton).toBeDisabled();
    // Both quotes of the built-in are found in its source.
    await expect(
      panel.root.getByRole("button", { name: "Show in editor" }),
    ).toHaveCount(2);
    await panel.openLink("Open the order's note page", NOTE_URL);
    await expect(page.getByRole("row", { name: /^Creator/ })).toContainText(
      "Wallet A",
    );
    await expect(orderStatus(page)).toHaveText("Open: 100 MDN for 25 GLD");
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("4. Wallet B fills 10 GLD", async () => {
    await expect(panel.nextStepButton).toBeDisabled();
    await expect(
      panel.root.getByText(
        "Wallet B pays 10 GLD and receives 40 MDN, and 60 MDN for 15 GLD stays open.",
        { exact: false },
      ),
    ).toBeVisible();
    await fillOrder(page, {
      account: "Wallet B",
      amount: "10",
      summary:
        "You pay 10 GLD and receive 40 MDN; 60 MDN for 15 GLD stays open.",
    });
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("resume after step 4: the remainder is still open", async () => {
    // Tutorial 1 runs on a MockChain of its own, where the Playground
    // creates its faucet: this one's chain is replaced, then given back.
    await leaveAndResume(page, {
      tutorial: TITLE,
      via: "Create and fund a wallet",
      step: 5,
      landed: async (page) => {
        await expectMockChainBadge(page);
        await expect(page.getByRole("row", { name: /MDN Faucet/ })).toBeVisible(
          { timeout: MOCK_TIMEOUT },
        );
      },
    });
    // The state saved on leaving can predate the sync that listed the
    // remainder: the next sync lists it, and the order as consumed.
    await goToPage(page, "Notes");
    await expect(
      page.getByRole("row").filter({ hasText: "pswap" }),
    ).toHaveCount(2, { timeout: MOCK_TIMEOUT });
    await openOrderNote(page);
    await expect(orderStatus(page)).toHaveText("Open: 60 MDN for 15 GLD");
    await expectBalances(page, "Wallet B", { [MDN]: "40", [GLD]: "990" });
  });

  await test.step("5. Wallet A collects the 10 GLD payback", async () => {
    await expect(panel.nextStepButton).toBeDisabled();
    // The payback only: the remainder is never consumed this way.
    await consumeAllNotes(page, "Wallet A", 1);
    await expect(
      panel.root.getByText("Wallet A collected 10 GLD."),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectBalances(page, "Wallet A", { [MDN]: "900", [GLD]: "10" });
  });

  await test.step("6. Wallet A cancels the remainder: 60 MDN back", async () => {
    await expect(panel.nextStepButton).toBeDisabled();
    await panel.openLink("Open the remainder's note page", NOTE_URL);
    await expect(page.getByRole("row", { name: /^Fill round/ })).toContainText(
      "1",
    );
    await cancelOrder(page);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
    await expectBalances(page, "Wallet A", { [MDN]: "960", [GLD]: "10" });
  });

  await test.step("7. two opposite orders, at the same price", async () => {
    await expect(panel.nextStepButton).toBeDisabled();
    await placeOrder(page, {
      account: "Wallet A",
      offered: "MDN",
      offeredAmount: "100",
      requested: "GLD",
      requestedAmount: "25",
    });
    await expect(panel.nextStepButton).toBeDisabled();
    // At another price first: the hint quotes Wallet A's.
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "30",
      requested: "MDN",
      requestedAmount: "100",
    });
    await expect(
      panel.root.getByText("such as 25 GLD for 100 MDN", { exact: false }),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expect(panel.nextStepButton).toBeDisabled();
    await placeOrder(page, {
      account: "Wallet B",
      offered: "GLD",
      offeredAmount: "25",
      requested: "MDN",
      requestedAmount: "100",
    });
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("resume after step 7: both orders are still open", async () => {
    // Another MockChain, whose setup builds three accounts.
    await leaveAndResume(page, {
      tutorial: TITLE,
      via: "Transfer assets between wallets",
      step: 8,
      landed: async (page) => {
        await expectMockChainBadge(page);
        await expect(page.getByRole("row", { name: /Wallet B/ })).toBeVisible({
          timeout: MOCK_TIMEOUT,
        });
      },
    });
    await expectBalances(page, "Wallet A", { [MDN]: "860" });
    await expectBalances(page, "Wallet B", { [GLD]: "935" });
  });

  const back = panel.root.getByRole("button", {
    name: "Back to tutorials list",
  });

  await test.step("8. Wallet C matches them", async () => {
    // The last tutorial: no "Next tutorial".
    await expect(back).toBeDisabled();
    await panel.openLink("Open Wallet A's new order's note page", NOTE_URL);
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
    await expect(back).toBeEnabled({ timeout: MOCK_TIMEOUT });
    await expect(panel.root.getByText("This tutorial left out:")).toBeVisible();
    await expect(
      panel.root.getByText("A solver finds orders by their note tag", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(
      panel.root.getByText("the standard note itself pays a matcher nothing", {
        exact: false,
      }),
    ).toBeVisible();
  });

  await test.step("each creator collects; Wallet C's vault doesn't change", async () => {
    await consumeAllNotes(page, "Wallet A", 1);
    await consumeAllNotes(page, "Wallet B", 1);
    await expectBalances(page, "Wallet A", { [MDN]: "860", [GLD]: "35" });
    await expectBalances(page, "Wallet B", { [MDN]: "140", [GLD]: "935" });
    await openAccount(page, "Wallet C");
    await expect(assetAmount(page, MDN)).toHaveCount(0);
    await expect(assetAmount(page, GLD)).toHaveCount(0);
  });

  await test.step("the end: back to the home page, on Testnet", async () => {
    // As far as the request to its node, refused here:
    // `resume-tutorial.spec.ts` covers a Testnet sandbox reached from a
    // MockChain tutorial.
    await realNetworks.leaveForTestnet(page, () => back.click());
    await expect(page).toHaveURL(/\/$/);
    await expect(panel.root).toBeHidden();
  });
});
