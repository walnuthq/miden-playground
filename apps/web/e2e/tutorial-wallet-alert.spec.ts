import { expect, test } from "@playwright/test";
import { expectMockChainBadge } from "./mock-chain";
import { networkBadge, TESTNET_BADGE } from "./projects-menu";
import {
  logBrowserErrors,
  startTutorial,
  TRANSACTION_TIMEOUT,
  tutorialPanel,
} from "./tutorial";

// This browser has no Bread Wallet extension. A tutorial's first step asks to
// install it only when one of its steps signs with the wallet
// (`requiresWallet` in components/tutorials/meta.ts).
test("only tutorials that sign with Bread Wallet ask to install it", async ({
  page,
}) => {
  logBrowserErrors(page);
  const installAlert = tutorialPanel(page).root.getByText(
    "You need to install Bread Wallet.",
  );

  // Tutorial 1 funds a wallet from a faucet on the MockChain: nothing to
  // sign.
  await startTutorial(page, "Create and fund a wallet");
  await expectMockChainBadge(page);
  await expect(installAlert).toBeHidden();

  // Tutorial 3 connects the wallet in its first step.
  await startTutorial(page, "Connect a wallet and sign transactions");
  await expect(networkBadge(page)).toContainText(TESTNET_BADGE, {
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(installAlert).toBeVisible();
});
