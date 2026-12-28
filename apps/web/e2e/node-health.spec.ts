import { test } from "./base-test";
import {
  expectNoBadgeForFailedSync,
  expectNodeHealthBadge,
  expectStartupResetWhileNodeAnswers,
  expectStartupRetry,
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

test("a node that doesn't answer at start-up offers a retry, not a reset", async ({
  page,
}) => {
  logBrowserErrors(page);
  await expectStartupRetry(page);
});

test("a start-up that fails while the node answers offers a retry, then the reset", async ({
  page,
}) => {
  logBrowserErrors(page);
  await expectStartupResetWhileNodeAnswers(page);
});
