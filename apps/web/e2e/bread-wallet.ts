import { rm } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";

// What scripts/mainnet-qa-wallet.ts shares with the fixture (./bread.ts) and the
// specs. Node runs the script as it is, and can't resolve the suite's imports,
// which have no extension: nothing here imports another of its files.

// Makes a Chromium profile kept from an earlier Bread version run the installed
// one. Call it before launching the profile.
//
// Chromium goes on running the service worker it cached in the profile when the
// unpacked extension's files change: that worker then asks for a WASM file that
// was deleted with its version, and Bread can't sync ("Failed to fetch",
// "Balance unavailable"). Without the cache, Chromium registers the installed
// worker. The wallet isn't in it: Bread keeps it in the extension's storage and
// IndexedDB.
export const dropCachedWorker = (userDataDir: string) =>
  rm(path.join(userDataDir, "Default", "Service Worker"), {
    recursive: true,
    force: true,
  });

// Unlocks the wallet on Bread's full page, once Bread has drawn its form: it can
// take several seconds, more so when its worker starts for the first time.
export const unlockWallet = async (walletPage: Page, password: string) => {
  const timeout = 60_000;
  await walletPage.locator("input[type=password]").fill(password, { timeout });
  await walletPage.getByRole("button", { name: "Unlock" }).click({ timeout });
  await walletPage.getByText("Wallet balance").waitFor({ timeout });
};

// The USDCX balance in the "Assets" list of Bread's home page (a row reading
// "USDCX 1.50 USDCX 1.50 USD" since 1.18.0), or null while it isn't shown.
export const breadUsdcxBalance = async (walletPage: Page) => {
  const text = await walletPage
    .getByRole("main")
    // innerText, not textContent: rendered text keeps the fields of a row apart.
    .innerText({ timeout: 1_000 })
    .catch(() => null);
  const amount = text
    ?.split(/\bAssets\b/)
    .at(-1)
    ?.match(/USDCX\s+(\d[\d,]*(?:\.\d+)?)\s+USDCX/)?.[1];
  return amount ? Number(amount.replaceAll(",", "")) : null;
};

const button = (walletPage: Page, name: string) =>
  walletPage.getByRole("button", { name, exact: true });

// Bread's home page, where the balance is and its actions start from.
const openHome = (walletPage: Page) =>
  walletPage.goto(new URL("fullpage.html#/", walletPage.url()).href);

// The wallet's full address, from Bread's Receive screen. Ends on the home page.
export const walletAddress = async (walletPage: Page) => {
  const timeout = 30_000;
  await button(walletPage, "Receive").click({ timeout });
  const address = await walletPage
    .getByRole("dialog", { name: "Receive" })
    .getByText(/^(mm|mtst)1[0-9a-z]+_[0-9a-z]+$/)
    .innerText({ timeout });
  await openHome(walletPage);
  return address;
};

// The exact USDCX balance the wallet can send (Bread keeps a little back for
// fees), from its Send screen, or null while it isn't shown: the home page shows
// only two decimals from 0.01 up. Ends on the home page.
export const availableUsdcx = async (walletPage: Page) => {
  await button(walletPage, "Send").click({ timeout: 30_000 });
  // Since 1.19.8, a line reading "99.9996 USDCX available". Its title has the
  // exact amount: the text is cut to four decimals, and counts up or down when
  // the balance changes.
  const amount = await walletPage
    .getByRole("dialog", { name: "Send" })
    .getByTestId("send-amount-available")
    .filter({ hasText: /\d USDCX available$/ })
    .locator("[title]")
    .getAttribute("title", { timeout: 10_000 })
    .catch(() => null);
  await openHome(walletPage);
  return amount ? Number(amount.replaceAll(",", "")) : null;
};

// Sends the wallet's whole USDCX balance (Bread's "Max", which leaves the fee)
// to `to`, as a private note it can claim for 7 days before it comes back.
// Returns the amount. It never confirms a payment whose review screen doesn't
// show that recipient and that amount, and never asks for a second one.
export const sendAllUsdcx = async (walletPage: Page, to: string) => {
  const timeout = 60_000;
  await button(walletPage, "Send").click({ timeout });
  const dialog = walletPage.getByRole("dialog", { name: "Send" });
  await dialog.getByRole("textbox", { name: "Send to" }).fill(to, { timeout });
  await dialog
    .getByRole("button", { name: "Max", exact: true })
    .click({ timeout });
  const review = dialog.getByRole("button", { name: "Review Details" });
  // Enabled once Bread has computed the fee and filled the amount in.
  await review.click({ timeout, trial: true });
  const amount = await dialog
    .getByRole("textbox", { name: "Amount in USDCX" })
    .inputValue({ timeout });
  if (!(Number(amount) > 0)) {
    throw new Error("Nothing to send");
  }
  await review.click({ timeout });
  // Shortened on the review screen since 1.19.8: a click opens the full address
  // in a bubble, and another closes it. By test id, as the bubble is modal: while
  // it's open, the screen under it has no roles.
  const recipient = walletPage.getByTestId("review-recipient-address");
  const bubble = walletPage.getByTestId("review-recipient-address-bubble");
  await recipient.click({ timeout });
  await bubble.getByText(to, { exact: true }).waitFor({ timeout });
  await recipient.click({ timeout });
  await bubble.waitFor({ state: "hidden", timeout });
  await dialog
    .getByText(`${amount} USDCX`, { exact: true })
    .waitFor({ timeout });
  await dialog.getByRole("button", { name: "Send Payment" }).click({ timeout });
  // Bread proves and submits the payment (about 20 s), then says so. Without that,
  // it may still have gone out: the caller has to check before sending again.
  const progress = walletPage.getByRole("dialog", { name: "Transaction" });
  await progress
    .getByRole("heading", { name: /^(Transaction Completed|Payment Sent!)$/ })
    .waitFor({ timeout: 3 * 60_000 })
    .catch(async (error: unknown) => {
      const shown = await progress
        .innerText({ timeout: 1_000 })
        .catch(() => "");
      throw new Error(
        `Bread didn't confirm the payment, which may have gone out. It shows: ${shown.replaceAll(/\s+/g, " ")}`,
        { cause: error },
      );
    });
  await openHome(walletPage);
  return Number(amount);
};
