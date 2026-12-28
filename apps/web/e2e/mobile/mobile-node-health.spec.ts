import { test } from "../base-test";
import { expectNodeHealthBadge, expectStartupRetry } from "../node-health";
import { logBrowserErrors } from "../tutorial";
import { expectNoHorizontalOverflow, expectWithinWidth } from "./layout";

// On a phone the badge has no height: the icon is the whole signal.
test("mobile: the network badge says when the node is unreachable", async ({
  page,
}) => {
  logBrowserErrors(page);
  await expectNodeHealthBadge(page);
});

// The page shown when the client can't start, with the SDK's error under it.
test("mobile: the retry of a node that doesn't answer at start-up fits the screen", async ({
  page,
}) => {
  logBrowserErrors(page);
  await expectStartupRetry(page, async (retry) => {
    await expectNoHorizontalOverflow(page);
    await expectWithinWidth(retry);
  });
});
