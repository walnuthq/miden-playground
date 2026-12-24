import type { TestType } from "@playwright/test";

// The quick run (`pnpm test:e2e:quick`): the tests that start on the MockChain,
// and no others. A test is in it because of the `test` it's built from:
// base-test.ts and bread.ts pass theirs through `fullRunOnly`,
// mock-chain-start.ts doesn't.
export const QUICK_RUN = process.env.E2E_QUICK === "1";

const DECLARING_METHODS = new Set<PropertyKey>([
  "only",
  "skip",
  "fixme",
  "fail",
]);

// `fn`, which declares a test when it's given a title and a body, no longer
// does. Called otherwise it works as before: `test.skip(condition)`.
const withoutDeclaring = <Fn extends (...args: never[]) => unknown>(
  fn: Fn,
): Fn =>
  new Proxy(fn, {
    apply: (target, self, args: unknown[]) =>
      typeof args[0] === "string" &&
      args.some((arg) => typeof arg === "function")
        ? undefined
        : Reflect.apply(target, self, args),
    get: (target, key, receiver) => {
      const value: unknown = Reflect.get(target, key, receiver);
      return DECLARING_METHODS.has(key) ? withoutDeclaring(value as Fn) : value;
    },
  });

// In a quick run, a `test` that declares nothing: its tests aren't skipped but
// absent, so they cost nothing and aren't listed. The rest of it still works, as
// a file can hold both kinds: `test.step`, `test.describe`, `test.use`.
export const fullRunOnly = <Args extends object, WorkerArgs extends object>(
  test: TestType<Args, WorkerArgs>,
): TestType<Args, WorkerArgs> => (QUICK_RUN ? withoutDeclaring(test) : test);
