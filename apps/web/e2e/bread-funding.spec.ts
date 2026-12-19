import { expect, test } from "./bread";

// `bread.fund` (./bread.ts) when the faucet refuses: Bread asks it for tokens
// from its full page, whose requests the test's context can route. The faucet
// refuses this way when it's rate-limited, over its cap or down (a 4xx, or a
// 503).
test("a refused faucet request fails the funding at once, with its cause", async ({
  context,
  bread,
}) => {
  await context.route(/\/get_tokens\?/, (route) =>
    route.fulfill({ status: 400, body: "refused by the e2e test" }),
  );
  const started = Date.now();
  const error = await bread.fund().then(
    () => null,
    (error: unknown) => error,
  );
  expect(String(error)).toContain(
    "Faucet token request failed with status 400: refused by the e2e test",
  );
  // Bread reports it within seconds: the old poll waited 6 minutes.
  expect(Date.now() - started).toBeLessThan(60_000);
});
