import { expect, type Page, test } from "@playwright/test";
import {
  expectMockChainBadge,
  MOCK_ACCOUNT_URL,
  MOCK_TIMEOUT,
} from "./mock-chain";
import { openSubmenu } from "./projects-menu";
import {
  expectStep,
  logBrowserErrors,
  nextStep,
  startTutorial,
  tutorialPanel,
} from "./tutorial";

// A MockChain tutorial's start-up accounts (tutorial 1's MDN Faucet) are
// built when it opens, in under a second: too little to hit by timing. These
// tests hold the setup in the middle, where its block is proven but the chain
// isn't saved yet, and reload or leave there. A switch waits for the setup
// (lib/utils/workspace-guard.ts); a reload cuts it, and it runs again.

const TUTORIAL = "Create and fund a wallet";
const OTHER = "Upgrade a contract";

declare global {
  interface Window {
    setupHeld?: boolean;
    setupBlocked?: boolean;
    releaseSetup?: () => void;
  }
}

// Holds the first save of the chain made once tutorial 1's state is the
// persisted one, which is the setup's (the switch's own save comes before):
// a write transaction kept open on the chain's database makes that save wait
// behind it, until `window.releaseSetup()`. Once per tab: after a reload the
// setup runs free.
const holdSetup = (page: Page) =>
  page.addInitScript(() => {
    if (sessionStorage.getItem("setupHeld")) {
      return;
    }
    const timer = setInterval(() => {
      let tutorialId = "";
      try {
        tutorialId = JSON.parse(
          localStorage.getItem("state") ?? "{}",
        ).tutorialId;
      } catch {
        return;
      }
      if (tutorialId !== "create-and-fund-wallet") {
        return;
      }
      clearInterval(timer);
      sessionStorage.setItem("setupHeld", "1");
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
        // The setup's save is the next write to the chain's store.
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
    }, 5);
  });

// Starts tutorial 1 and waits for its setup to be stuck on its save.
const startHeldTutorial = async (page: Page) => {
  await holdSetup(page);
  await startTutorial(page, TUTORIAL);
  await expectMockChainBadge(page);
  await page.waitForFunction(() => window.setupBlocked === true, null, {
    timeout: MOCK_TIMEOUT,
  });
  await expect(faucetRows(page)).toHaveCount(0);
};

const faucetRows = (page: Page) =>
  page.getByRole("row", { name: /MDN Faucet/ });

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
  await wallet.getByRole("button", { name: "Create" }).click();
  await expect(wallet).toBeHidden({ timeout: MOCK_TIMEOUT });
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
