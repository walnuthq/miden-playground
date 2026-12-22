import { expect, type Page } from "@playwright/test";
import { test } from "./base-test";
import { atPhoneWidth, expectWithinWidth } from "./mobile/layout";
import { openSynced, switcher } from "./projects-menu";
import { submitDialog } from "./settled";
import {
  logBrowserErrors,
  SIGNER_KEY_PATTERN,
  TRANSACTION_TIMEOUT,
} from "./tutorial";

// A guardian wallet in a Testnet sandbox, signed by a key the Playground holds
// (lib/multisig-signer.ts): deploys one, copies its signer key, deletes it
// from the workspace, then restores it from Miden Guardian with the key alone.
// In between, it reloads a state that lost the wallet's `signerKeyHeld`.
// Needs VITE_GUARDIAN_ENDPOINT_URL (apps/web/.env.development.local) on a
// Guardian that serves Testnet.

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const newTestnetSandbox = async (page: Page) => {
  await openSynced(page, "/");
  await switcher(page).click();
  await page.getByRole("menuitem", { name: "New Testnet sandbox" }).click();
  await expect(switcher(page)).toContainText("Testnet sandbox", {
    timeout: TRANSACTION_TIMEOUT,
  });
};

const guardianRow = (page: Page) =>
  page.getByRole("row").filter({ hasText: "Guardian Wallet" });

const openCreateMenuItem = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name }).click();
};

test("guardian wallet: deploy, copy the signer key, restore by key", async ({
  page,
}) => {
  logBrowserErrors(page);
  await newTestnetSandbox(page);
  await page.goto("/accounts");

  await test.step("deploy", async () => {
    await openCreateMenuItem(page, "Deploy guardian wallet");
    const dialog = page.getByRole("dialog", { name: "Deploy Guardian Wallet" });
    await dialog.getByLabel("Name").fill("Guardian Wallet");
    await submitDialog(dialog, "Deploy", { repeatable: true });
    await expect(guardianRow(page)).toHaveCount(1);
  });

  let signerKey = "";
  await test.step("copy the signer key", async () => {
    await guardianRow(page).getByRole("link").first().click();
    await expect(page).toHaveURL(/\/accounts\/mtst1[0-9a-z]+$/);
    await page.getByRole("tab", { name: "Guardian" }).click();
    const copy = page.getByRole("button", { name: "Copy signer key" });
    await expect(copy).toBeEnabled();
    await copy.click();
    await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible();
    signerKey = await page.evaluate(() => navigator.clipboard.readText());
    expect(signerKey).toMatch(SIGNER_KEY_PATTERN);
    // The row and the page's actions fit a 320 px phone. A toast shown
    // before the resize keeps its desktop place, so the page's own width
    // isn't checked (docs/claude/phone-layout.md).
    await atPhoneWidth(page, async () => {
      await expectWithinWidth(
        page.getByRole("button", { name: "Copy signer key" }),
      );
      await expectWithinWidth(
        page.getByText("Whoever has this key controls the guardian wallet."),
      );
      await expectWithinWidth(
        page.getByRole("button", { name: "Create new transaction" }),
      );
    });
  });

  // Executing a proposal used to drop the flag from the persisted state: the
  // sync sets it again, from the key the keystore still holds.
  await test.step("get the signer key back in a state that lost its flag", async () => {
    await page.addInitScript(() => {
      const value = localStorage.getItem("state");
      if (!value || sessionStorage.getItem("signer-key-flag-dropped")) {
        return;
      }
      const state = JSON.parse(value) as {
        accounts: { multisig?: { signerKeyHeld?: boolean } }[];
      };
      const guardianWallet = state.accounts.find(({ multisig }) => multisig);
      if (!guardianWallet?.multisig?.signerKeyHeld) {
        return;
      }
      delete guardianWallet.multisig.signerKeyHeld;
      localStorage.setItem("state", JSON.stringify(state));
      sessionStorage.setItem("signer-key-flag-dropped", "1");
    });
    await page.reload();
    expect(
      await page.evaluate(() =>
        sessionStorage.getItem("signer-key-flag-dropped"),
      ),
    ).toBe("1");
    await page.getByRole("tab", { name: "Guardian" }).click();
    const copy = page.getByRole("button", { name: "Copy signer key" });
    await expect(copy).toBeEnabled();
    await copy.click();
    await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible();
    // Compared as a boolean: a failure must not print the key.
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied === signerKey).toBe(true);
  });

  await test.step("delete it from the workspace", async () => {
    await page.goto("/accounts");
    await guardianRow(page).getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("menuitem", { name: "Delete account" }).click();
    await expect(guardianRow(page)).toHaveCount(0);
  });

  await test.step("refuse a key that isn't one", async () => {
    await openCreateMenuItem(page, "Restore guardian wallet");
    const dialog = page.getByRole("dialog", {
      name: "Restore Guardian Wallet",
    });
    await dialog.getByLabel("Name").fill("Guardian Wallet");
    await dialog.getByLabel("Signer key").fill("0x1234");
    await dialog.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText("2564 hexadecimal characters")).toBeVisible();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step("restore it by key", async () => {
    await openCreateMenuItem(page, "Restore guardian wallet");
    const dialog = page.getByRole("dialog", {
      name: "Restore Guardian Wallet",
    });
    await dialog.getByLabel("Name").fill("Guardian Wallet");
    // As pasted from somewhere: a prefix and spaces are fine.
    await dialog.getByLabel("Signer key").fill(`  0x${signerKey} `);
    await submitDialog(dialog, "Restore");
    await expect(guardianRow(page)).toHaveCount(1);
    await guardianRow(page).getByRole("link").first().click();
    await page.getByRole("tab", { name: "Guardian" }).click();
    await expect(
      page.getByRole("button", { name: "Copy signer key" }),
    ).toBeEnabled();
  });
});
