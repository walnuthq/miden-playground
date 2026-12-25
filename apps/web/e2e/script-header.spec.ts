import { expect } from "@playwright/test";
import {
  compileAndWait,
  createCounterScript,
  replaceInEditor,
  scriptHeader,
} from "./editor";
import { MOCK_CHAIN_BADGE } from "./mock-chain";
import { test } from "./mock-chain-start";
import { networkBadge } from "./projects-menu";
import { logBrowserErrors, TRANSACTION_TIMEOUT } from "./tutorial";

test("script: name, dirty state and status in the header", async ({ page }) => {
  logBrowserErrors(page);
  const header = scriptHeader(page);
  const compile = () => page.getByRole("button", { name: "Compile" }).click();

  await test.step("a built-in script", async () => {
    await page.goto("/scripts/auth-no-auth");
    await expect(header.name).toHaveText("auth-no-auth");
    await expect(header.status).toHaveText("Compiled");
    await expect(header.dirty).toHaveCount(0);
    // Next to the status, which is a badge of the header too.
    await expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE);
  });

  await test.step("a user's script: its name, not its UUID", async () => {
    await createCounterScript(page);
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
    await expect(header.name).toHaveText("counter-account");
    await expect(header.status).toHaveText("Draft");
    await compile();
    await expect(header.status).toHaveText("Compiled", {
      timeout: TRANSACTION_TIMEOUT,
    });
    await expect(header.dirty).toHaveCount(0);
  });

  await test.step("an edit makes it a draft", async () => {
    await replaceInEditor(
      page,
      "pub proc get_count() -> felt\n",
      "pub proc get_count() -> felt\n    bogus_instruction\n",
    );
    await expect(header.status).toHaveText("Draft");
    await expect(header.dirty).toBeVisible();
  });

  await test.step("a failed compile", async () => {
    await compile();
    await expect(header.status).toHaveText("Error", {
      timeout: TRANSACTION_TIMEOUT,
    });
    await expect(header.dirty).toHaveCount(0);
  });

  await test.step("a successful compile", async () => {
    await replaceInEditor(page, "    bogus_instruction\n", "");
    await expect(header.dirty).toBeVisible();
    await compileAndWait(page);
    await expect(header.status).toHaveText("Compiled");
    await expect(header.dirty).toHaveCount(0);
  });
});
