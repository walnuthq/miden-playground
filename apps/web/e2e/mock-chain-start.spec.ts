import { expect, type Page } from "@playwright/test";
import { clientPanics, MOCK_CHAIN_BADGE } from "./mock-chain";
import { blockRealNetworks, test } from "./mock-chain-start";
import { networkBadge, openSynced, switcher } from "./projects-menu";
import { logBrowserErrors } from "./tutorial";

// What the specs that start on the MockChain (./mock-chain-start.ts) rely on.

const storedNetwork = (page: Page) =>
  page.evaluate(() => localStorage.getItem("miden-playground:networkId"));

test("a first load on the MockChain opens an empty sandbox, without a node", async ({
  page,
}) => {
  logBrowserErrors(page);
  const panics = clientPanics(page);
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await expect(switcher(page)).toContainText("MockChain sandbox");
  await expect(page.getByText("No results.")).toBeVisible();
  // Nothing to say of a node it doesn't have.
  await expect(networkBadge(page)).toHaveAttribute("title", /^MockChain \| #/);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);

  await page.reload();
  await expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE);
  expect(panics).toEqual([]);
});

// The start is set once per browser, not once per page load: the next load
// would undo a switch the test made.
test("a switch to another network survives the next load", async ({
  page,
  realNetworks,
}) => {
  await openSynced(page, "/", MOCK_CHAIN_BADGE);
  await realNetworks.leaveForTestnet(page, async () => {
    await switcher(page).click();
    await page.getByRole("menuitem", { name: "New Testnet sandbox" }).click();
  });
  await expect.poll(() => storedNetwork(page)).toBe('"mtst"');
  await realNetworks.leaveForTestnet(page, () => page.reload());
  expect(await storedNetwork(page)).toBe('"mtst"');
});

test("a request to a real network is refused, and reported", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const networks = await blockRealNetworks(context);
  const page = await context.newPage();
  await openSynced(page, "/", MOCK_CHAIN_BADGE);
  expect(networks.requests).toEqual([]);
  const answered = await page.evaluate(() =>
    fetch("https://rpc.testnet.miden.io/Status").then(
      () => true,
      () => false,
    ),
  );
  expect(answered).toBe(false);
  expect(networks.requests).toEqual(["https://rpc.testnet.miden.io/Status"]);
  await context.close();
});
