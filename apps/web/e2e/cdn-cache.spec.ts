import { expect, type Response } from "@playwright/test";
import { CDN_HOST, SAVED_HEADER } from "./cdn-cache";
import { createCounterScript, waitForEditorText } from "./editor";
import { test } from "./mock-chain-start";

// The editor's files come from a CDN, then from the run's copy (./cdn-cache.ts).
test("the editor opens without the CDN once a test has loaded it", async ({
  page,
  browser,
}) => {
  await createCounterScript(page);
  await waitForEditorText(page, "add.1");
  const script = page.url();

  // A context with an empty browser cache, as each test has.
  const context = await browser.newContext();
  const visitor = await context.newPage();
  const responses: Response[] = [];
  visitor.on("response", (response) => {
    if (CDN_HOST.test(response.url())) {
      responses.push(response);
    }
  });
  await visitor.goto(script);
  await waitForEditorText(visitor, "add.1");
  expect(responses.length).toBeGreaterThan(0);
  expect(
    responses
      .filter((response) => !response.headers()[SAVED_HEADER])
      .map((response) => response.url()),
  ).toEqual([]);
  await context.close();
});
