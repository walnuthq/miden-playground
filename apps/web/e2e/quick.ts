import type { TestType } from "@playwright/test";

// The quick run (`pnpm test:e2e:quick`): the tests that start on the MockChain,
// and no others. A test is in it because of the `test` it's built from:
// base-test.ts and bread.ts pass theirs through `fullRunOnly`,
// mock-chain-start.ts doesn't.
const QUICK_RUN = process.env.E2E_QUICK === "1";

// In a quick run, a `test` that declares nothing: its tests aren't skipped but
// absent, so they cost nothing and aren't listed. The rest of it still works,
// as a file can hold both kinds: `test.step`, `test.describe`, `test.use`, and
// `test.skip(condition)`, which has no title.
export const fullRunOnly = <Args extends object, WorkerArgs extends object>(
  test: TestType<Args, WorkerArgs>,
): TestType<Args, WorkerArgs> => {
  if (!QUICK_RUN) {
    return test;
  }
  const declares = new Set<PropertyKey>(["only", "skip", "fixme", "fail"]);
  return new Proxy(test, {
    apply: () => undefined,
    get: (target, key, receiver) => {
      const value = Reflect.get(target, key, receiver);
      return declares.has(key)
        ? (...args: unknown[]) =>
            typeof args[0] === "string" ? undefined : value(...args)
        : value;
    },
  });
};
