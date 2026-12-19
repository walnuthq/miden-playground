import { expect, type Page } from "@playwright/test";
import { createCounterScript, waitForEditorText } from "./editor";
import { test } from "./mock-chain-start";
import { logBrowserErrors } from "./tutorial";

// The visible editor holding `text`: Monaco's editors through `window.monaco`
// (the hidden source editor stays mounted behind other tabs, so filter by
// the DOM node's visibility).
type Editor = {
  getModel: () => {
    getValue: () => string;
    getLineCount: () => number;
    getLineMaxColumn: (line: number) => number;
    findMatches: (...args: unknown[]) => {
      range: { startLineNumber: number; startColumn: number };
    }[];
    pushEditOperations: (...args: unknown[]) => void;
  } | null;
  getDomNode: () => HTMLElement | null;
  setPosition: (position: { lineNumber: number; column: number }) => void;
  focus: () => void;
  trigger: (source: string, id: string, payload: unknown) => void;
};
declare global {
  interface Window {
    e2eEditor?: (text: string) => Editor;
  }
}

const installEditorLookup = (page: Page) =>
  page.evaluate(() => {
    window.e2eEditor = (text: string) => {
      const { monaco } = window as unknown as {
        monaco: { editor: { getEditors: () => Editor[] } };
      };
      const editor = monaco.editor
        .getEditors()
        .find(
          (editor) =>
            editor.getModel()?.getValue().includes(text) &&
            (editor.getDomNode()?.offsetParent ?? null) !== null,
        );
      if (!editor) {
        throw new Error(`No visible editor holds ${text}`);
      }
      return editor;
    };
  });

// Inserts `text` as a new line after the line holding `after`, and puts the
// cursor at its end (or after `cursorAfter` in it).
const insertLine = (
  page: Page,
  after: string,
  text: string,
  cursorAfter = text,
) =>
  page.evaluate(
    ({ after, text, cursorAfter }) => {
      const editor = (window.e2eEditor as (text: string) => Editor)(after);
      const model = editor.getModel();
      const match = model?.findMatches(
        after,
        false,
        false,
        true,
        null,
        false,
      )[0];
      if (!model || !match) {
        throw new Error(`${after} not found`);
      }
      const line = match.range.startLineNumber;
      const end = model.getLineMaxColumn(line);
      model.pushEditOperations(
        [],
        [
          {
            range: {
              startLineNumber: line,
              startColumn: end,
              endLineNumber: line,
              endColumn: end,
            },
            text: `\n${text}`,
          },
        ],
        () => null,
      );
      editor.focus();
      editor.setPosition({
        lineNumber: line + 1,
        column: text.indexOf(cursorAfter) + cursorAfter.length + 1,
      });
    },
    { after, text, cursorAfter },
  );

const run = (page: Page, holding: string, action: string) =>
  page.evaluate(
    ({ holding, action }) => {
      const editor = (window.e2eEditor as (text: string) => Editor)(holding);
      editor.focus();
      editor.trigger("e2e", action, {});
    },
    { holding, action },
  );

// Puts the cursor near the end of the first `word` of the editor holding
// `holding`.
const placeCursor = (page: Page, holding: string, word: string) =>
  page.evaluate(
    ({ holding, word }) => {
      const editor = (window.e2eEditor as (text: string) => Editor)(holding);
      const match = editor
        .getModel()
        ?.findMatches(word, false, false, true, null, false)[0];
      if (!match) {
        throw new Error(`${word} not found`);
      }
      editor.focus();
      editor.setPosition({
        lineNumber: match.range.startLineNumber,
        column: match.range.startColumn + word.length - 2,
      });
    },
    { holding, word },
  );

const editorValue = (page: Page, holding: string) =>
  page.evaluate(
    (holding) =>
      (window.e2eEditor as (text: string) => Editor)(holding)
        .getModel()
        ?.getValue() ?? "",
    holding,
  );

const suggestions = (page: Page) =>
  page.locator(".suggest-widget.visible .monaco-list-row");

const hover = (page: Page) =>
  page.locator(".monaco-hover:not(.hidden)").filter({ hasText: /\S/ }).first();

test("script: MASM completions and hover docs", async ({ page }) => {
  logBrowserErrors(page);
  await createCounterScript(page);
  await installEditorLookup(page);
  const holding = "pub proc get_count() -> felt";

  await test.step("procedures after exec.alias::", async () => {
    await insertLine(
      page,
      "    exec.sys::truncate_stack",
      "    exec.active_account::",
    );
    await run(page, holding, "editor.action.triggerSuggest");
    // Once each: the providers are registered once.
    await expect(
      suggestions(page).filter({ hasText: /^get_map_item\b/ }),
    ).toHaveCount(1);
    await expect(
      suggestions(page).filter({ hasText: /^get_id\b/ }),
    ).toHaveCount(1);
    await suggestions(page)
      .filter({ hasText: /^get_id\b/ })
      .click();
    await expect
      .poll(() => editorValue(page, holding))
      .toContain("    exec.active_account::get_id\n");
  });

  await test.step("Enter after a complete word ends the line", async () => {
    // Monaco's "smart" Enter only applies to the widget typing opens: type
    // the name's last letter. Accepting `get_id` wouldn't change the text.
    await insertLine(
      page,
      "    exec.active_account::get_id",
      "    exec.active_account::get_i",
    );
    await page.keyboard.type("d");
    await expect(
      suggestions(page).filter({ hasText: /^get_id\b/ }),
    ).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect
      .poll(() => editorValue(page, holding))
      .toMatch(/get_id\n {4}exec\.active_account::get_id\n\s*\n/);
  });

  await test.step("module paths after use", async () => {
    await insertLine(page, "use miden::core::sys", "use miden::protocol::");
    await run(page, holding, "editor.action.triggerSuggest");
    await expect(
      suggestions(page).filter({ hasText: /^active_account\b/ }),
    ).toHaveCount(1);
    await page.keyboard.press("Escape");
  });

  await test.step("hover a library procedure", async () => {
    await placeCursor(page, holding, "get_map_item");
    await run(page, holding, "editor.action.showHover");
    await expect(hover(page)).toContainText("Inputs:");
    await expect(hover(page)).toContainText("miden::protocol::active_account");
    // Monaco's hover links keep their URL in `data-href` (it opens them).
    await expect(
      hover(page)
        .locator("a")
        .filter({ hasText: /^source$/ }),
    ).toHaveAttribute(
      "data-href",
      /^https:\/\/github\.com\/0xMiden\/protocol\/blob\/v0\.19\.0\/.*active_account\.masm#L\d+$/,
    );
    await page.keyboard.press("Escape");
  });

  await test.step("hover an instruction", async () => {
    // Near the end of `    add`: on the instruction, not its immediate.
    await placeCursor(page, holding, "    add");
    await run(page, holding, "editor.action.showHover");
    await expect(hover(page)).toContainText("add.b");
    await expect(hover(page)).toContainText("Cycles:");
    await page.keyboard.press("Escape");
  });

  await test.step("instructions where an instruction goes", async () => {
    await insertLine(page, "    add.1", "    swa");
    await page.keyboard.type("p");
    await expect(suggestions(page).filter({ hasText: /^swapw\b/ })).toHaveCount(
      1,
    );
    await page.keyboard.press("Escape");
  });

  await test.step("attributes after @", async () => {
    await insertLine(page, "const COUNT_KEY = [1, 0, 0, 0]", "@");
    await run(page, holding, "editor.action.triggerSuggest");
    await expect(
      suggestions(page).filter({ hasText: /^@account_procedure\b/ }),
    ).toHaveCount(1);
    await suggestions(page)
      .filter({ hasText: /^@locals\b/ })
      .click();
    await expect
      .poll(() => editorValue(page, holding))
      .toContain("const COUNT_KEY = [1, 0, 0, 0]\n@locals(1)");
  });

  await test.step("auto-import a module the file doesn't use", async () => {
    // The `use` goes after the file's last one: the line an earlier step
    // left (`use miden::protocol::`).
    await insertLine(page, "    add.1", "    exec.tx::get_block_t");
    await run(page, holding, "editor.action.triggerSuggest");
    const row = suggestions(page).filter({
      hasText: /^get_block_timestamp(?!_)/,
    });
    await expect(row).toHaveCount(1);
    await row.click();
    await expect
      .poll(() => editorValue(page, holding))
      .toMatch(
        /use miden::protocol::\nuse miden::protocol::tx\n[\s\S]*exec\.tx::get_block_timestamp\n/,
      );
  });

  await test.step("snippets", async () => {
    await insertLine(page, "    exec.tx::get_block_timestamp", "    repea");
    await page.keyboard.type("t");
    const snippet = suggestions(page).filter({ hasText: /^repeat\.n … end/ });
    await expect(snippet).toHaveCount(1);
    await snippet.click();
    await expect
      .poll(() => editorValue(page, holding))
      .toMatch(/get_block_timestamp\n {4}repeat\.4\n {8}nop\n {4}end\n/);
    await page.keyboard.press("Escape");
  });

  await test.step("a built-in's read-only source shows hovers", async () => {
    await page.goto("/scripts/auth-no-auth");
    await waitForEditorText(page, "pub proc auth_no_auth(");
    await installEditorLookup(page);
    await placeCursor(page, "pub proc auth_no_auth(", "exec.fee::pay_fee");
    await run(page, "pub proc auth_no_auth(", "editor.action.showHover");
    await expect(hover(page)).toContainText("miden::standards::fee");
  });
});
