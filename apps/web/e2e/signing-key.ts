import { expect, type Page } from "@playwright/test";
import { COMPILED, waitForEditorText } from "./editor";
import { componentRow } from "./example";
import { MOCK_TIMEOUT } from "./mock-chain";
import { selectOption, TRANSACTION_TIMEOUT } from "./tutorial";

// A wallet's signature scheme and the key that signs for it, on the MockChain
// (spec/post-quantum-wallet-tutorial.md): the Create wallet dialog's choices,
// the Rotatable Single Sig script, the upgrade to it and the account page's
// "Change signing key". Shared by mockchain-sandbox.spec.ts and tutorial 14's.

export const nonceRow = (page: Page) =>
  page.getByRole("row", { name: /^Nonce/ });

// A wallet from the Create wallet dialog with its two choices set: who signs
// (the dialog's default is Falcon) and whether its code can be replaced.
export const createWalletWith = async (
  page: Page,
  {
    name,
    scheme,
    upgradable,
  }: { name: string; scheme: "Falcon" | "ECDSA"; upgradable: boolean },
) => {
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Create new wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Create Wallet" });
  await dialog.getByRole("textbox", { name: "Name" }).fill(name);
  // Falcon and not upgradable until asked otherwise.
  await expect(
    dialog.getByRole("combobox", { name: "Signature scheme" }),
  ).toContainText("Falcon");
  const checkbox = dialog.getByRole("checkbox", { name: "Upgradable" });
  await expect(checkbox).not.toBeChecked();
  await selectOption(page, "Signature scheme", scheme);
  if (upgradable) {
    await checkbox.check();
  }
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
};

// Single Sig's `scheme` slot on the Components tab: its value, under the
// ids' meaning.
export const expectScheme = async (page: Page, id: number) => {
  const row = componentRow(page, "miden::standards::auth::singlesig::scheme");
  await expect(row).toContainText("1 = ECDSA, 2 = Falcon");
  await expect(row.getByRole("button")).toHaveText(String(id));
};

// A script of the Authentication Component type, from the Create script
// dialog's Rotatable Single Sig example: compiled as it is.
export const createAuthScript = async (page: Page, name: string) => {
  await page.goto("/scripts");
  await page.getByRole("button", { name: "Create new script" }).click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Create Script" });
  await dialog.getByLabel("Name").fill(name);
  await selectOption(page, "Type", "Authentication Component");
  await selectOption(page, "Example", "Rotatable Single Sig");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
  await waitForEditorText(page, "pub proc set_public_key");
  await page.getByRole("button", { name: "Compile" }).click();
  await expect(page.getByText(COMPILED).last()).toBeVisible({
    timeout: TRANSACTION_TIMEOUT,
  });
};

export const signatureSchemeRow = (page: Page) =>
  page.getByRole("row", { name: /^Signature scheme/ });

export const changeKeyButton = (page: Page) =>
  signatureSchemeRow(page).getByRole("button", {
    name: "Change signing key",
  });

// Previews and submits the open Upgrade Account dialog.
export const submitUpgrade = async (page: Page) => {
  const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
  await dialog.getByRole("button", { name: "Preview" }).click();
  const upgrade = dialog.getByRole("button", { name: "Upgrade" });
  await expect(upgrade).toBeEnabled({ timeout: MOCK_TIMEOUT });
  await upgrade.click();
  await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
};

// Changes the signing key of the account whose page is open, `from` one
// scheme `to` the other: the dialog offers the scheme the account doesn't
// use. The transaction is signed by the `from` key, and takes the nonce to
// `nonce`. Returns the new key's commitment, as the preview shows it.
export const changeSigningKey = async (
  page: Page,
  {
    account,
    from,
    to,
    nonce,
  }: { account: string; from: string; to: string; nonce: number },
) => {
  const dialog = page.getByRole("dialog", { name: "Change Signing Key" });
  await changeKeyButton(page).click();
  await expect(dialog.getByText(`Today it signs with ${from}.`)).toBeVisible();
  await expect(
    dialog.getByRole("combobox", { name: "Signature scheme" }),
  ).toContainText(to);
  await dialog.getByRole("button", { name: "Preview" }).click();
  const submit = dialog.getByRole("button", { name: "Change key" });
  await expect(submit).toBeEnabled({ timeout: MOCK_TIMEOUT });
  const commitment = /0x[0-9a-f]{64}/.exec(
    (await dialog.getByText(/^Commitment: 0x/).textContent()) ?? "",
  )?.[0];
  await submit.click();
  await expect(dialog).toBeHidden({ timeout: MOCK_TIMEOUT });
  await expect(
    page.getByText(`${account} now signs with its new ${to} key.`).last(),
  ).toBeVisible();
  await expect(nonceRow(page)).toHaveText(new RegExp(`^Nonce\\s*${nonce}$`), {
    timeout: MOCK_TIMEOUT,
  });
  await expect(signatureSchemeRow(page)).toContainText(to);
  return commitment;
};
