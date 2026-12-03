import { test } from "@playwright/test";
import { expectNodeHealthBadge } from "../node-health";
import { logBrowserErrors } from "../tutorial";

// On a phone the badge has no height: the icon is the whole signal.
test("mobile: the network badge says when the node is unreachable", async ({
  page,
}) => {
  logBrowserErrors(page);
  await expectNodeHealthBadge(page);
});
