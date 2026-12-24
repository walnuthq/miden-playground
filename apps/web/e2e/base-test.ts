import { test as base, type BrowserContext } from "@playwright/test";
import { cacheCdn } from "./cdn-cache";
import { fullRunOnly } from "./quick";

// The `test` every spec is built on, in place of Playwright's: directly for one
// that starts on Testnet, through ./mock-chain-start.ts or ./bread.ts for the
// others. It keeps Para out of the tests that don't use it.
//
// Para's provider is mounted for the whole app, and loads its portal, its
// worker and its session on every page: over 100 requests per load, which
// Para's API answers with 429s once several workers make them.

// Para's API and its portal, in BETA (`api.beta.getpara.com`, local dev) and in
// production (`api.getpara.com`). Not the whole domain: Para also hosts a Miden
// Guardian (`miden-guardian.beta.getpara.com`) that Bread Wallet can pick for a
// new wallet. The SDK's websocket (`mpc-network.*`) opens only once the API has
// answered.
export const PARA_HOSTS = /^https:\/\/(api|app)\.([\w-]+\.)?getpara\.com\//;

// The contexts `blockPara` was given.
const withoutPara = new WeakSet<BrowserContext>();

// Refused, not stubbed: the app starts without Para, whose SDK tries again in
// the background and shows nothing. An empty answer reads as an invalid API
// key, and the SDK then never renders the page.
const blockPara = (context: BrowserContext) => {
  withoutPara.add(context);
  return context.route(PARA_HOSTS, (route) => route.abort());
};

// Whether Para is refused in `context`: a Para error there says only that.
export const refusesPara = (context: BrowserContext) =>
  withoutPara.has(context);

const testnetTest = base.extend<{
  usesPara: boolean;
  paraBlock: void;
  cdnCache: void;
}>({
  // `test.use({ usesPara: true })` in a spec that needs Para.
  usesPara: [false, { option: true }],
  // Takes `context`, whichever fixture made it: Bread's is a browser of its
  // own.
  paraBlock: [
    async ({ context, usesPara }, use) => {
      if (usesPara) {
        await use();
        return;
      }
      await blockPara(context);
      // The contexts the test opens itself. The browser outlives the test, and
      // the next one may use Para.
      const browser = context.browser();
      browser?.on("context", blockPara);
      await use();
      browser?.off("context", blockPara);
    },
    { auto: true },
  ],
  // In the same contexts, for every test.
  cdnCache: [
    async ({ context }, use, testInfo) => {
      const cache = (opened: BrowserContext) =>
        cacheCdn(opened, testInfo.project.outputDir);
      await cache(context);
      const browser = context.browser();
      browser?.on("context", cache);
      await use();
      browser?.off("context", cache);
    },
    { auto: true },
  ],
});

// Left out of the quick run. Extending it gives back an ordinary `test`, which
// is in it: mock-chain-start.ts's is meant to be, bread.ts wraps its own.
export const test = fullRunOnly(testnetTest);
