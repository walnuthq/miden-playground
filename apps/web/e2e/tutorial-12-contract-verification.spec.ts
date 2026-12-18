import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { test } from "./base-test";
import { compileAndWait, replaceInEditor } from "./editor";
import { submitPreview } from "./example";
import { atPhoneWidth } from "./mobile/layout";
import { act, settled, submitDialog } from "./settled";
import {
  logBrowserErrors,
  nextStep,
  selectOption,
  startTutorial,
  TRANSACTION_TIMEOUT,
  tutorialPanel,
} from "./tutorial";

// Tutorial 12 needs no wallet: the contracts use No Auth. Compiling, exporting
// and verifying scripts go through apps/api: run it along with the dev server.
// Unzipping the exported script uses the system's `unzip`.
const procedureRow = (page: Page, procedure: string) =>
  page
    .getByRole("row")
    .filter({ has: page.getByText(procedure, { exact: true }) })
    // The innermost row: the component's row contains its procedures table.
    .last();

test("tutorial 12: contract verification", async ({ page }) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startTutorial(page, "Contract verification");
  await expect(page).toHaveURL(/\/scripts$/);
  // The script name has a random suffix, unique to this run.
  const scriptName = (await panel.root
    .locator("strong")
    .filter({ hasText: /^counter-account-/ })
    .first()
    .textContent())!;
  const workDir = await mkdtemp(path.join(tmpdir(), "contract-verification-"));

  try {
    await test.step("1. create the counter contract script", async () => {
      await page.getByRole("button", { name: "Create new script" }).click();
      const dialog = page
        .getByRole("dialog")
        .filter({ hasText: "Create Script" });
      await dialog.getByLabel("Name").fill(scriptName);
      await selectOption(page, "Type", "Account Component");
      await selectOption(page, "Example", "Counter Contract");
      await dialog.getByRole("button", { name: "Create" }).click();
      // An API script: its id is a UUID.
      await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
      await nextStep(page);
    });

    await test.step("2. add reset_count and compile", async () => {
      // The step shows the number unique to this run, which keeps this
      // run's code unverified until step 6.
      const runLine = (await panel.root
        .locator("strong")
        .filter({ hasText: /^push\.\d+ drop$/ })
        .first()
        .textContent())!;
      // Typed after increment_count, the template's last procedure.
      await replaceInEditor(
        page,
        "    # => [new_count, pad(15)]\nend",
        [
          "    # => [new_count, pad(15)]",
          "end",
          "",
          "@account_procedure",
          "pub proc reset_count()",
          `    ${runLine}`,
          "    padw push.COUNT_KEY push.COUNT_MAP_SLOT[0..2]",
          "    exec.native_account::set_map_item",
          "    dropw",
          "    exec.sys::truncate_stack",
          "end",
        ].join("\n"),
      );
      await compileAndWait(page);
      await page.getByRole("tab", { name: "Manifest" }).click();
      // Listed under "Package exports".
      await expect(
        page.getByRole("row", { name: /^reset_count\b/ }),
      ).toBeVisible();
      await nextStep(page);
    });

    await test.step("3. deploy the counter contract", async () => {
      await panel.openLink("accounts page", /\/accounts$/);
      await page.getByRole("button", { name: "Create new account" }).click();
      await page.getByRole("menuitem", { name: "Deploy account" }).click();
      const dialog = page
        .getByRole("dialog")
        .filter({ hasText: "Deploy Account" });
      await dialog.getByLabel("Name").fill("My Counter");
      // The script compiled in step 2, named with the run's id.
      await dialog
        .getByText("Account Component", { exact: true })
        .locator("xpath=following::button[@role='combobox'][1]")
        .click();
      await page
        .getByRole("option", { name: /^counter-account-[a-z]+$/ })
        .click();
      await submitDialog(dialog, "Deploy", { repeatable: true });
      await nextStep(page);
    });

    await test.step("4. import the unverified contract", async () => {
      // A deploy too.
      const link = panel.root
        .locator("a")
        .filter({ hasText: /^open its "Components" tab$/ })
        .first();
      await act(
        page,
        "the contract to be imported",
        () => panel.root.getByRole("button", { name: "Import" }).click(),
        async () =>
          /\/accounts\/mtst1/.test(
            (await link.getAttribute("href", { timeout: 1_000 })) ?? "",
          ),
        { repeatable: true },
      );
      await panel.openLink(
        'open its "Components" tab',
        /\/accounts\/mtst1[0-9a-z]+\?tab=components$/,
      );
      await expect(
        page.getByText(
          "This account has no verified custom account components",
          // The tutorial panel quotes it too.
          { exact: true },
        ),
      ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
      await nextStep(page);
    });

    await test.step("5. export the script", async () => {
      await panel.openLink("scripts page", /\/scripts$/);
      await page
        .getByRole("row")
        .filter({ hasText: scriptName })
        .getByRole("button", { name: "Open menu" })
        .click();
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("menuitem", { name: "Export script" }).click();
      const archive = path.join(workDir, `${scriptName}.zip`);
      await (await downloadPromise).saveAs(archive);
      execFileSync("unzip", [
        "-q",
        archive,
        "-d",
        path.join(workDir, "project"),
      ]);
      await nextStep(page);
    });

    await test.step("6. verify the imported contract", async () => {
      await panel.openLink(
        'imported contract\'s "Components" tab',
        /\/accounts\/mtst1[0-9a-z]+\?tab=components$/,
      );
      await page
        .getByRole("button", { name: "Verify account component" })
        .click();
      const dialog = page
        .getByRole("dialog")
        .filter({ hasText: "Verify Account Component" });
      await dialog
        .locator("#project-dir")
        .setInputFiles(path.join(workDir, "project"));
      await dialog.getByRole("button", { name: "Verify", exact: true }).click();
      // Completes once the verification service knows the contract's code.
      await nextStep(page);
    });

    await test.step("7. increment, then reset the verified contract", async () => {
      await expect(procedureRow(page, "reset_count")).toBeVisible({
        timeout: TRANSACTION_TIMEOUT,
      });
      // The contract's address fits a 320 px phone's panel: its name is cut
      // short rather than making the panel scroll sideways, the copy button
      // off screen.
      await atPhoneWidth(page, async () => {
        await expect(
          panel.root.getByText("(Unverified Contract)"),
        ).toBeVisible();
        await expect
          .poll(() =>
            panel.root
              .locator(".overflow-y-auto")
              .evaluate((element) => element.scrollWidth - element.clientWidth),
          )
          .toBeLessThanOrEqual(0);
      });
      await procedureRow(page, "increment_count")
        .getByRole("button", { name: "Invoke" })
        .click();
      await submitPreview(page, "increment_count");
      await expect(
        page.getByText("Transaction submitted.").first(),
      ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
      await procedureRow(page, "reset_count")
        .getByRole("button", { name: "Invoke" })
        .click();
      await submitPreview(page, "reset_count");
      // Completes once both transactions are committed and the count is 0.
      // Tutorial 13 follows.
      await settled(
        page,
        "both transactions to be committed",
        () => panel.nextTutorialButton.isEnabled({ timeout: 1_000 }),
        { timeout: 2 * TRANSACTION_TIMEOUT },
      );
    });
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
});
