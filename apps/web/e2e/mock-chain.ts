import { expect, type Page } from "@playwright/test";
import { networkBadge, switcher } from "./projects-menu";
import { openWhenReady } from "./settled";
import {
  expectStep,
  showAllTutorials,
  startTutorial,
  TRANSACTION_TIMEOUT,
} from "./tutorial";

// The MockChain (`mmck`): the chain runs in the browser, so nothing reaches a
// node, a prover or a faucet, and a block is proven after each transaction.
// What a transaction, a deploy or a sync is given there.
export const MOCK_TIMEOUT = 30_000;
// How `submitDialog` submits there (./settled.ts): nothing is remote, so a
// failure isn't transient and fails at once.
export const MOCK_SUBMIT = { timeout: MOCK_TIMEOUT, retries: 0 };
// Its addresses carry its own prefix, on the pages and in their URLs.
export const MOCK_ACCOUNT_URL = /\/accounts\/mmck1[0-9a-z]+$/;
// The header badge once the switch to the MockChain is over.
export const MOCK_CHAIN_BADGE = /MockChain\s*\|\s*#\d+/;

// Waits for the switch to the MockChain to be over. The badge names it: until
// then it still shows the previous network's height, and the page that
// network's menus (against production the switch is slow enough for a click
// to land there). The wait is a real network's: the switch starts from one,
// and the API's counter packages can come first.
export const expectMockChainBadge = (page: Page) =>
  expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE, {
    timeout: TRANSACTION_TIMEOUT,
  });

export const newMockChainSandbox = async (page: Page) => {
  await openWhenReady(page, "/", (options) =>
    expect(networkBadge(page)).toContainText(/#\d+/, options),
  );
  await switcher(page).click();
  // The menu is open once its other entries show.
  await expect(
    page.getByRole("menuitem", { name: "New Testnet sandbox" }),
  ).toBeVisible();
  await page.getByRole("menuitem", { name: "New MockChain sandbox" }).click();
  await expect(page).toHaveURL(/\/accounts$/, { timeout: MOCK_TIMEOUT });
  // A fresh mock chain: no public faucet, and a block height of its own.
  await expectMockChainBadge(page);
  // From another MockChain sandbox the badge above is the old one's: the new
  // sandbox lands once the API has compiled its counter scripts, seconds
  // under load. Its accounts table is empty. A switch made before then is
  // overwritten when it lands.
  await expect(page.getByText("No results.")).toBeVisible({
    timeout: TRANSACTION_TIMEOUT,
  });
};

// Leaves the MockChain tutorial titled `tutorial` for the one titled `via`,
// then resumes it from its card at `step`: its chain comes back with the
// saved state, where the tutorial finds its accounts again by their
// components. Each switch is over once the badge names its network: `landed`
// waits for the other tutorial's.
export const leaveAndResume = async (
  page: Page,
  {
    tutorial,
    via,
    step,
    landed,
  }: {
    tutorial: string;
    via: string;
    step: number;
    landed: (page: Page) => Promise<void>;
  },
) => {
  await startTutorial(page, via);
  await landed(page);
  await showAllTutorials(page);
  await page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText(tutorial, { exact: true }) })
    .getByRole("button", { name: "Resume tutorial" })
    .click();
  await expectStep(page, step);
  // Back from the other tutorial's chain.
  await expectMockChainBadge(page);
};
