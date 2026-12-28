import { expect, test } from "./bread";
import {
  availableUsdcx,
  breadUsdcxBalance,
  sendAllUsdcx,
  walletAddress,
} from "./bread-wallet";
import { TRANSACTION_TIMEOUT } from "./tutorial";

// The steps `pnpm qa-wallet fund` (scripts/mainnet-qa-wallet.ts) goes through
// with real funds, here between two new Testnet wallets: it only runs when the
// Mainnet QA wallet needs a top-up, so a Bread redesign breaks it unnoticed.
// Opt-in: it tests Bread's own Send screens, never the Playground, so it only
// fails when Bread changes. Run it after a Bread Wallet bump and before a
// top-up.
test.skip(
  process.env.E2E_BREAD_SEND !== "1",
  "Opt-in: set E2E_BREAD_SEND=1 (after a Bread Wallet bump, before a QA wallet top-up)",
);
test.skip(
  !!process.env.BREAD_PROFILE_DIR,
  "It sends the wallet's whole balance: never from a configured profile",
);

test("a wallet sends its whole USDCX balance to another wallet", async ({
  bread,
  otherWalletPage,
}) => {
  // Not shown while Bread loads it.
  await expect.poll(() => breadUsdcxBalance(otherWalletPage)).toBe(0);
  const to = await walletAddress(otherWalletPage);
  expect(to).toMatch(/^mtst1/);
  expect(await walletAddress(bread.walletPage)).not.toBe(to);
  await bread.fund();
  const funded = (await breadUsdcxBalance(bread.walletPage)) ?? 0;

  const sent = await sendAllUsdcx(bread.walletPage, to);

  // The fee kept back is a fraction of a cent, and the balance shown is cut to
  // the cent.
  expect(Math.abs(sent - funded)).toBeLessThan(0.01);
  await expect
    .poll(() => breadUsdcxBalance(bread.walletPage), {
      timeout: TRANSACTION_TIMEOUT,
    })
    .toBeLessThan(0.01);
  // The margin is for the fee of the transaction that claims the payment, and
  // what Bread keeps back for the next ones.
  await expect
    .poll(() => availableUsdcx(otherWalletPage), {
      timeout: TRANSACTION_TIMEOUT,
    })
    .toBeGreaterThan(sent - 0.001);
});
