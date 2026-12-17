import { test } from "@playwright/test";
import {
  expectNoBadgeForFailedSync,
  expectNodeHealthBadge,
} from "./node-health";
import { logBrowserErrors } from "./tutorial";

test("the network badge says when the node is unreachable", async ({
  page,
}) => {
  logBrowserErrors(page);
  await expectNodeHealthBadge(page);
});

test("the network badge says nothing of a failed sync while the node answers", async ({
  page,
}) => {
  logBrowserErrors(page);
  await expectNoBadgeForFailedSync(page);
});
