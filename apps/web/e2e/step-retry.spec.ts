import { expect, type Page } from "@playwright/test";
import { test } from "./base-test";
import {
  componentRow,
  invoke,
  invokeAndSubmit,
  launchExample,
  previewDialog,
} from "./example";
import { logBrowserErrors } from "./tutorial";

// The suite's own recovery (./settled.ts): a testnet transaction that fails is
// retried in place, through the helpers the specs use, and only when it can't
// have landed. Testnet doesn't fail on demand: the prover and the node's submit
// call are aborted here.

const PROVER = /tx-prover\.testnet\.miden\.io/;
const SUBMIT = /rpc\.testnet\.miden\.io\/.*\/SubmitProvenTx$/;

// Aborts the first `failures` requests to `url`, and counts them all.
const failFirst = async (page: Page, url: RegExp, failures: number) => {
  let requests = 0;
  await page.route(url, (route) => {
    requests++;
    return requests <= failures ? route.abort() : route.continue();
  });
  return {
    requests: () => requests,
    stop: () => page.unroute(url),
  };
};

const expectCount = async (page: Page, count: number) => {
  const result = componentRow(page, "get_count").getByRole("cell").last();
  await expect(async () => {
    await invoke(page, "get_count");
    await expect(result).toHaveText(new RegExp(`^${count}\\s*Invoke$`), {
      timeout: 10_000,
    });
  }).toPass({ timeout: 60_000 });
};

test("a failed transaction is retried in place, unless it may have landed", async ({
  page,
}) => {
  logBrowserErrors(page);

  await test.step("a deploy whose first proof fails", async () => {
    const prover = await failFirst(page, PROVER, 1);
    await launchExample(page, {
      title: "Counter Contract",
      accountName: "Counter Contract",
    });
    expect(prover.requests()).toBe(2);
    await prover.stop();
    await page.getByRole("tab", { name: "Components" }).click();
    await expectCount(page, 0);
    // In the reports too, not only in the log. Testnet can add its own.
    expect(test.info().annotations).toContainEqual({
      type: "retry",
      description: expect.stringMatching(
        /^\d\/2: .*failed to prove transaction/s,
      ),
    });
  });

  await test.step("an Invoke whose first proof fails lands once", async () => {
    const prover = await failFirst(page, PROVER, 1);
    await invokeAndSubmit(page, "increment_count");
    expect(prover.requests()).toBe(2);
    await prover.stop();
    await expectCount(page, 1);
  });

  await test.step("an Invoke that always fails gives up after two retries", async () => {
    const prover = await failFirst(page, PROVER, Number.POSITIVE_INFINITY);
    await expect(invokeAndSubmit(page, "increment_count")).rejects.toThrow(
      /Transaction failed\..*failed to prove transaction/s,
    );
    expect(prover.requests()).toBe(3);
    await prover.stop();
    await previewDialog(page, "increment_count")
      .getByRole("button", { name: "Cancel" })
      .click();
  });

  // The node may have taken the transaction before the answer was lost: the
  // app's error says nothing of it.
  await test.step("an Invoke that fails once sent to the node isn't retried", async () => {
    const submit = await failFirst(page, SUBMIT, Number.POSITIVE_INFINITY);
    await expect(invokeAndSubmit(page, "increment_count")).rejects.toThrow(
      /may have landed/,
    );
    expect(submit.requests()).toBe(1);
    await submit.stop();
  });
});
