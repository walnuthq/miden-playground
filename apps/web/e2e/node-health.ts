import { expect, type Page } from "@playwright/test";
import { networkBadge, openSynced } from "./projects-menu";

// Testnet's node: the client's gRPC-web requests. The prover and the note
// transport are other hosts, and stay reachable.
const TESTNET_RPC = /^https:\/\/rpc\.testnet\.miden\.io\//;
// The status call the app confirms a failed sync with.
const STATUS_CALL = /\/Status$/;

const UNREACHABLE = "Can't reach the node";

// Opens a Testnet sandbox and waits for its first sync.
const openSyncedPage = async (page: Page) => {
  const badge = networkBadge(page);
  await openSynced(page, "/", /#[1-9]\d*/);
  await expect(badge).toHaveAttribute("title", /^Testnet \| #\d+$/);
  return badge;
};

// Shows the page's tab as hidden, or shown again, as the app reads it
// (hooks/use-document-visible.ts).
export const setTabHidden = (page: Page, hidden: boolean) =>
  page.evaluate(
    (state) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => state,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    },
    hidden ? "hidden" : "visible",
  );

// The badge says when the node can't be reached, and returns to normal on
// its own. Routed on the context, not the page: the syncs leave from the
// client's web worker.
export const expectNodeHealthBadge = async (page: Page) => {
  const badge = await openSyncedPage(page);
  // The icon's text for screen readers.
  const unreachableIcon = badge.getByText(UNREACHABLE);
  await expect(unreachableIcon).toHaveCount(0);

  await page.context().route(TESTNET_RPC, (route) => route.abort());
  await expect(unreachableIcon).toBeAttached();
  await expect(badge).toHaveAttribute(
    "title",
    /^Can't reach Testnet's node\. Last synced block: #\d+\.$/,
  );
  // The name and the last height stay where they were.
  await expect(badge).toContainText(/Testnet\s*\|\s*#\d+/);

  // Hiding the tab pauses the syncs, which says nothing of the node: the
  // warning stays. The wait is for a change that must not come.
  await setTabHidden(page, true);
  await page.waitForTimeout(1_000);
  await expect(unreachableIcon).toBeAttached();
  await setTabHidden(page, false);

  await page.context().unroute(TESTNET_RPC);
  await expect(unreachableIcon).toHaveCount(0);
  await expect(badge).toHaveAttribute("title", /^Testnet \| #\d+$/);
};

// A sync that fails while the node answers its status isn't the node's
// failure: the badge says nothing of it.
export const expectNoBadgeForFailedSync = async (page: Page) => {
  const badge = await openSyncedPage(page);
  let answered = 0;
  page.on("response", (response) => {
    if (STATUS_CALL.test(response.url()) && response.ok()) {
      answered += 1;
    }
  });
  await page
    .context()
    .route(TESTNET_RPC, (route) =>
      STATUS_CALL.test(route.request().url())
        ? route.continue()
        : route.abort(),
    );
  // Two failed syncs, each followed by its status call.
  await expect.poll(() => answered).toBeGreaterThanOrEqual(2);
  await expect(badge.getByText(UNREACHABLE)).toHaveCount(0);
  await expect(badge).toHaveAttribute("title", /^Testnet \| #\d+$/);
};
