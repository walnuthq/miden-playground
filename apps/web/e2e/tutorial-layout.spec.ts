import { expect, type Page } from "@playwright/test";
import {
  replaceInEditor,
  scriptHeader,
  selectedLine,
  waitForEditorText,
} from "./editor";
import { expectMockChainBadge } from "./mock-chain";
import { test } from "./mock-chain-start";
import {
  logBrowserErrors,
  nextStep,
  selectOption,
  startTutorial,
  tutorialPanel,
} from "./tutorial";

// A tutorial's panel next to the script page (spec/tutorials-next-to-editor.md):
// at 1280 px with the panel open, the Explorer is compact (the files menu
// instead of the tree, no minimap) and the editor gets the room. The panel
// keeps the width it's dragged to.

type MonacoWindow = {
  monaco: {
    editor: {
      getEditors: () => {
        getDomNode: () => HTMLElement | null;
        getModel: () => { getValue: () => string } | null;
        getOption: (option: number) => { enabled?: boolean };
        trigger: (source: string, handlerId: string, payload: null) => void;
      }[];
      EditorOption: { minimap: number };
    };
  };
};

// The source editor: the first of the page's editors.
const sourceEditor = (page: Page) =>
  page.evaluate(() => {
    const { monaco } = window as unknown as MonacoWindow;
    const editor = monaco.editor.getEditors()[0];
    return {
      width: editor?.getDomNode()?.getBoundingClientRect().width ?? 0,
      text: editor?.getModel()?.getValue() ?? "",
      minimap:
        editor?.getOption(monaco.editor.EditorOption.minimap).enabled ?? false,
    };
  });

const panelWidth = async (page: Page) =>
  Math.round((await page.locator("#tutorial").boundingBox())?.width ?? 0);

// Drags the handle on the panel's left edge by `dx` px.
const dragHandle = async (page: Page, dx: number) => {
  const handle = page
    .locator("#tutorial")
    .locator("xpath=preceding-sibling::*[1]");
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y, { steps: 5 });
  await page.mouse.move(x + dx, y, { steps: 5 });
  await page.mouse.up();
};

test.use({ viewport: { width: 1280, height: 900 } });

test("tutorial layout: compact Explorer, panel width", async ({ page }) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  const toggle = page.getByRole("button", { name: "Toggle tutorial" });
  const filesTree = page.getByRole("navigation", { name: "Files" });
  const filesMenu = page.getByRole("button", { name: "Files" });

  await test.step("tutorial 7: create the script", async () => {
    await startTutorial(page, "Deploy a counter contract");
    // Tutorial 7 runs on the MockChain: the switch is over once the badge
    // names it.
    await expectMockChainBadge(page);
    await page.getByRole("button", { name: "Create new script" }).click();
    const dialog = page
      .getByRole("dialog")
      .filter({ hasText: "Create Script" });
    await dialog.getByLabel("Name").fill("layout");
    await selectOption(page, "Type", "Account Component");
    await selectOption(page, "Example", "Counter Contract");
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(scriptHeader(page).name).toHaveText("layout");
    await nextStep(page);
    await waitForEditorText(page, "add.1");
  });

  await test.step("panel open: compact Explorer", async () => {
    await expect(filesMenu).toBeVisible();
    await expect(filesTree).toHaveCount(0);
    await expect
      .poll(async () => (await sourceEditor(page)).width)
      .toBeGreaterThanOrEqual(600);
    expect((await sourceEditor(page)).minimap).toBe(false);
  });

  await test.step("panel closed: the tree is back, the edit survives", async () => {
    await replaceInEditor(page, "add.1", "add.7");
    await panel.root.getByRole("button", { name: "Close tutorial" }).click();
    await expect(filesTree).toBeVisible();
    await expect(filesMenu).toHaveCount(0);
    expect((await sourceEditor(page)).minimap).toBe(true);
    expect((await sourceEditor(page)).text).toContain("add.7");
    // The same editor, with its undo history. Through Cmd/Ctrl+Z's command:
    // headless Chromium's key presses don't reach Monaco's undo.
    await page.evaluate(() => {
      const { monaco } = window as unknown as MonacoWindow;
      monaco.editor.getEditors()[0]?.trigger("e2e", "undo", null);
    });
    await expect
      .poll(async () => (await sourceEditor(page)).text)
      .toContain("add.1");
    await toggle.click();
    await expect(filesMenu).toBeVisible();
  });

  await test.step("the panel keeps its dragged width", async () => {
    const before = await panelWidth(page);
    await dragHandle(page, -120);
    await expect.poll(() => panelWidth(page)).toBeGreaterThan(before + 100);
    const dragged = await panelWidth(page);
    await panel.root.getByRole("button", { name: "Close tutorial" }).click();
    await expect.poll(() => panelWidth(page)).toBeLessThan(5);
    await toggle.click();
    await expect.poll(() => panelWidth(page)).toBe(dragged);
    await page.reload();
    await expect(panel.step).toHaveText(/^Step 2 of/, { timeout: 60_000 });
    await expect.poll(() => panelWidth(page)).toBe(dragged);
    // Closed on reload, it opens at that width too.
    await panel.root.getByRole("button", { name: "Close tutorial" }).click();
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-pressed", "false", {
      timeout: 60_000,
    });
    await expect.poll(() => panelWidth(page)).toBeLessThan(5);
    await toggle.click();
    await expect.poll(() => panelWidth(page)).toBe(dragged);
  });

  await test.step("Show in editor, from another page", async () => {
    await page.goto("/accounts");
    await expect(
      page.locator('header [data-slot="breadcrumb-page"]'),
    ).toHaveText("accounts");
    await panel.root
      .getByRole("button", { name: "Show in editor" })
      .last()
      .click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
    await expect.poll(() => selectedLine(page)).toMatch(/^\s*add\.1$/);
  });

  await test.step("dragged shut, the tutorial is closed", async () => {
    await dragHandle(page, (await panelWidth(page)) + 50);
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => panelWidth(page)).toBeLessThan(5);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => panelWidth(page)).toBeGreaterThanOrEqual(320);
  });
});
