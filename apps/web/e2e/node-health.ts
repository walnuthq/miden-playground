import { expect, type Page } from "@playwright/test";
import { networkBadge } from "./projects-menu";
import { TRANSACTION_TIMEOUT } from "./tutorial";

// Testnet's node: the client's gRPC-web requests. The prover and the note
// transport are other hosts, and stay reachable.
const TESTNET_RPC = /^https:\/\/rpc\.testnet\.miden\.io\//;

// The badge says when the node can't be reached, and returns to normal on
// its own. Routed on the context, not the page: the client's requests leave
// from its web worker. Two failed syncs flip the badge (5 s apart), and a
// blocked request fails at once.
export const expectNodeHealthBadge = async (page: Page) => {
  const badge = networkBadge(page);
  // The icon's text for screen readers.
  const unreachableIcon = badge.getByText("Can't sync with the node");
  await page.goto("/");
  await expect(badge).toContainText(/#\d+/, { timeout: TRANSACTION_TIMEOUT });
  await expect(badge).toHaveAttribute("title", /^Testnet \| #\d+$/);
  await expect(unreachableIcon).toHaveCount(0);

  await page.context().route(TESTNET_RPC, (route) => route.abort());
  await expect(unreachableIcon).toBeAttached();
  await expect(badge).toHaveAttribute(
    "title",
    /^Can't sync with Testnet's node\. Last synced block: #\d+\.$/,
  );
  // The name and the last height stay where they were.
  await expect(badge).toContainText("Testnet");

  await page.context().unroute(TESTNET_RPC);
  await expect(unreachableIcon).toHaveCount(0);
  await expect(badge).toHaveAttribute("title", /^Testnet \| #\d+$/);
};
