import { expect } from "@playwright/test";
import { CDN_HOST } from "./cdn-cache";
import { createCounterScript, waitForEditorText } from "./editor";
import { test } from "./mock-chain-start";

// The editor's files come from a CDN, once per run (./cdn-cache.ts).
test("the editor opens without the CDN once a test has loaded it", async ({
  page,
  browser,
}) => {
  await createCounterScript(page);
  await waitForEditorText(page, "add.1");
  const script = page.url();

  // A context with an empty cache, as each test has. A response the network
  // gave has a server address; one a route gave has none.
  const context = await browser.newContext();
  const visitor = await context.newPage();
  const fromCdn: string[] = [];
  const answered: Promise<void>[] = [];
  visitor.on("response", (response) => {
    if (CDN_HOST.test(response.url())) {
      answered.push(
        response.serverAddr().then((address) => {
          if (address) {
            fromCdn.push(response.url());
          }
        }),
      );
    }
  });
  await visitor.goto(script);
  await waitForEditorText(visitor, "add.1");
  await Promise.all(answered);
  expect(answered.length).toBeGreaterThan(0);
  expect(fromCdn).toEqual([]);
  await context.close();
});
