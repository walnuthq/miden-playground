import { expect, type Page } from "@playwright/test";
import { test } from "../base-test";
import { compileAndWait, waitForEditorText } from "../editor";
import {
  componentRow,
  deployCounter,
  importAccount,
  invoke,
  previewDialog,
  previewed,
  TESTNET_COUNTER_ADDRESS,
} from "../example";
import { expectNewMockChainSandbox, MOCK_SUBMIT } from "../mock-chain";
import { test as mockChainTest } from "../mock-chain-start";
import { openWhenReady, submitDialog } from "../settled";
import { logBrowserErrors, TRANSACTION_TIMEOUT } from "../tutorial";
import {
  expectHeaderFits,
  expectNoHorizontalOverflow,
  expectWithinDialog,
  expectWithinWidth,
  navigateWithSidebar,
} from "./layout";

// The collapsed console: its header bar only (as in script-layout.spec.ts).
const COLLAPSED_HEIGHT = 52;

const consoleHeight = async (page: Page) =>
  (await page.getByRole("region", { name: "Editor Console" }).boundingBox())
    ?.height ?? 0;

// Starts a MockChain sandbox from the home page's third card: a phone's
// switcher is in the sidebar's sheet.
const startMockChainSandbox = async (page: Page) => {
  const create = page.getByRole("button", {
    name: "Create new MockChain sandbox",
  });
  await openWhenReady(page, "/", (options) =>
    expect(create).toBeEnabled(options),
  );
  await expectNoHorizontalOverflow(page);
  await expectWithinWidth(create);
  await create.click();
  await expectNewMockChainSandbox(page);
  await expectNoHorizontalOverflow(page);
  await expectHeaderFits(page);
};

const expectEveryPageFits = async (page: Page) => {
  for (const [title, url] of [
    ["Accounts", /\/accounts$/],
    ["Transactions", /\/transactions$/],
    ["Notes", /\/notes$/],
    ["Scripts", /\/scripts$/],
    ["Home", /\/$/],
  ] as const) {
    await navigateWithSidebar(page, title, url);
    await expectNoHorizontalOverflow(page);
    await expectHeaderFits(page);
  }
};

// What a Testnet sandbox shows and a MockChain one doesn't: the header's
// wallet button, and the prompt to verify an account's components. On an
// imported account: nothing is deployed.
test("mobile: a Testnet account fits the screen", async ({ page }) => {
  logBrowserErrors(page);
  await importAccount(page, "Counter Contract", TESTNET_COUNTER_ADDRESS);
  await expectWithinWidth(
    page.getByRole("button", { name: "Open menu" }).first(),
  );
  await expectWithinWidth(
    page.locator("header").getByRole("button", { name: "Select Wallet" }),
  );
  await expectNoHorizontalOverflow(page);

  await page
    .getByRole("cell", { name: "Counter Contract", exact: true })
    .click();
  await expect(page).toHaveURL(/\/accounts\/mtst1[0-9a-z_]+$/);
  await expectNoHorizontalOverflow(page);
  await page.getByRole("tab", { name: "Components" }).click();
  const verify = page
    .getByRole("button", { name: "Verify account component" })
    .first();
  await verify.scrollIntoViewIfNeeded();
  await expectWithinWidth(verify);
  await expectNoHorizontalOverflow(page);
  // The header holds the wallet button on every page.
  await expectEveryPageFits(page);
});

// A sandbox on a phone, holding a deployed counter: every page fits the
// screen, and the controls desktop layouts used to push off it stay on it.
// Pages are opened from the sidebar rather than reloaded: a reload starts the
// Miden client again, which takes about 30 s in WebKit against production.
mockChainTest("mobile: a sandbox fits the screen", async ({ page }) => {
  logBrowserErrors(page);

  await test.step("deploy a counter in a sandbox", async () => {
    await startMockChainSandbox(page);
    // Upgradable, for the Upgrade button below.
    await deployCounter(page, { upgradable: true, submit: MOCK_SUBMIT });
    await expectNoHorizontalOverflow(page);
    await expectHeaderFits(page);
  });

  await test.step("the account's components keep Invoke on screen", async () => {
    await page.getByRole("tab", { name: "Components" }).click();
    // A nested table goes under its label on a phone.
    await expect(
      page.getByText("Procedures", { exact: true }).first(),
    ).toBeVisible();
    const invokeButtons = page.getByRole("button", { name: "Invoke" });
    await expect(invokeButtons.first()).toBeVisible();
    for (const button of await invokeButtons.all()) {
      await expectWithinWidth(button);
    }
    const result = componentRow(page, "get_count").getByRole("cell").last();
    await expect(async () => {
      await invoke(page, "get_count");
      await expect(result).toHaveText(/^0\s*Invoke$/, { timeout: 10_000 });
    }).toPass({ timeout: TRANSACTION_TIMEOUT });
    await expectNoHorizontalOverflow(page);
  });

  await test.step("a state-changing Invoke's preview fits, Submit on screen", async () => {
    await invoke(page, "increment_count");
    const dialog = previewDialog(page, "increment_count");
    await previewed(dialog, dialog.getByText("Storage changes:"), MOCK_SUBMIT);
    const cycles = dialog.getByText(/VM cycles in total/);
    await cycles.scrollIntoViewIfNeeded();
    await expectWithinWidth(cycles);
    const submit = dialog.getByRole("button", { name: "Submit" });
    await submit.scrollIntoViewIfNeeded();
    await expectWithinWidth(submit);
    await expectNoHorizontalOverflow(page);
    await submitDialog(dialog, "Submit", MOCK_SUBMIT);
    const result = componentRow(page, "get_count").getByRole("cell").last();
    await expect(async () => {
      await invoke(page, "get_count");
      await expect(result).toHaveText(/^1\s*Invoke$/, { timeout: 10_000 });
    }).toPass({ timeout: TRANSACTION_TIMEOUT });
  });

  // A map slot's entries go under the slot, not into its Value column: both
  // the key and the value stay on screen.
  await test.step("the count map's entry fits", async () => {
    const entry = page
      .getByRole("columnheader", { name: "Key" })
      .locator("xpath=ancestor::table[1]")
      .getByRole("button");
    await expect(entry).toHaveCount(2, { timeout: TRANSACTION_TIMEOUT });
    for (const button of await entry.all()) {
      await button.scrollIntoViewIfNeeded();
      await expectWithinWidth(button);
    }
    await expectNoHorizontalOverflow(page);
  });

  // The account carries the Upgrade Manager
  // (spec/account-upgrades.md): its code commitment wraps rather than push
  // the Upgrade button off the screen, and the dialog fits.
  await test.step("the Upgrade button and dialog fit", async () => {
    await page.getByRole("tab", { name: "Information" }).click();
    const upgrade = page.getByRole("button", { name: "Upgrade", exact: true });
    await expect(upgrade).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
    await expectWithinWidth(upgrade);
    // The ID wraps rather than widen the table, which would scroll sideways.
    const id = page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: "ID", exact: true }) });
    await expectWithinWidth(id.getByRole("button"));
    await expectNoHorizontalOverflow(page);
    await upgrade.click();
    const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
    // Nothing was recompiled: the new code is the account's.
    await expect(dialog.getByText("Already up to date.")).toBeVisible({
      timeout: TRANSACTION_TIMEOUT,
    });
    await expect(
      dialog.getByRole("button", { name: "Preview" }),
    ).toBeDisabled();
    for (const name of ["Cancel", "Preview"]) {
      const button = dialog.getByRole("button", { name });
      await button.scrollIntoViewIfNeeded();
      await expectWithinWidth(button);
    }
    await expectNoHorizontalOverflow(page);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step("every page fits, opened from the sidebar", async () => {
    await expectEveryPageFits(page);
  });

  await test.step("the accounts table keeps its row menu on screen", async () => {
    await navigateWithSidebar(page, "Accounts", /\/accounts$/);
    await expectWithinWidth(
      page.getByRole("button", { name: "Open menu" }).first(),
    );
  });

  await test.step("the script editor has the screen's width", async () => {
    await navigateWithSidebar(page, "Scripts", /\/scripts$/);
    await page
      .getByRole("cell", { name: "counter-account", exact: true })
      .click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]+$/);
    // A files menu instead of the Explorer's file tree.
    await expect(page.getByRole("navigation", { name: "Files" })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Files" }).click();
    await page.getByRole("menuitem", { name: "miden-project.toml" }).click();
    const manifestTab = page.getByRole("tab", { name: "miden-project.toml" });
    await expect(manifestTab).toHaveAttribute("aria-selected", "true");
    // The tabs row scrolls to the file opened.
    await expectWithinWidth(manifestTab);
    // The console starts collapsed, and compiling opens it.
    await expect
      .poll(() => consoleHeight(page))
      .toBeLessThanOrEqual(COLLAPSED_HEIGHT);
    await compileAndWait(page);
    await expect.poll(() => consoleHeight(page)).toBeGreaterThan(100);
    await expectNoHorizontalOverflow(page);
    await expectHeaderFits(page);
  });

  await test.step("a note's Simulate tab fits, on the simulated account", async () => {
    await navigateWithSidebar(page, "Scripts", /\/scripts$/);
    await page
      .getByRole("cell", { name: "increment-note", exact: true })
      .click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]+$/);
    const editorConsole = page.getByRole("region", {
      name: "Editor Console",
    });
    await editorConsole.getByRole("tab", { name: "Simulate" }).click();
    // Both dropdowns' lists stay on screen.
    const pick = async (trigger: string, option: string) => {
      const item = page.getByRole("menuitemradio", {
        name: option,
        exact: true,
      });
      // The editor, still loading above the console, can move the layout,
      // which closes an open list: open it again.
      await expect(async () => {
        if (!(await item.isVisible())) {
          await editorConsole
            .getByRole("button", { name: trigger })
            .click({ timeout: 2_000 });
        }
        await expectWithinWidth(item);
        await item.click({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await expectWithinWidth(
        editorConsole.getByRole("button", { name: option }),
      );
    };
    await pick("Select account", "Simulated account");
    // A row of the note's assets and one of the vault's: the simulated asset
    // is picked.
    for (const label of ["Note", "Vault"]) {
      const rows = editorConsole.getByRole("group", {
        name: `${label} assets`,
      });
      await rows.getByRole("button", { name: "Add asset" }).click();
      await expectWithinWidth(rows.getByLabel(`${label} amount 1`));
      await expectWithinWidth(
        rows.getByRole("button", { name: `Remove ${label} asset 1` }),
      );
      await expectWithinWidth(rows.getByRole("button", { name: "SIM" }));
      await expectWithinWidth(rows.getByRole("button", { name: "New asset" }));
    }
    // The simulated account's storage, under the form.
    const counter = editorConsole.getByRole("region", {
      name: "Simulated account counter-account",
    });
    // Its switch, which makes the dependency a foreign account.
    await expectWithinWidth(
      counter.getByRole("switch", { name: "Foreign account" }),
    );
    await expectWithinWidth(counter.getByText("Foreign account"));
    await counter.getByRole("button", { name: "Add entry" }).click();
    const slot = "counter_account::count_map";
    await expectWithinWidth(counter.getByLabel(`${slot} key 1`));
    await expectWithinWidth(counter.getByLabel(`${slot} value 1`));
    await expectWithinWidth(
      editorConsole.getByRole("button", { name: "Simulate", exact: true }),
    );
    await expectNoHorizontalOverflow(page);
    await expectHeaderFits(page);
  });

  await test.step("the sandbox saves as a project from the sheet", async () => {
    await navigateWithSidebar(page, "Accounts", /\/accounts$/);
    await page
      .locator("header")
      .getByRole("button", { name: "Toggle Sidebar" })
      .click();
    const sidebar = page.locator(
      '[data-sidebar="sidebar"][data-mobile="true"]',
    );
    await sidebar.getByRole("button", { name: /Miden Playground/ }).click();
    await page.getByRole("menuitem", { name: "Projects" }).click();
    await page.getByRole("menuitem", { name: "Save", exact: true }).click();
    // The sheet closes for the dialog, which fits the screen.
    await expect(sidebar).toBeHidden();
    const dialog = page.getByRole("dialog", { name: "Save Project" });
    await expect(dialog.getByLabel("Name")).toHaveValue("MockChain sandbox");
    await expectNoHorizontalOverflow(page);
    await expectWithinWidth(dialog.getByRole("button", { name: "Save" }));
    await dialog.getByLabel("Name").fill("Phone counter");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Project saved.")).toBeVisible();
    await expect(dialog).toBeHidden();
    await page
      .locator("header")
      .getByRole("button", { name: "Toggle Sidebar" })
      .click();
    await expect(sidebar).toContainText("Phone counter");
    await expectNoHorizontalOverflow(page);
  });
});

// What only the MockChain has: wallets the Playground creates itself, whose
// authentication component and signing key it can change.
mockChainTest(
  "mobile: a MockChain sandbox fits the screen",
  async ({ page }) => {
    logBrowserErrors(page);
    await startMockChainSandbox(page);

    await test.step("a wallet's dialog and row fit", async () => {
      await page.getByRole("button", { name: "Create new account" }).click();
      const item = page.getByRole("menuitem", { name: "Create new wallet" });
      await expectWithinWidth(item);
      await item.click();
      const dialog = page.getByRole("dialog", { name: "Create Wallet" });
      // The signature scheme and the Upgradable box: an ECDSA wallet with the
      // Upgrade Manager.
      const scheme = dialog.getByRole("combobox", { name: "Signature scheme" });
      await expectWithinWidth(scheme);
      await scheme.click();
      const ecdsa = page.getByRole("option", { name: "ECDSA", exact: true });
      await expectWithinWidth(ecdsa);
      await ecdsa.click();
      await expect(scheme).toContainText("ECDSA");
      const upgradable = dialog.getByRole("checkbox", { name: "Upgradable" });
      await expectWithinWidth(upgradable);
      await expectWithinWidth(dialog.getByText(/Adds the Upgrade Manager/));
      await upgradable.check();
      await expectNoHorizontalOverflow(page);
      const submit = dialog.getByRole("button", { name: "Create" });
      await submit.scrollIntoViewIfNeeded();
      await expectWithinWidth(submit);
      await submitDialog(dialog, "Create", MOCK_SUBMIT);
      await expectWithinWidth(
        page.getByRole("button", { name: "Open menu" }).first(),
      );
      await expectNoHorizontalOverflow(page);
    });

    await test.step("the wallet's page fits, under its own prefix", async () => {
      await page
        .getByRole("cell", { name: /^mmck1/ })
        .first()
        .click();
      await expect(page).toHaveURL(/\/accounts\/mmck1[0-9a-z]+$/);
      // The account's code commitment, as a note shows its script root, with
      // the Upgrade button once the code is known to have `upgrade`.
      await expect(
        page
          .getByRole("row")
          .filter({ hasText: "Code commitment" })
          .getByRole("cell")
          .last(),
      ).toHaveText(/^0x[0-9a-f]{64}(Upgrade)?$/);
      await expectNoHorizontalOverflow(page);
      await expectHeaderFits(page);
    });

    await test.step("its components fit: the scheme slot reads ECDSA", async () => {
      const upgrade = page.getByRole("button", {
        name: "Upgrade",
        exact: true,
      });
      await expect(upgrade).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
      await expectWithinWidth(upgrade);
      await page.getByRole("tab", { name: "Components" }).click();
      await expect(
        page.getByText("Upgrade Manager", { exact: true }),
      ).toBeVisible();
      const description = page.getByText("1 = ECDSA, 2 = Falcon");
      await description.scrollIntoViewIfNeeded();
      await expectWithinWidth(description);
      const value = componentRow(
        page,
        "miden::standards::auth::singlesig::scheme",
      ).getByRole("button");
      await expect(value).toHaveText("1");
      await expectWithinWidth(value);
      await expectNoHorizontalOverflow(page);
    });

    // spec/post-quantum-wallet-tutorial.md, PR B: the Create script dialog's
    // widest type and its example, then the Upgrade dialog's two rows.
    await test.step("an Authentication Component script: its dialog fits", async () => {
      await navigateWithSidebar(page, "Scripts", /\/scripts$/);
      await page.getByRole("button", { name: "Create new script" }).click();
      const dialog = page
        .getByRole("dialog")
        .filter({ hasText: "Create Script" });
      await dialog.getByLabel("Name").fill("phone-auth");
      const [type, example] = await dialog.getByRole("combobox").all();
      if (!type || !example) {
        throw new Error("the dialog has a Type and an Example select");
      }
      await type.click();
      const typeOption = page.getByRole("option", {
        name: "Authentication Component",
        exact: true,
      });
      await expectWithinWidth(typeOption);
      await typeOption.click();
      await expect(type).toContainText("Authentication Component");
      await expectWithinDialog(type, dialog);
      await example.click();
      const exampleOption = page.getByRole("option", {
        name: "Rotatable Single Sig",
        exact: true,
      });
      await expectWithinWidth(exampleOption);
      await exampleOption.click();
      await expect(example).toContainText("Rotatable Single Sig");
      await expectWithinDialog(example, dialog);
      await expectNoHorizontalOverflow(page);
      await dialog.getByRole("button", { name: "Create" }).click();
      await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
      await waitForEditorText(page, "pub proc set_public_key");
      await compileAndWait(page);
      await expectNoHorizontalOverflow(page);
    });

    await test.step("the wallet's auth component is upgraded to it: the dialog fits", async () => {
      await navigateWithSidebar(page, "Accounts", /\/accounts$/);
      await page
        .getByRole("cell", { name: /^mmck1/ })
        .first()
        .click();
      await expect(page).toHaveURL(/\/accounts\/mmck1[0-9a-z]+$/);
      await page.getByRole("button", { name: "Upgrade", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
      const auth = dialog.getByRole("combobox", { name: "Auth Component" });
      await expect(auth).toContainText("Single Sig");
      await expectWithinDialog(auth, dialog);
      await expectWithinDialog(
        dialog.getByText(
          "The account has no account component of yours to upgrade.",
        ),
        dialog,
      );
      await auth.click();
      const option = page.getByRole("option", {
        name: "phone-auth",
        exact: true,
      });
      await expectWithinWidth(option);
      await option.click();
      await expect(auth).toContainText("phone-auth");
      await expect(
        dialog.getByText("The new code declares the account's storage slots."),
      ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
      for (const label of ["Current:", "New:"]) {
        await expectWithinDialog(
          dialog.locator("p").filter({ hasText: label }),
          dialog,
        );
      }
      const preview = dialog.getByRole("button", { name: "Preview" });
      await preview.scrollIntoViewIfNeeded();
      await expectWithinDialog(preview, dialog);
      await preview.click();
      const upgrade = dialog.getByRole("button", { name: "Upgrade" });
      await expect(upgrade).toBeEnabled({ timeout: TRANSACTION_TIMEOUT });
      await expectWithinDialog(upgrade, dialog);
      await submitDialog(dialog, "Upgrade", MOCK_SUBMIT);
      await expectNoHorizontalOverflow(page);
    });

    await test.step("its Components tab lists the script, within the screen", async () => {
      await page.getByRole("tab", { name: "Components" }).click();
      const link = page
        .getByRole("tabpanel", { name: "Components" })
        .getByRole("link", { name: "phone-auth" });
      await link.scrollIntoViewIfNeeded();
      await expectWithinWidth(link);
      await expectWithinWidth(
        componentRow(page, "set_public_key").getByText("set_public_key"),
      );
      await expect(page.getByText("Not on the account")).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
    });

    // PR C: the Signature scheme row's button and the Change Signing Key
    // dialog, before and after its preview.
    await test.step("its key changes to Falcon: the row and the dialog fit", async () => {
      await page.getByRole("tab", { name: "Information" }).click();
      const row = page.getByRole("row", { name: /^Signature scheme/ });
      await expect(row).toContainText("ECDSA");
      const change = row.getByRole("button", { name: "Change signing key" });
      await expect(change).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
      await change.scrollIntoViewIfNeeded();
      await expectWithinWidth(change);
      await change.click();
      const dialog = page.getByRole("dialog", { name: "Change Signing Key" });
      const scheme = dialog.getByRole("combobox", { name: "Signature scheme" });
      await expect(scheme).toContainText("Falcon");
      await expectWithinDialog(scheme, dialog);
      const preview = dialog.getByRole("button", { name: "Preview" });
      await expectWithinDialog(preview, dialog);
      await preview.click();
      const submit = dialog.getByRole("button", { name: "Change key" });
      await expect(submit).toBeEnabled({ timeout: TRANSACTION_TIMEOUT });
      await expectWithinDialog(
        dialog.locator("p").filter({ hasText: "Commitment:" }),
        dialog,
      );
      await submit.scrollIntoViewIfNeeded();
      await expectWithinDialog(submit, dialog);
      await expectNoHorizontalOverflow(page);
      await submitDialog(dialog, "Change key", MOCK_SUBMIT);
      await expect(row).toContainText("Falcon", {
        timeout: TRANSACTION_TIMEOUT,
      });
      await expectNoHorizontalOverflow(page);
    });
  },
);
