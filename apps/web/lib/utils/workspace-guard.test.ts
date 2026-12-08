import assert from "node:assert/strict";
import { test } from "node:test";
import { trackWorkspaceWork, workspaceWorkSettled } from "./workspace-guard.ts";

// A promise settled from outside, standing for work on the client's store.
const deferred = () => {
  let resolve = () => {};
  let reject = (_error: Error) => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

// Whether `promise` has settled once the pending microtasks have run.
const settled = async (promise: Promise<void>) => {
  let done = false;
  promise.then(() => {
    done = true;
  });
  await new Promise((resolve) => setTimeout(resolve));
  return done;
};

test("workspace work is settled right away when nothing is tracked", async () => {
  assert.equal(await settled(workspaceWorkSettled()), true);
});

test("workspace work is settled once the tracked work ends, not before", async () => {
  const work = deferred();
  trackWorkspaceWork(work.promise);
  const waiting = workspaceWorkSettled();
  assert.equal(await settled(waiting), false);
  work.resolve();
  assert.equal(await settled(waiting), true);
});

test("work that fails settles the wait without failing it", async () => {
  const work = deferred();
  // The caller of the work reports its failure; the wait only needs its end.
  trackWorkspaceWork(work.promise).catch(() => {});
  const waiting = workspaceWorkSettled();
  work.reject(new Error("the setup failed"));
  await assert.doesNotReject(waiting);
});

test("work tracked during the wait is waited for too", async () => {
  const first = deferred();
  const second = deferred();
  trackWorkspaceWork(first.promise);
  const waiting = workspaceWorkSettled();
  trackWorkspaceWork(second.promise);
  first.resolve();
  assert.equal(await settled(waiting), false);
  second.resolve();
  assert.equal(await settled(waiting), true);
});
