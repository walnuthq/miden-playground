import { expect, type Page } from "@playwright/test";
import { waitForEditorText } from "./editor";
import { test } from "./mock-chain-start";
import { logBrowserErrors } from "./tutorial";

// The options of the first editor (the source).
const editorOptions = (page: Page) =>
  page.evaluate(() => {
    type Editor = {
      getRawOptions: () => {
        minimap?: { enabled?: boolean };
        fontSize?: number;
      };
    };
    const editor = (
      window as unknown as {
        monaco: { editor: { getEditors: () => Editor[] } };
      }
    ).monaco.editor.getEditors()[0];
    const options = editor?.getRawOptions();
    return {
      minimap: options?.minimap?.enabled,
      fontSize: options?.fontSize,
    };
  });

const openSettings = (page: Page) =>
  page.getByRole("button", { name: "Editor settings" }).click();

test("script: editor settings (minimap, font size)", async ({ page }) => {
  logBrowserErrors(page);

  await test.step("the minimap shows by default", async () => {
    await page.goto("/scripts/auth-no-auth");
    await waitForEditorText(page, "pub proc auth_no_auth(");
    await expect(page.locator(".minimap").first()).toBeVisible();
    expect((await editorOptions(page)).minimap).toBe(true);
  });

  await test.step("hide the minimap from the gear menu", async () => {
    await openSettings(page);
    const minimap = page.getByRole("menuitemcheckbox", { name: "Minimap" });
    await expect(minimap).toBeChecked();
    await minimap.click();
    await expect(minimap).not.toBeChecked();
    await page.keyboard.press("Escape");
    await expect
      .poll(async () => (await editorOptions(page)).minimap)
      .toBe(false);
  });

  await test.step("change the font size", async () => {
    await openSettings(page);
    await page.getByRole("menuitemradio", { name: "18 px" }).click();
    await page.keyboard.press("Escape");
    await expect
      .poll(async () => (await editorOptions(page)).fontSize)
      .toBe(18);
  });

  await test.step("kept across a reload", async () => {
    await page.reload();
    await waitForEditorText(page, "pub proc auth_no_auth(");
    await expect
      .poll(() => editorOptions(page))
      .toEqual({ minimap: false, fontSize: 18 });
    await openSettings(page);
    await expect(
      page.getByRole("menuitemradio", { name: "18 px" }),
    ).toBeChecked();
    await page.keyboard.press("Escape");
  });

  // Also in the right-click menu, whose items need the pointer moved onto them
  // before the press, which Playwright's click doesn't do: run the action from
  // the command palette.
  await test.step("toggle the minimap from the command palette", async () => {
    await expect(page.getByRole("menu")).toHaveCount(0);
    const palette = page.locator(".quick-input-widget");
    // Monaco's stylesheet comes from a CDN, after the editor shows: until then
    // a click can land beside its text input, and the keys go nowhere.
    await expect(async () => {
      await page
        .locator(".monaco-editor .view-lines")
        .first()
        .click({ timeout: 2_000 });
      await page.keyboard.press("F1");
      await expect(palette.locator("input.input")).toBeFocused({
        timeout: 2_000,
      });
    }).toPass({ timeout: 30_000 });
    await page.keyboard.type("Toggle Minimap");
    await expect(palette.locator(".monaco-list-row.focused")).toContainText(
      "Toggle Minimap",
    );
    await page.keyboard.press("Enter");
    await expect
      .poll(async () => (await editorOptions(page)).minimap)
      .toBe(true);
  });
});
