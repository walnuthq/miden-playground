import {
  type ConsoleMessage,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";
import { PARA_HOSTS, refusesPara } from "./base-test";
import { openWhenReady, settled, TRANSACTION_TIMEOUT } from "./settled";

// Most specs take it from here, with the helpers below.
export { TRANSACTION_TIMEOUT };

// A guardian wallet's signer key as the Playground copies it: a serialized
// Falcon key in hex (lib/utils/signer-key.ts).
export const SIGNER_KEY_PATTERN = /^[0-9a-f]{2564}$/;

// Helpers for driving the tutorial side panel.
export const tutorialPanel = (page: Page) => {
  const root = page.locator("#tutorial");
  return {
    root,
    // Visible: on a phone the closed panel's bar shows the step, and the
    // panel's own (hidden) badge matches too.
    step: root.getByText(/^Step \d+ of \d+$/).filter({ visible: true }),
    nextStepButton: root.getByRole("button", {
      name: "Next step",
      exact: true,
    }),
    nextTutorialButton: root.getByRole("button", { name: "Next tutorial" }),
    // Clicks a step link (e.g. "faucet page", "Click here") once its target
    // is known: links built from synced state (e.g. the minted note) point to
    // ".../undefined" until the next state sync picks it up. A step can
    // mention the same link several times.
    openLink: async (
      name: string,
      href: RegExp,
      { breadcrumb }: { breadcrumb?: string } = {},
    ) => {
      const link = root
        .locator("a")
        .filter({ hasText: new RegExp(`^${name}$`) })
        .first();
      await settled(
        page,
        `the step's "${name}" link`,
        async () =>
          (await link.count()) > 0 &&
          href.test((await link.getAttribute("href")) ?? ""),
      );
      await link.click();
      await expect(page).toHaveURL(href);
      // React Router updates the URL before it renders the new page: wait for
      // the header breadcrumb, rendered with the page, to catch up. A script
      // page shows the script's name: a built-in's is its id, another's
      // (an API id) is given as `breadcrumb`.
      const [, route, resource] = new URL(page.url()).pathname.split("/");
      await expect(
        page.locator('header [data-slot="breadcrumb-page"]'),
      ).toHaveText(breadcrumb ?? resource ?? (route || "home"));
    },
  };
};

// Opens the home page with every tutorial's card.
export const showAllTutorials = async (page: Page) => {
  const showAll = page.getByRole("button", { name: /Show all \d+ tutorials/ });
  // The app shell shows it disabled until the client is ready.
  await openWhenReady(page, "/", (options) =>
    expect(showAll).toBeEnabled(options),
  );
  await showAll.click();
};

// A tutorial's card on the home page, all tutorials shown.
export const tutorialCard = async (page: Page, title: string) => {
  await showAllTutorials(page);
  return page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText(title, { exact: true }) });
};

export const startTutorial = async (page: Page, title: string) => {
  await showAllTutorials(page);
  const card: Locator = page
    .locator("div")
    .filter({ has: page.getByText(title, { exact: true }) })
    .filter({ has: page.getByRole("button", { name: "Start tutorial" }) })
    .last();
  await card.getByRole("button", { name: "Start tutorial" }).click();
  await expectStep(page, 1);
};

export const expectStep = async (page: Page, step: number) =>
  expect(tutorialPanel(page).step).toHaveText(new RegExp(`^Step ${step} of`), {
    timeout: 60_000,
  });

// Waits for the current step to be completed, then moves to the next one.
// Fails at once if the app reports that the step's action failed.
export const nextStep = async (
  page: Page,
  { timeout = TRANSACTION_TIMEOUT }: { timeout?: number } = {},
) => {
  const { step, nextStepButton } = tutorialPanel(page);
  const current = Number((await step.textContent())?.match(/Step (\d+)/)?.[1]);
  await settled(
    page,
    `step ${current} of the tutorial to be completed`,
    // Not its visibility: a phone's closed panel hides it.
    async () =>
      (await nextStepButton.count()) === 1 &&
      (await nextStepButton.isEnabled({ timeout: 1_000 })),
    { timeout },
  );
  await nextStepButton.click();
  await expectStep(page, current + 1);
};

// What a page shows of Para being refused (e2e/base-test.ts), which would bury
// the rest: the refused requests, as Chromium reports them (WebKit says
// nothing), about 30 per page load, and the error Para's SDK logs for a call
// that failed without a reason, with its stack. Only where Para is refused: in
// a test that uses it, either is a real failure.
const isParaRefusal = (page: Page, message: ConsoleMessage) =>
  refusesPara(page.context()) &&
  ((message.text() === "Failed to load resource: net::ERR_FAILED" &&
    PARA_HOSTS.test(message.location().url)) ||
    /^ParaApiError: Unknown error(\n|$)/.test(message.text()));

// Surfaces browser errors and error toasts in the test output, so a failure
// caused by the app (or testnet) is visible without opening the trace.
export const logBrowserErrors = (page: Page) => {
  page.on("console", (message) => {
    if (message.type() === "error" && !isParaRefusal(page, message)) {
      console.log(`[browser error] ${message.text().slice(0, 500)}`);
    }
  });
  page.on("pageerror", (error) => {
    console.log(`[page error] ${error.message.slice(0, 500)}`);
  });
};

// The selects aren't linked to their labels: find them from the label text.
export const selectOption = async (
  page: Page,
  label: string,
  option: string,
) => {
  await page
    .getByRole("dialog")
    .getByText(label, { exact: true })
    .locator("xpath=following::button[@role='combobox'][1]")
    .click();
  await page.getByRole("option", { name: option, exact: true }).click();
};

// Picks an account in a dialog's "Select an account" field. Its options
// re-render on every sync, so a click can hit a detached one: retry until the
// pick holds. Options read "<account ID> (<name>)", and the field then shows
// the ID.
export const pickAccount = async (dialog: Locator, name: string) => {
  const page = dialog.page();
  const field = dialog.getByPlaceholder("Select an account");
  await expect(async () => {
    if (!(await page.getByRole("listbox").isVisible())) {
      await field.click();
    }
    const option = page.getByRole("option", { name: `(${name})` });
    const [accountId] = (await option.textContent({ timeout: 5_000 }))!.split(
      " ",
    );
    await option.click({ timeout: 5_000 });
    await expect(field).toHaveValue(accountId!, { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
};
