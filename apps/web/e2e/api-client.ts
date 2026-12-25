import { randomInt } from "node:crypto";
import type { BrowserContext } from "@playwright/test";

// The local API (`pnpm dev` in apps/api). A deployed one is left alone:
// Cloudflare sets the address there, and refuses a request that has its own.
const LOCAL_API = /^http:\/\/localhost:3001\//;

// The API limits each client's requests by its address
// (apps/api/lib/rate-limit.ts). Locally every test would have the same one, and
// share one user's budget: a run with more workers goes over it. So each
// context sends an address of its own, as each user has.
export const ownApiClient = (context: BrowserContext) => {
  const address = ["10", ...Array.from({ length: 3 }, () => randomInt(256))];
  return context.route(LOCAL_API, async (route) => {
    const headers = {
      ...(await route.request().allHeaders()),
      "cf-connecting-ip": address.join("."),
    };
    // The test can end meanwhile.
    await route.continue({ headers }).catch(() => {});
  });
};
