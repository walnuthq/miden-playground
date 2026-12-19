import { expect, type Page } from "@playwright/test";
import { test as testnetTest } from "../base-test";
import { expectMockChainBadge, MOCK_SUBMIT, MOCK_TIMEOUT } from "../mock-chain";
import { test } from "../mock-chain-start";
import { openSynced, TESTNET_BADGE } from "../projects-menu";
import { submitDialog } from "../settled";
import {
  expectStep,
  logBrowserErrors,
  nextStep,
  startTutorial,
  tutorialPanel,
} from "../tutorial";
import {
  closePanel,
  expectHeaderFits,
  expectNoHorizontalOverflow,
} from "./layout";

// The panel opened again by itself once its step's action was done, scrolled
// to its Next button.
const expectReopenedForNext = async (page: Page) => {
  const { nextStepButton } = tutorialPanel(page);
  await expect(nextStepButton).toBeEnabled({ timeout: MOCK_TIMEOUT });
  await expect(nextStepButton).toBeInViewport();
  // Scrolled to the end of the step's text: its alert, which says what was
  // done.
  await expect(
    tutorialPanel(page).root.getByRole("alert").last(),
  ).toBeInViewport();
  await expect(
    page.getByRole("button", { name: "Open tutorial" }),
  ).toBeHidden();
};

// Step 1's action, with the panel closed.
const createWallet = async (page: Page) => {
  await closePanel(page, 1);
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Create new wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Create Wallet" });
  await submitDialog(dialog, "Create", MOCK_SUBMIT);
  await expectReopenedForNext(page);
};

// On a phone the tutorial is a panel at the bottom of the screen, under the
// header: closed, it's a bar naming the step, and it opens again by itself
// when the step's action is done in the page.
test("mobile: tutorial panel", async ({ page }) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startTutorial(page, "Create and fund a wallet");
  // On a MockChain of its own.
  await expectMockChainBadge(page);
  await expect(page).toHaveURL(/\/accounts$/);

  await test.step("the panel and the header both show", async () => {
    await expect(panel.root).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Toggle tutorial" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectHeaderFits(page);
  });

  await test.step("1. create a wallet with the panel closed", async () => {
    await createWallet(page);
    await nextStep(page);
  });

  await test.step("2. a new step starts at its top", async () => {
    await expect
      .poll(() =>
        panel.root.locator(".overflow-y-auto").evaluate((el) => el.scrollTop),
      )
      .toBe(0);
    // The step's text scrolls between its header and its Back/Next row,
    // which stays on screen without scrolling.
    await expect
      .poll(() =>
        panel.root
          .locator(".overflow-y-auto")
          .evaluate((el) => el.scrollHeight > el.clientHeight),
      )
      .toBe(true);
    await expect(panel.nextStepButton).toBeInViewport();
    await expect(
      panel.root.getByRole("button", { name: "Back" }),
    ).toBeInViewport();
    await nextStep(page);
    await expectStep(page, 3);
  });

  await test.step("3. mint with the panel closed", async () => {
    await closePanel(page, 3);
    await page
      .getByRole("row")
      .filter({ hasText: "MDN Faucet" })
      .getByRole("button", { name: "Open menu" })
      .click();
    await page.getByRole("menuitem", { name: "New mint transaction" }).click();
    const dialog = page.getByRole("dialog", { name: /mint transaction$/ });
    await dialog.getByRole("button", { name: "Select account" }).click();
    await page.getByRole("menuitemradio", { name: "Wallet A" }).click();
    await dialog.getByRole("spinbutton", { name: "Amount" }).fill("100");
    await dialog.getByRole("button", { name: "Preview" }).click();
    await expect(dialog.getByText("will be created as a result")).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await dialog.getByRole("button", { name: "Submit" }).click();
    await expectReopenedForNext(page);
    // Toasts show at the top on a phone, off the panel's buttons.
    await expect(page.locator("[data-sonner-toaster]")).toHaveAttribute(
      "data-y-position",
      "top",
    );
    await nextStep(page);
  });
});

// A first visit lands on Testnet, and this tutorial runs on the MockChain: the
// switch replaces a live Testnet client with the mock one, on WebKit too.
testnetTest(
  "mobile: a first visit on Testnet starts a MockChain tutorial",
  async ({ page }) => {
    logBrowserErrors(page);
    // `startTutorial` loads the page again: this one shows where it starts.
    await openSynced(page, "/", TESTNET_BADGE);
    // The app restarts a mock client that crashes once, and only a toast says
    // so, for a few seconds: watched for until the end.
    let crashed = false;
    page
      .getByText("The MockChain client crashed.")
      .waitFor({ timeout: 0 })
      .then(
        () => {
          crashed = true;
        },
        () => {},
      );
    await startTutorial(page, "Create and fund a wallet");
    await expectMockChainBadge(page);
    await expect(page).toHaveURL(/\/accounts$/);

    // The new client works: it creates an account.
    await createWallet(page);
    expect(crashed, "the MockChain client crashed").toBe(false);
  },
);
