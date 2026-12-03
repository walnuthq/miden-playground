import { test } from "@playwright/test";
import { expectNodeHealthBadge } from "./node-health";
import { logBrowserErrors } from "./tutorial";

test("the network badge says when the node is unreachable", async ({
  page,
}) => {
  logBrowserErrors(page);
  await expectNodeHealthBadge(page);
});
