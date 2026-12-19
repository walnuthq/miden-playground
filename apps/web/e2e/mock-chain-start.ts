import { type BrowserContext, expect, type Page } from "@playwright/test";
import { test as base } from "./base-test";

// The `test` of the specs that need no real network: import it instead of
// base-test.ts's, and the app starts on the MockChain. A first visit starts on a
// Testnet sandbox, whose client isn't ready until the node has answered: with
// the default start, every test depends on testnet. README.md, "Where a test
// starts", says which specs must keep the default.

// The stored network (lib/utils/storage.ts), read when the app loads
// (components/providers/network-provider.tsx). The rest of the state is the
// app's own for a browser it has never seen: an empty sandbox, without the
// counter example's packages, which only a new sandbox gets.
const NETWORK = { name: "miden-playground:networkId", value: '"mmck"' };

// The nodes, provers, faucets and note transports of the real networks
// (lib/constants.ts, and the SDK for the provers).
const REAL_NETWORKS = /^https:\/\/[\w.-]+\.miden\.io\//;

const TESTNET_NODE = /^https:\/\/rpc\.testnet\.miden\.io\//;

type RealNetworks = {
  // The URLs of the requests refused so far.
  requests: string[];
  // Runs `leave`, which moves the test to Testnet on purpose, and waits for the
  // app to ask its node. From there the requests no longer fail the test, but
  // they're still refused: the app can't start there, so nothing of it can be
  // checked but the switch.
  leaveForTestnet: (page: Page, leave: () => Promise<unknown>) => Promise<void>;
};

// Refuses every request to a real network. On the context, not the page: the
// client's requests leave from its web worker.
export const blockRealNetworks = async (
  context: BrowserContext,
): Promise<RealNetworks> => {
  const requests: string[] = [];
  let reported = true;
  await context.route(REAL_NETWORKS, (route) => {
    if (reported) {
      requests.push(route.request().url());
    }
    return route.abort();
  });
  return {
    requests,
    leaveForTestnet: async (page, leave) => {
      reported = false;
      const asked = page.waitForRequest(TESTNET_NODE);
      await Promise.all([asked, leave()]);
    },
  };
};

export const test = base.extend<{ realNetworks: RealNetworks }>({
  // Playwright applies it when it creates a context (`browser.newContext()`
  // included), not on each load: a switch the test makes stays.
  storageState: async ({ baseURL }, use) => {
    await use({
      cookies: [],
      origins: [{ origin: new URL(baseURL!).origin, localStorage: [NETWORK] }],
    });
  },
  realNetworks: [
    async ({ context }, use) => {
      const networks = await blockRealNetworks(context);
      await use(networks);
      expect(
        networks.requests,
        "a test that starts on the MockChain reached a real network",
      ).toEqual([]);
    },
    { auto: true },
  ],
});
