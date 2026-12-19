import { expect, type Locator, type Page, test } from "@playwright/test";

// Waits that end as soon as the app has settled, either way: a transient
// failure then costs the seconds testnet took to report it, not the whole
// timeout, and is retried in place when that can't submit twice.

// Testnet transactions are executed, proven (remotely) and submitted from the
// browser, so they take from a few seconds to a couple of minutes.
export const TRANSACTION_TIMEOUT = 3 * 60_000;

// The Miden client's start, after a page load: the app syncs with the node
// before it's usable. Headless WebKit needs about 30 s against production,
// where it downloads the WASM.
export const CLIENT_READY_TIMEOUT = 60_000;

const MAX_RETRIES = 2;

// The node's RPC that takes a proven transaction.
const SUBMIT_REQUEST = /\/SubmitProvenTx$/;

// Error toasts that aren't the step's failure, which waits on for its own
// signal:
// - a transaction that went through, whose private note didn't reach its
//   recipient (hooks/use-transactions.ts);
// - Bread Wallet couldn't tell what became of a transaction it queued
//   (lib/wallet-transaction.ts): it may well have landed. Its other toast,
//   "Bread Wallet didn't send the transaction.", is a failure.
const NOT_A_FAILURE = [
  /A private note wasn't delivered\.|The private note couldn't be sent\./,
  /^Bread Wallet couldn't confirm the transaction\./,
];

// The app reported that an action failed: with an error toast, or where `done`
// looks for it, which then throws this.
export class ActionFailed extends Error {}

// The texts of the error toasts shown since the last call, whatever they say.
// Each is marked as read in the page: a toast stays for seconds, or until it's
// closed, and the next wait would take it for its own failure.
const takeErrors = async (page: Page) => {
  const errors = await page
    .locator('[data-sonner-toast][data-type="error"]:not([data-e2e-read])')
    .evaluateAll((toasts) =>
      toasts.map((toast) => {
        toast.setAttribute("data-e2e-read", "");
        const text = (part: string) =>
          toast.querySelector(`[data-${part}]`)?.textContent ?? "";
        return `${text("title")} ${text("description")}`.trim();
      }),
    );
  return errors.filter(
    (error) => !NOT_A_FAILURE.some((pattern) => pattern.test(error)),
  );
};

// Waits for `done`, and fails at once if the app shows an error toast first.
// `done` answers for now, without waiting (`isHidden()`, not `toBeHidden()`);
// if it throws (an element that isn't there yet), it isn't done.
// An error already showing when the wait starts counts: start it right after
// the action, or use `act` when an earlier step left errors behind.
export const settled = async (
  page: Page,
  what: string,
  done: () => Promise<boolean>,
  { timeout = TRANSACTION_TIMEOUT }: { timeout?: number } = {},
) => {
  let errors: string[] = [];
  await expect(async () => {
    let reason = "";
    try {
      if (await done()) {
        return;
      }
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error);
      if (error instanceof ActionFailed) {
        errors = [reason];
        return;
      }
    }
    errors = await takeErrors(page);
    if (errors.length === 0) {
      throw new Error(`Still waiting: ${what}. ${reason}`);
    }
  }).toPass({ timeout, intervals: [250] });
  if (errors.length > 0) {
    throw new ActionFailed(`${what}: ${errors.join(" / ")}`);
  }
};

// Says that something is tried again, in the log and, as an annotation of the
// test, in the HTML and JSON reports, where a run that passed still shows it.
const recordRetry = (
  type: "retry" | "reload",
  what: string,
  count?: string,
) => {
  console.info(`[${count ? `${type} ${count}` : type}] ${what}`);
  test.info().annotations.push({
    type,
    description: count ? `${count}: ${what}` : what,
  });
};

export type ActOptions = {
  timeout?: number;
  // 0: fail at once, for what can't be repeated (a MockChain failure isn't
  // transient, a wallet's approval is a new request, unless `retryIf` can tell).
  retries?: number;
  // Repeating it is harmless even if the failed attempt reached the node, like
  // a deploy, which makes a new account each time.
  repeatable?: boolean;
  // Whether to try again given what the app reported (default: always), for a
  // failure whose text tells whether the transaction left.
  retryIf?: (error: string) => boolean;
  // What tries again, when it isn't `action`.
  retry?: () => Promise<unknown>;
};

// Runs an action and waits for `done`, trying again when the app says it
// failed. Never after a bare timeout, nor once a transaction was sent to the
// node: it may have landed although the app reports an error (the SDK throws
// the same way when storing it or the sync that follows fails), and a second
// one would double it.
export const act = async (
  page: Page,
  what: string,
  action: () => Promise<unknown>,
  done: () => Promise<boolean>,
  {
    timeout,
    retries = MAX_RETRIES,
    repeatable = false,
    retryIf = () => true,
    retry = action,
  }: ActOptions = {},
) => {
  let sent = false;
  const onRequest = (request: { url: () => string }) => {
    sent ||= SUBMIT_REQUEST.test(request.url());
  };
  page.on("request", onRequest);
  try {
    await takeErrors(page);
    for (let attempt = 0; ; attempt++) {
      try {
        await (attempt === 0 ? action() : retry());
        await settled(page, what, done, { timeout });
        return;
      } catch (error) {
        if (
          !(error instanceof ActionFailed) ||
          attempt >= retries ||
          !retryIf(error.message)
        ) {
          throw error;
        }
        if (sent && !repeatable) {
          throw new Error(
            `${error.message} (not retried: the transaction may have landed)`,
          );
        }
        recordRetry(
          "retry",
          error.message.slice(0, 300),
          `${attempt + 1}/${retries}`,
        );
        // A hovered toast never goes away, and could cover the button.
        await page.mouse.move(0, 0);
      }
    }
  } finally {
    page.off("request", onRequest);
  }
};

// Clicks a dialog's submit button and waits for the dialog to close. When the
// action fails it stays open, its button enabled again: the retry is another
// click.
export const submitDialog = (
  dialog: Locator,
  button: string,
  options?: ActOptions,
) => {
  const submit = dialog.getByRole("button", { name: button, exact: true });
  return act(
    dialog.page(),
    `"${button}", which closes its dialog`,
    () => submit.click(),
    () => dialog.isHidden(),
    {
      // The error could be another action's, and this one still running: its
      // button is then disabled, and the dialog can close meanwhile.
      retry: () =>
        expect(async () => {
          if (await dialog.isVisible()) {
            await submit.click({ timeout: 1_000 });
          }
        }).toPass({ timeout: options?.timeout ?? TRANSACTION_TIMEOUT }),
      ...options,
    },
  );
};

// Opens `url` and waits for the client with `ready`, an assertion given its
// timeout, loading the page once more before giving up: a start that hangs
// doesn't recover by itself, nor does a load that never ends (a request
// nobody answers holds the `load` event until the config's
// navigationTimeout).
export const openWhenReady = async (
  page: Page,
  url: string,
  ready: (options: { timeout: number }) => Promise<unknown>,
) => {
  let loaded = false;
  try {
    await page.goto(url);
    loaded = true;
    await ready({ timeout: CLIENT_READY_TIMEOUT });
  } catch (error) {
    // Any failed load, not only one that timed out: a refused connection too.
    const reason = (error instanceof Error ? error.message : String(error))
      .split("\n")[0]
      ?.slice(0, 200);
    recordRetry(
      "reload",
      loaded
        ? `The client isn't ready on ${url}`
        : `The page didn't load: ${url} (${reason})`,
    );
    // A load given up may have left the previous page: open `url` again.
    await (loaded ? page.reload() : page.goto(url));
    await ready({ timeout: CLIENT_READY_TIMEOUT });
  }
};
