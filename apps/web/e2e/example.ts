import { expect, type Locator, type Page } from "@playwright/test";
import { compileAndWait, createCounterScript } from "./editor";
import {
  act,
  ActionFailed,
  type ActOptions,
  openWhenReady,
  settled,
  submitDialog,
} from "./settled";
import { selectOption } from "./tutorial";

// A workspace holding a deployed counter, for the specs that need one but not
// the Counter Contract example: built from the Create Script dialog's MASM
// counter template, the `counter-account` script, compiled, and an account
// deployed from it, whose page it opens. Unlike the example's, the workspace
// stays the network's sandbox (no `exampleId`) and has no increment-note.
export const counterWorkspace = async (
  page: Page,
  deployOptions?: DeployCounterOptions,
) => {
  await createCounterScript(page);
  await compileAndWait(page);
  // Not the sidebar's link: on a phone it's in the sidebar's sheet.
  const create = page.getByRole("button", { name: "Create new account" });
  await openWhenReady(page, "/accounts", (options) =>
    expect(create).toBeEnabled(options),
  );
  await deployCounter(page, deployOptions);
};

type DeployCounterOptions = {
  accountName?: string;
  // With the Upgrade Manager, as the Counter Contract example's.
  upgradable?: boolean;
  // On the MockChain, `MOCK_SUBMIT` (./mock-chain.ts).
  submit?: ActOptions;
};

// Deploys the workspace's `counter-account` script from the accounts page,
// which is open, then opens the account's page.
export const deployCounter = async (
  page: Page,
  {
    accountName = "Counter Contract",
    upgradable = false,
    submit = { repeatable: true },
  }: DeployCounterOptions = {},
) => {
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Deploy account" }).click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Deploy Account" });
  await dialog.getByLabel("Name").fill(accountName);
  await selectOption(page, "Account Component", "counter-account");
  if (upgradable) {
    await dialog.getByRole("checkbox", { name: "Upgradable" }).check();
  }
  await submitDialog(dialog, "Deploy", submit);
  await page.getByRole("cell", { name: accountName, exact: true }).click();
  await expect(page).toHaveURL(/\/accounts\/m[a-z]+1[0-9a-z]+$/);
};

// The tutorials' counter contract (`TESTNET_COUNTER_CONTRACT_ADDRESS` in
// lib/constants.ts, which reads Vite's env and so can't be imported here).
export const TESTNET_COUNTER_ADDRESS =
  "mtst1azefsm04uzhwuytxgt8syk3xgyv59pyr_qr7qqq9wr6w";

// Imports a public account by its address, on a real network: an account to
// work with for the price of a read from the node, no transaction.
export const importAccount = async (
  page: Page,
  name: string,
  address: string,
) => {
  const create = page.getByRole("button", { name: "Create new account" });
  await openWhenReady(page, "/accounts", (options) =>
    expect(create).toBeEnabled(options),
  );
  await create.click();
  await page.getByRole("menuitem", { name: "Import account" }).click();
  const dialog = page.getByRole("dialog", { name: "Import Account" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Address").fill(address);
  await submitDialog(dialog, "Import");
};

// Launching an example creates its precompiled packages through apps/api (run
// it along with the dev server), opens the accounts page, then deploys the
// example's account in the background.
export const launchExample = async (
  page: Page,
  { title, accountName }: { title: string; accountName: string },
) => {
  await act(
    page,
    `${accountName} to be deployed`,
    () => startExample(page, title),
    () => page.getByText(`${accountName} deployed.`).isVisible(),
    {
      repeatable: true,
      // The failed deploy's toast offers it. Without it, the launch itself
      // failed.
      retry: async () => {
        const again = page.getByRole("button", { name: "Retry" });
        await ((await again.isVisible())
          ? again.click()
          : startExample(page, title));
      },
    },
  );
  // The sidebar lists the account under the same name: open it from its
  // (clickable) row.
  await page.getByRole("cell", { name: accountName, exact: true }).click();
  await expect(page).toHaveURL(/\/accounts\/mtst1[0-9a-z]+$/);
};

// Launches an example without waiting for its account.
export const startExample = async (page: Page, title = "Counter Contract") => {
  const card: Locator = page
    .locator("div")
    .filter({ has: page.getByText(title, { exact: true }) })
    .filter({ has: page.getByRole("button", { name: "Launch example" }) })
    .last();
  const launch = card.getByRole("button", { name: "Launch example" });
  // The app shell shows it disabled until the client is ready.
  await openWhenReady(page, "/", (options) =>
    expect(launch).toBeEnabled(options),
  );
  await launch.click();
  await settled(page, `the ${title} example to load`, async () =>
    page.url().endsWith("/accounts"),
  );
  await expect(page.getByText(`${title} example loaded.`)).toBeVisible();
};

// The innermost row holding `text` in the Components tab: a component's row
// contains its storage slots and procedures tables.
export const componentRow = (page: Page, text: string) =>
  page
    .getByRole("row")
    .filter({ has: page.getByText(text, { exact: true }) })
    .last();

// Invokes a procedure from the Components tab. Read-only procedures show
// their result in the row, others open their transaction's preview (see
// `invokeAndSubmit`).
export const invoke = async (page: Page, procedure: string) => {
  const row = componentRow(page, procedure);
  await row.getByRole("button", { name: "Invoke" }).click();
  return row;
};

// The Invoke Procedure dialog on a state-changing procedure's preview.
export const previewDialog = (page: Page, procedure: string) =>
  page.getByRole("dialog").filter({ hasText: `Preview ${procedure}` });

// Waits for the open preview of a procedure without arguments to show `shown`.
// A failed one says so in the dialog, not in a toast, and offers to try again:
// harmless, as a preview submits nothing.
export const previewed = (
  dialog: Locator,
  shown: Locator,
  options?: ActOptions,
) =>
  act(
    dialog.page(),
    "the transaction's preview",
    async () => {},
    async () => {
      const failed = dialog.getByText("Transaction failed.", { exact: true });
      if (await failed.isVisible()) {
        throw new ActionFailed(await dialog.locator("pre").innerText());
      }
      return shown.isVisible();
    },
    {
      retry: () => dialog.getByRole("button", { name: "Retry" }).click(),
      ...options,
    },
  );

// Waits for the preview of a state-changing procedure's transaction, submits
// it and waits for the dialog to close. On the MockChain, `options` are
// `MOCK_SUBMIT` (./mock-chain.ts).
export const submitPreview = async (
  page: Page,
  procedure: string,
  options?: ActOptions,
) => {
  const dialog = previewDialog(page, procedure);
  await previewed(dialog, dialog.getByText("Storage changes:"), options);
  await submitDialog(dialog, "Submit", options);
};

// Invokes a state-changing procedure without arguments: Invoke opens its
// preview, Submit submits it.
export const invokeAndSubmit = async (
  page: Page,
  procedure: string,
  options?: ActOptions,
) => {
  await invoke(page, procedure);
  await submitPreview(page, procedure, options);
};
