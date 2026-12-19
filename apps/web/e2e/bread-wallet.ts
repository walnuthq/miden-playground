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
