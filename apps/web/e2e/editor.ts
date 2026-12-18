import { expect, type Page } from "@playwright/test";
import { act, openWhenReady } from "./settled";
import { selectOption } from "./tutorial";

// Monaco loads lazily, renders only visible lines and splits them into
// tokens: check its models rather than the page text.
export const waitForEditorText = (page: Page, text: string) =>
  page.waitForFunction(
    (text) =>
      (
        window as unknown as {
          monaco?: {
            editor: { getModels: () => { getValue: () => string }[] };
          };
        }
      ).monaco?.editor
        .getModels()
        .some((model) => model.getValue().includes(text)),
    text,
  );

// Editing Monaco through the keyboard is unreliable: edit its model, which
// keeps undo and change events.
export const replaceInEditor = async (
  page: Page,
  search: string,
  replace: string,
) => {
  await waitForEditorText(page, search);
  // The editor holding the text is mounted by the app (`data-mounted`, set
  // in components/lib/editor.tsx's onMount): before that, its change events
  // don't reach the app state, and a compile would miss the edit.
  await page.waitForFunction((search) => {
    type Editor = {
      getModel: () => { getValue: () => string } | null;
      getContainerDomNode: () => HTMLElement;
    };
    const { monaco } = window as unknown as {
      monaco: { editor: { getEditors: () => Editor[] } };
    };
    return monaco.editor
      .getEditors()
      .some(
        (editor) =>
          editor.getModel()?.getValue().includes(search) &&
          editor.getContainerDomNode().dataset.mounted === "true",
      );
  }, search);
  await page.evaluate(
    ({ search, replace }) => {
      type Range = object;
      type Model = {
        getValue: () => string;
        findMatches: (...args: unknown[]) => { range: Range }[];
        pushEditOperations: (...args: unknown[]) => void;
      };
      const { monaco } = window as unknown as {
        monaco: { editor: { getModels: () => Model[] } };
      };
      const model = monaco.editor
        .getModels()
        .find((model) => model.getValue().includes(search));
      const match = model
        ?.findMatches(search, false, false, true, null, false)
        .at(-1);
      if (!model || !match) {
        throw new Error(`${search} not found in the editor`);
      }
      model.pushEditOperations(
        [],
        [{ range: match.range, text: replace }],
        () => null,
      );
    },
    { search, replace },
  );
};

// The editor console's summary of a successful compile, e.g. `Compiled
// counter-account in 3.9 s.` or `… in 3.9 s (1 warning).`.
export const COMPILED = /^Compiled \S+ in \d+\.\d s/;

// Compiles the open script and waits for the console to say so. The API
// compiles it, so a failed request isn't testnet's: no retry.
export const compileAndWait = async (page: Page) => {
  const compiled = page.getByText(COMPILED);
  // The console keeps the earlier compiles' lines.
  const before = await compiled.count();
  await act(
    page,
    "the script to compile",
    () => page.getByRole("button", { name: /^(Re-)?compile$/i }).click(),
    async () => (await compiled.count()) > before,
    { retries: 0 },
  );
};

// The script page's breadcrumb: the script's name, a dot while it's edited
// since its last compile, and its compile status.
export const scriptHeader = (page: Page) => {
  // Not the whole header: the network badge is a badge too.
  const header = page.locator("header").getByRole("navigation", {
    name: "breadcrumb",
  });
  return {
    name: header.locator('[data-slot="breadcrumb-page"]'),
    dirty: header.getByRole("img", { name: "Edited since the last compile" }),
    status: header.locator('[data-slot="badge"]'),
  };
};

// An editable script with the counter contract's source, for specs that only
// need the editor: it deploys nothing. It starts as a draft, until compiled.
export const createCounterScript = async (page: Page) => {
  const create = page.getByRole("button", { name: "Create new script" });
  // The app shell shows it disabled until the client is ready.
  await openWhenReady(page, "/scripts", (options) =>
    expect(create).toBeEnabled(options),
  );
  await create.click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Create Script" });
  await dialog.getByLabel("Name").fill("counter-account");
  await selectOption(page, "Type", "Account Component");
  await selectOption(page, "Example", "Counter Contract");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/scripts\/[0-9a-z_-]+$/);
  await waitForEditorText(page, "pub proc get_count() -> felt");
};

// The line the source editor's selection starts on (the source editor is the
// first of the page's editors), or "" without a selection.
export const selectedLine = (page: Page) =>
  page.evaluate(() => {
    type Editor = {
      getSelection: () => { startLineNumber: number } | null;
      getModel: () => { getLineContent: (line: number) => string } | null;
    };
    const { monaco } = window as unknown as {
      monaco?: { editor: { getEditors: () => Editor[] } };
    };
    const editor = monaco?.editor.getEditors()[0];
    const selection = editor?.getSelection();
    return selection
      ? (editor?.getModel()?.getLineContent(selection.startLineNumber) ?? "")
      : "";
  });
