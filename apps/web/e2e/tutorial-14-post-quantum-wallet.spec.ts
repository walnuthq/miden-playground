import { expect, type Page } from "@playwright/test";
import {
  expectMockChainBadge,
  leaveAndResume,
  MOCK_ACCOUNT_URL,
  MOCK_TIMEOUT,
} from "./mock-chain";
import { test } from "./mock-chain-start";
import {
  changeKeyButton,
  changeSigningKey,
  createAuthScript,
  createWalletWith,
  expectScheme,
  nonceRow,
  signatureSchemeRow,
  submitUpgrade,
} from "./signing-key";
import {
  logBrowserErrors,
  nextStep,
  selectOption,
  startTutorial,
  tutorialPanel,
} from "./tutorial";

// Tutorial 14 (spec/post-quantum-wallet-tutorial.md, PR D) runs on the
// MockChain and needs no wallet: the Playground generates and holds the
// wallet's keys. The script is compiled through apps/api: run it along with
// the dev server. The keys live in the client's store, so a left and resumed
// tutorial must give them back: after the upgrade (the ECDSA key then signs
// the key change) and after the key change (the Falcon key then signs a
// second one).
const TITLE = "Upgrade a wallet to post-quantum signatures";
const WALLET = "My Wallet";
const SCRIPT_NAME = "rotatable-auth";

const openWallet = async (page: Page) => {
  await page.goto("/accounts");
  await page.getByRole("cell", { name: WALLET, exact: true }).click();
  await expect(page).toHaveURL(MOCK_ACCOUNT_URL);
};

// Opens the Upgrade Account dialog on the wallet's page with the script as
// its auth component, once the new code passes the layout check.
const openUpgradeToScript = async (page: Page) => {
  await page.getByRole("button", { name: "Upgrade", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
  await selectOption(page, "Auth Component", SCRIPT_NAME);
  await expect(
    dialog.getByText("The new code declares the account's storage slots."),
  ).toBeVisible({ timeout: MOCK_TIMEOUT });
  return dialog;
};

test("tutorial 14: upgrade a wallet to post-quantum signatures", async ({
  page,
  realNetworks,
}) => {
  logBrowserErrors(page);
  const panel = tutorialPanel(page);
  await startTutorial(page, TITLE);
  // On a MockChain of its own.
  await expectMockChainBadge(page);
  await expect(page).toHaveURL(/\/accounts$/);

  await test.step("1. a Falcon wallet gets a hint, an upgradable ECDSA one completes it", async () => {
    await createWalletWith(page, {
      name: "Falcon Wallet",
      scheme: "Falcon",
      upgradable: true,
    });
    await expect(
      panel.root.getByText("Falcon Wallet was created with Falcon."),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expect(panel.nextStepButton).toBeDisabled();
    await createWalletWith(page, {
      name: WALLET,
      scheme: "ECDSA",
      upgradable: true,
    });
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("2. its page: ECDSA, and no way to change the key", async () => {
    await panel.openLink("Open your wallet's page", MOCK_ACCOUNT_URL);
    await expect(signatureSchemeRow(page)).toHaveText(
      /^Signature scheme\s*ECDSA$/,
    );
    await expect(changeKeyButton(page)).toHaveCount(0);
    await page.getByRole("tab", { name: "Components" }).click();
    await expectScheme(page, 1);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("3. compile the Rotatable Single Sig unchanged", async () => {
    await expect(panel.nextStepButton).toBeDisabled();
    await createAuthScript(page, SCRIPT_NAME);
    // The quote of set_public_key is found in the script's source.
    await expect(
      panel.root.getByRole("button", { name: "Show in editor" }),
    ).toBeVisible();
    await nextStep(page);
  });

  await test.step("4. upgrade the wallet to it, signed by the ECDSA key", async () => {
    await panel.openLink("Open your wallet's page", MOCK_ACCOUNT_URL);
    const dialog = await openUpgradeToScript(page);
    // Cancelling leaves the step undone: it completes from the code.
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(panel.nextStepButton).toBeDisabled();
    await openUpgradeToScript(page);
    await submitUpgrade(page);
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*2$/, {
      timeout: MOCK_TIMEOUT,
    });
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("resume after step 4: the ECDSA key is still held", async () => {
    // Tutorial 1 runs on a MockChain of its own: this one's chain and store
    // are replaced, then given back.
    await leaveAndResume(page, {
      tutorial: TITLE,
      via: "Create and fund a wallet",
      step: 5,
      landed: async () => {
        await expectMockChainBadge(page);
        await expect(page.getByRole("row", { name: /MDN Faucet/ })).toBeVisible(
          {
            timeout: MOCK_TIMEOUT,
          },
        );
      },
    });
    await openWallet(page);
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*2$/, {
      timeout: MOCK_TIMEOUT,
    });
    await expect(signatureSchemeRow(page)).toContainText("ECDSA");
    // Shown only once the keystore answers that it holds the key in
    // `pub_key`.
    await expect(changeKeyButton(page)).toBeVisible({ timeout: MOCK_TIMEOUT });
  });

  await test.step("5. switch to Falcon, signed by the resumed ECDSA key", async () => {
    await expect(panel.nextStepButton).toBeDisabled();
    await changeSigningKey(page, {
      account: WALLET,
      from: "ECDSA",
      to: "Falcon",
      nonce: 3,
    });
    await page.getByRole("tab", { name: "Components" }).click();
    await expectScheme(page, 2);
    await nextStep(page, { timeout: MOCK_TIMEOUT });
  });

  await test.step("resume after step 5: the Falcon key is still held", async () => {
    // Another MockChain, whose setup builds three accounts.
    await leaveAndResume(page, {
      tutorial: TITLE,
      via: "Transfer assets between wallets",
      step: 6,
      landed: async () => {
        await expectMockChainBadge(page);
        await expect(page.getByRole("row", { name: /Wallet B/ })).toBeVisible({
          timeout: MOCK_TIMEOUT,
        });
      },
    });
  });

  const back = panel.root.getByRole("button", {
    name: "Back to tutorials list",
  });

  await test.step("6. the wallet's page: same wallet, Falcon", async () => {
    // The last tutorial: no "Next tutorial".
    await expect(back).toBeDisabled();
    await panel.openLink("Open your wallet's page", MOCK_ACCOUNT_URL);
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*3$/, {
      timeout: MOCK_TIMEOUT,
    });
    await expect(signatureSchemeRow(page)).toContainText("Falcon");
    await expect(back).toBeEnabled({ timeout: MOCK_TIMEOUT });
    await expect(panel.root.getByText("This tutorial left out:")).toBeVisible();
  });

  await test.step("the Falcon key signs a second key change", async () => {
    await expect(changeKeyButton(page)).toBeVisible({ timeout: MOCK_TIMEOUT });
    await changeSigningKey(page, {
      account: WALLET,
      from: "Falcon",
      to: "ECDSA",
      nonce: 4,
    });
    await page.getByRole("tab", { name: "Components" }).click();
    await expectScheme(page, 1);
    // A visit completes the last step: the change back leaves it done.
    await expect(back).toBeEnabled();
  });

  await test.step("the end: back to the home page, on Testnet", async () => {
    // As far as the request to its node, refused here:
    // `resume-tutorial.spec.ts` covers a Testnet sandbox reached from a
    // MockChain tutorial.
    await realNetworks.leaveForTestnet(page, () => back.click());
    await expect(page).toHaveURL(/\/$/);
    await expect(panel.root).toBeHidden();
  });
});
