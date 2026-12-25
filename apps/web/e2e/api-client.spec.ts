import { expect, type Page } from "@playwright/test";
import { LOCAL_API } from "./api-client";
import { test } from "./mock-chain-start";

// The API allows a client 60 requests a minute (apps/api/lib/rate-limit.ts).
// Two contexts that send 40 each go over it only if they count as one client.
const REQUESTS = 40;

// A route behind the limit that reads nothing: no package has this name.
const statuses = (page: Page) =>
  page.evaluate(
    ({ url, count }) =>
      Promise.all(
        Array.from({ length: count }, () =>
          fetch(url).then(({ status }) => status),
        ),
      ),
    { url: `${LOCAL_API}/scripts/dependencies/none`, count: REQUESTS },
  );

test("each browser context is a client of its own for the local API's rate limit", async ({
  page,
  browser,
  baseURL,
}) => {
  test.skip(
    new URL(baseURL!).hostname !== "localhost",
    "A deployed API counts the machine's real address",
  );
  await page.goto("/");
  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto("/");

  const answers = [...(await statuses(page)), ...(await statuses(other))];

  expect(new Set(answers)).toEqual(new Set([404]));
  await context.close();
});
