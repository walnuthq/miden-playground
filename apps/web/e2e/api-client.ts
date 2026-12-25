import type { BrowserContext } from "@playwright/test";

// The local API (`pnpm dev` in apps/api). A deployed one is left alone:
// Cloudflare sets the address there, and refuses a request that has its own.
export const LOCAL_API = "http://localhost:3001";

// The API limits each client's requests by its address
// (apps/api/lib/rate-limit.ts). Locally every test would have the same one, and
// share one user's budget: a run with more workers goes over it. So each
// context sends an address of its own, as each user has. Not what a test sends
// without the page (`page.request`) or from its own `page.route`: those share
// the machine's.
//
// Each worker goes round 32 addresses, more than it uses in a minute: the API
// keeps a file per address it has seen, for good.
const ADDRESSES = 32;
let contexts = 0;

export const ownApiClient = (context: BrowserContext) => {
  const address = `10.0.${process.env.TEST_PARALLEL_INDEX}.${contexts++ % ADDRESSES}`;
  return context.route(`${LOCAL_API}/**`, async (route) => {
    const headers = {
      ...(await route.request().allHeaders()),
      "cf-connecting-ip": address,
    };
    // The test can end meanwhile.
    await route.continue({ headers }).catch(() => {});
  });
};
