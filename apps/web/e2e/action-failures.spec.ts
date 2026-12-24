import { expect } from "@playwright/test";
import { createCounterScript } from "./editor";
import { test } from "./mock-chain-start";
import { goToPage } from "./projects-menu";
import { openWhenReady } from "./settled";
import { logBrowserErrors, TRANSACTION_TIMEOUT } from "./tutorial";

// A failed action resets its loading state, says why it failed, and keeps the
// dialog open with the user's input. Each test checks the forced error's text,
// to show the failure really happened.

test("create script: recovers when the request fails, then cancels", async ({
  page,
}) => {
  logBrowserErrors(page);
  await page.route(/\/scripts$/, (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  const create = page.getByRole("button", { name: "Create new script" });
  await openWhenReady(page, "/scripts", (options) =>
    expect(create).toBeEnabled(options),
  );
  await create.click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Create Script" });
  const name = dialog.getByLabel("Name");
  const submit = dialog.getByRole("button", { name: "Create" });
  await name.fill("failed-script");
  await submit.click();

  await expect(page.getByText("Failed to create script.")).toBeVisible();
  await expect(page.getByText("Failed to fetch")).toBeVisible();
  await expect(submit).toBeEnabled();
  await expect(submit).toHaveText("Create");
  await expect(name).toHaveValue("failed-script");

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});

test("compile: recovers when the request fails", async ({ page }) => {
  logBrowserErrors(page);
  await createCounterScript(page);
  await page.route(/\/scripts\/[0-9a-f-]{36}$/, (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.fallback(),
  );
  const compile = page.getByRole("button", { name: "Compile" });
  await compile.click();

  await expect(page.getByText("Script compilation failed.")).toBeVisible();
  await expect(
    page.getByText(/Compile request failed after .*: Failed to fetch/).first(),
  ).toBeVisible();
  await expect(compile).toBeEnabled();
  await expect(compile).not.toContainText("Compiling");
});

test("delete script: recovers when the request fails", async ({ page }) => {
  logBrowserErrors(page);
  await createCounterScript(page);
  await page.route(/\/scripts\/[0-9a-f-]{36}$/, (route) =>
    route.request().method() === "DELETE" ? route.abort() : route.fallback(),
  );
  await goToPage(page, "Scripts");
  const row = page.getByRole("row", { name: /counter-account/ });
  await row.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("menuitem", { name: "Delete script" }).click();
  const alert = page.getByRole("alertdialog");
  const submit = alert.getByRole("button", { name: "Delete" });
  await submit.click();

  await expect(page.getByText("Error deleting script.")).toBeVisible();
  await expect(page.getByText("Failed to fetch")).toBeVisible();
  await expect(submit).toBeEnabled();
  await expect(submit).toHaveText("Delete");

  await alert.getByRole("button", { name: "Cancel" }).click();
  await expect(alert).toBeHidden();
  // The modal hides the page behind it from the accessibility tree until then.
  await expect(row).toBeVisible();
});

test("import note: recovers from an invalid file", async ({ page }) => {
  logBrowserErrors(page);
  const add = page.getByRole("button", { name: "Add note" });
  await openWhenReady(page, "/notes", (options) =>
    expect(add).toBeEnabled(options),
  );
  await add.click();
  await page.getByRole("menuitem", { name: "Import note" }).click();
  const dialog = page.getByRole("dialog", { name: "Import Note" });
  await dialog.locator("#note-file").setInputFiles({
    name: "invalid.mno",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("not a note"),
  });
  const submit = dialog.getByRole("button", { name: "Import" });
  await submit.click();

  await expect(page.getByText("Failed to import note.")).toBeVisible({
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(submit).toBeEnabled();
  await expect(submit).toHaveText("Import");
  await expect(dialog).toBeVisible();
});
