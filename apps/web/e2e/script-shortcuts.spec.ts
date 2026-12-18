import { expect, type Page } from "@playwright/test";
import { test } from "./base-test";
import { COMPILED, createCounterScript, waitForEditorText } from "./editor";
import { test as mockChainTest } from "./mock-chain-start";
import {
  logBrowserErrors,
  startTutorial,
  TRANSACTION_TIMEOUT,
} from "./tutorial";

const consoleHeight = async (page: Page) =>
  (await page.getByRole("region", { name: "Editor Console" }).boundingBox())
    ?.height ?? 0;

// The collapsed console: its header bar only.
const COLLAPSED_HEIGHT = 52;

const sourceCode = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as {
        monaco: {
          editor: { getEditors: () => { getValue: () => string }[] };
        };
      }
    ).monaco.editor
      .getEditors()[0]
      ?.getValue(),
  );

mockChainTest("script: keyboard shortcuts", async ({ page }) => {
  logBrowserErrors(page);
  page.on("download", () => {
    throw new Error("the browser saved the page");
  });
  const compiled = page.getByText(COMPILED);

  await test.step("open the counter account script", async () => {
    await createCounterScript(page);
  });

  await test.step("Cmd/Ctrl+S in the editor compiles", async () => {
    const code = await sourceCode(page);
    await page.getByRole("tabpanel").locator(".view-lines").click();
    await page.keyboard.press("ControlOrMeta+s");
    await expect(compiled).toHaveCount(1, { timeout: TRANSACTION_TIMEOUT });
    // Monaco's own bindings never ran.
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(compiled).toHaveCount(2, { timeout: TRANSACTION_TIMEOUT });
    expect(await sourceCode(page)).toBe(code);
  });

  await test.step("Cmd/Ctrl+Enter compiles from another tab", async () => {
    await page.getByRole("tab", { name: "Manifest" }).click();
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(compiled).toHaveCount(3, { timeout: TRANSACTION_TIMEOUT });
  });

  await test.step("Cmd/Ctrl+J twice in a row toggles twice", async () => {
    // Two presses in one task, with no re-render in between: the second
    // one used to collapse the console again (it read a stale state).
    const before = await consoleHeight(page);
    await page.evaluate(() => {
      const isMac = /mac|iphone|ipad/i.test(navigator.platform);
      for (let i = 0; i < 2; i++) {
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "j",
            metaKey: isMac,
            ctrlKey: !isMac,
          }),
        );
      }
    });
    await expect.poll(() => consoleHeight(page)).toBe(before);
  });

  await test.step("Cmd/Ctrl+J toggles the console", async () => {
    await page.keyboard.press("ControlOrMeta+j");
    await expect.poll(() => consoleHeight(page)).toBeLessThan(COLLAPSED_HEIGHT);
    await page.keyboard.press("ControlOrMeta+j");
    await expect.poll(() => consoleHeight(page)).toBeGreaterThan(100);
    // A maximized console hides.
    await page.getByRole("button", { name: "Maximize console" }).click();
    await expect(
      page.getByRole("button", { name: "Restore editor" }),
    ).toBeVisible();
    await page.keyboard.press("ControlOrMeta+j");
    await expect.poll(() => consoleHeight(page)).toBeLessThan(COLLAPSED_HEIGHT);
    await expect(
      page.getByRole("button", { name: "Maximize console" }),
    ).toBeVisible();
  });

  await test.step("Cmd/Ctrl+L clears the console", async () => {
    await page.keyboard.press("ControlOrMeta+j");
    await page.keyboard.press("ControlOrMeta+l");
    await expect(compiled).toHaveCount(0);
    await expect(
      page.getByText("Compile the script to see its output here."),
    ).toBeVisible();
  });

  await test.step("a read-only script has no shortcuts", async () => {
    await page.goto("/scripts/basic-wallet");
    await waitForEditorText(page, "pub use {receive_asset}");
    await page.getByRole("tabpanel").locator(".view-lines").click();
    await page.keyboard.press("ControlOrMeta+s");
    await expect(
      page.getByRole("region", { name: "Editor Console" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Compile" })).toHaveCount(0);
  });
});

// Tutorial 10's count-reader: compiled, read-only, simulated in its console.
// The tutorial, which runs on Testnet, adds it with an API id: opened from the
// scripts table.
test("script: a read-only package keeps the console's shortcuts only", async ({
  page,
}) => {
  logBrowserErrors(page);
  await startTutorial(page, "Foreign procedure invocation");
  await page.goto("/scripts");
  await page
    .getByRole("link", { name: "count-reader", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
  await waitForEditorText(page, "pub proc copy_count");
  await page.getByRole("tabpanel").locator(".view-lines").first().click();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("button", { name: "Compile" })).toHaveCount(0);
  await expect(
    page.getByText("Simulation runs are logged here."),
  ).toBeVisible();
  await page.keyboard.press("ControlOrMeta+j");
  await expect.poll(() => consoleHeight(page)).toBeLessThan(COLLAPSED_HEIGHT);
  await page.keyboard.press("ControlOrMeta+j");
  await expect.poll(() => consoleHeight(page)).toBeGreaterThan(100);
});
