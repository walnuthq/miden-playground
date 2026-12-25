import { expect, type Page } from "@playwright/test";
import { test } from "./base-test";
import { createCounterScript } from "./editor";
import { counterWorkspace, startExample } from "./example";
import {
  clientPanics,
  createWallet,
  expectMockChainBadge,
  MOCK_CHAIN_BADGE,
  MOCK_CHAIN_STORE,
  MOCK_SUBMIT,
  newMockChainSandbox,
} from "./mock-chain";
import { test as mockChainTest } from "./mock-chain-start";
import {
  clickProjectsItem,
  closeMenu,
  networkBadge,
  openProjectsMenu,
  openSynced,
  switcher,
} from "./projects-menu";
import { logBrowserErrors, TRANSACTION_TIMEOUT } from "./tutorial";

// What can happen while a workspace is being replaced: a real network's store
// is deleted, then the next one is imported; the MockChain's is replaced by the
// import. That takes milliseconds, too little to hit by timing, so these tests
// hold the switch open right before the import.

declare global {
  interface Window {
    releaseStoreClear?: () => void;
  }
}

// Saves the workspace as a new project, named `name`.
const saveAs = async (page: Page, name: string) => {
  await clickProjectsItem(page, "Save as…");
  const dialog = page.getByRole("dialog", { name: "Save Project As" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(switcher(page)).toContainText(name);
};

const newTestnetSandbox = async (page: Page) => {
  await expect(networkBadge(page)).toContainText(/#\d+/, {
    timeout: TRANSACTION_TIMEOUT,
  });
  await switcher(page).click();
  await page.getByRole("menuitem", { name: "New Testnet sandbox" }).click();
  await expect(switcher(page)).toContainText("Testnet sandbox", {
    timeout: TRANSACTION_TIMEOUT,
  });
};

const openProject = (
  page: Page,
  name: string,
  network: "Testnet" | "MockChain" = "Testnet",
) => clickProjectsItem(page, `${name} ${network}`);

// Holds the next switch right before its import, a real network's store
// already deleted, until
// `window.releaseStoreClear()`. clearMidenStorage starts by listing the
// databases: this deletes them there, waits, and has nothing left for it.
const holdNextStoreClear = (page: Page) =>
  page.evaluate(() => {
    const databases = indexedDB.databases.bind(indexedDB);
    indexedDB.databases = async () => {
      indexedDB.databases = databases;
      const miden = (await databases()).flatMap(({ name }) =>
        name?.toLowerCase().includes("miden") ? [name] : [],
      );
      await Promise.all(
        miden.map(
          (name) =>
            new Promise<void>((resolve) => {
              const request = indexedDB.deleteDatabase(name);
              request.onsuccess = () => resolve();
              request.onerror = () => resolve();
              request.onblocked = () => resolve();
            }),
        ),
      );
      await new Promise<void>((resolve) => {
        window.releaseStoreClear = resolve;
      });
      return [];
    };
  });

const releaseStoreClear = async (page: Page) => {
  await page.waitForFunction(() => !!window.releaseStoreClear);
  await page.evaluate(() => {
    window.releaseStoreClear?.();
    delete window.releaseStoreClear;
  });
};

// The rows of a saved project's store, its dump as a string.
const savedStore = (page: Page, name: string) =>
  page.evaluate(
    (name) =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open("PlaygroundProjects");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result;
          const transaction = database.transaction(["meta", "projects"]);
          const getMetas = transaction.objectStore("meta").getAll();
          getMetas.onsuccess = () => {
            const meta = (
              getMetas.result as { kind: string; id: string; name: string }[]
            ).find((meta) => meta.kind === "project" && meta.name === name);
            if (!meta) {
              reject(new Error(`No saved project named "${name}".`));
              return;
            }
            const get = transaction
              .objectStore("projects")
              .get(`${meta.kind}:${meta.id}`);
            get.onsuccess = () => {
              database.close();
              resolve(get.result.store);
            };
          };
        };
      }),
    name,
  );

// A second switch during the first one's import ends on the second workspace,
// with its own store.
mockChainTest(
  "a second switch during an import gets its own store",
  async ({ page }) => {
    logBrowserErrors(page);
    // The app recovers from a crash of the client with a toast only.
    const panics = clientPanics(page);
    await counterWorkspace(page, { submit: MOCK_SUBMIT });
    await saveAs(page, "With account");
    await newMockChainSandbox(page);
    await saveAs(page, "Empty");
    // Opening the active project wouldn't switch.
    await saveAs(page, "Current");

    await holdNextStoreClear(page);
    await openProject(page, "Empty", "MockChain");
    await page.waitForFunction(() => !!window.releaseStoreClear);
    await openProject(page, "With account", "MockChain");
    // The second one is queued once the menu's action is done: it reads the
    // project from IndexedDB, then sets the app's `nextState`. Neither shows in
    // the page (the menu closes before, the switcher's label and the Save item
    // already reflect the first switch), so there is no condition to wait on
    // without a test hook in the app; this is the time that read takes.
    await page.waitForTimeout(1_000);
    await releaseStoreClear(page);

    await expect(switcher(page)).toContainText("With account", {
      timeout: TRANSACTION_TIMEOUT,
    });
    await expect(
      page.getByRole("row", { name: /Counter Contract/ }),
    ).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
    await expectMockChainBadge(page);
    // On the store the second project saved.
    await saveAs(page, "Saved after");
    const after = await savedStore(page, "Saved after");
    const expected = await savedStore(page, "With account");
    const accounts = (dump: string) =>
      (JSON.parse(dump) as { accountCode: unknown[] }).accountCode.length;
    expect(accounts(expected)).toBeGreaterThan(0);
    expect(accounts(after)).toBe(accounts(expected));
    expect(panics).toEqual([]);
  },
);

// Saving during a switch would write the store being replaced over the project.
// On Testnet: a switch deletes a real network's store before the import, while
// the MockChain's is only replaced by it.
test("saving during a switch leaves the project as it was", async ({
  page,
}) => {
  logBrowserErrors(page);
  await openSynced(page, "/");
  await newTestnetSandbox(page);
  await saveAs(page, "Mine");
  await saveAs(page, "Other");
  await openProject(page, "Mine");
  await expect(switcher(page)).toContainText("Mine", {
    timeout: TRANSACTION_TIMEOUT,
  });
  const before = await savedStore(page, "Mine");

  await holdNextStoreClear(page);
  await openProject(page, "Other");
  await page.waitForFunction(() => !!window.releaseStoreClear);
  const menu = await openProjectsMenu(page);
  const save = menu.getByRole("menuitem", { name: "Save", exact: true });
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await save.click({ force: true });
  // Waits for a save that must not happen: nothing in the page reports a
  // refused save (it is dropped silently), so there is no condition to wait
  // on. Longer than a save of a sandbox store takes.
  await page.waitForTimeout(2_000);
  const during = await savedStore(page, "Mine");
  await closeMenu(page).catch(() => {});
  await releaseStoreClear(page);
  await expect(switcher(page)).toContainText("Other", {
    timeout: TRANSACTION_TIMEOUT,
  });
  expect(during.length).toBe(before.length);
});

// A store that can't be imported, in a switch without a fallback of its own,
// must not leave the app waiting forever.
mockChainTest("a failed import starts a new sandbox", async ({ page }) => {
  logBrowserErrors(page);
  const panics = clientPanics(page);
  await counterWorkspace(page, { submit: MOCK_SUBMIT });
  await expectMockChainBadge(page);
  // The next import fails: it starts by clearing the store's tables, which
  // nothing else does.
  await page.evaluate((store) => {
    const { clear } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.clear = function () {
      if (this.transaction.db.name === store) {
        IDBObjectStore.prototype.clear = clear;
        throw new Error("Store import failed (test).");
      }
      return clear.call(this);
    };
  }, MOCK_CHAIN_STORE);
  // Not `newMockChainSandbox`: it loads the page, which would undo the above.
  await switcher(page).click();
  await page.getByRole("menuitem", { name: "New MockChain sandbox" }).click();

  // The API compiles the new sandbox's counter scripts first.
  await expect(page.getByText("The workspace couldn't be opened.")).toBeVisible(
    { timeout: TRANSACTION_TIMEOUT },
  );
  await expect(
    page.getByText("A new sandbox was started instead."),
  ).toBeVisible();
  await expect(switcher(page)).toContainText("MockChain sandbox");
  await expect(page.getByRole("row", { name: /Counter Contract/ })).toHaveCount(
    0,
  );
  // Not stuck: saving is available again.
  const menu = await openProjectsMenu(page);
  await expect(
    menu.getByRole("menuitem", { name: "Save", exact: true }),
  ).not.toHaveAttribute("aria-disabled", "true");
  await closeMenu(page);
  // Nor on a store and a chain that disagree: the client still transacts.
  await createWallet(page, "Wallet A");
  expect(panics).toEqual([]);
});

// Opening the project that's already open must not throw away what changed
// since its last save.
mockChainTest(
  "clicking the active project keeps unsaved work",
  async ({ page }) => {
    logBrowserErrors(page);
    await openSynced(page, "/", MOCK_CHAIN_BADGE);
    await saveAs(page, "Mine");
    await createCounterScript(page);
    await page.getByRole("link", { name: "Accounts" }).first().click();
    await expect(page).toHaveURL(/\/accounts$/);
    const imports: string[] = [];
    page.on("console", (message) => {
      if (message.text().includes("Store imported successfully.")) {
        imports.push(message.text());
      }
    });

    await openProject(page, "Mine", "MockChain");
    await expect(page).toHaveURL(/\/accounts$/);
    // Waits for a re-import that must not happen. The URL assertion above
    // already waited for navigation, and the header has no idle indicator to
    // wait on instead, so this is longer than a reload of the project takes.
    await page.waitForTimeout(5_000);
    expect(imports).toEqual([]);
    await expect(switcher(page)).toContainText("Mine");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.getByRole("link", { name: "Scripts" }).first().click();
    await expect(page.getByText("counter-account").first()).toBeVisible();
  },
);

// A deploy that fails is tried once: each attempt asks the faucet for funds,
// and tells the user again. Its toast offers to try again.
test("a failed example deploy doesn't retry by itself", async ({ page }) => {
  logBrowserErrors(page);
  const prover = /tx-prover\.testnet\.miden\.io/;
  let attempts = 0;
  await page.route(prover, (route) => {
    attempts++;
    return route.abort();
  });
  let faucetRequests = 0;
  page.on("request", (request) => {
    if (/faucet-api\.testnet\.miden\.io/.test(request.url())) {
      faucetRequests++;
    }
  });
  await startExample(page);
  const failed = page.getByText("Counter Contract couldn't be deployed.");
  await expect(failed.first()).toBeVisible({ timeout: TRANSACTION_TIMEOUT });
  // Waits for a retry that must not happen. A retry would come from the
  // deploy effect in components/lib/network-badge.tsx re-running past its
  // `deployingWorkspaceRun` guard; the likeliest trigger is the sync loop,
  // which ticks every 2.5 s, so 10 s covers about 4 ticks. It would ask the
  // faucet first, and the prover only some 10 s later. Not a hard bound:
  // nothing in the app bounds a retry.
  const askedBefore = faucetRequests;
  // The deploy's own: they are seen.
  expect(askedBefore).toBeGreaterThan(0);
  await page.waitForTimeout(10_000);
  expect(faucetRequests).toBe(askedBefore);
  console.info("Deploy attempts:", attempts);
  expect(attempts).toBe(1);

  await page.unroute(prover);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(failed).toHaveCount(0);
  await expect(page.getByText("Counter Contract deployed.")).toBeVisible({
    timeout: 2 * TRANSACTION_TIMEOUT,
  });
  await expect(
    page.getByRole("cell", { name: "Counter Contract", exact: true }),
  ).toBeVisible();
});

// A database read that fails says so: the project is still there, not deleted.
mockChainTest(
  "a failed project read doesn't claim the project is gone",
  async ({ page }) => {
    logBrowserErrors(page);
    await openSynced(page, "/", MOCK_CHAIN_BADGE);
    await saveAs(page, "Mine");
    await saveAs(page, "Other");
    await page.evaluate(() => {
      const { get } = IDBObjectStore.prototype;
      IDBObjectStore.prototype.get = function (key) {
        if (this.name === "projects") {
          IDBObjectStore.prototype.get = get;
          throw new Error("Read failed (test).");
        }
        return get.call(this, key);
      };
    });
    await openProject(page, "Mine", "MockChain");
    await expect(page.getByText("Mine couldn't be opened.")).toBeVisible();
    await expect(page.getByText(/couldn't be read/)).toBeVisible();
    await expect(page.getByText(/It was deleted/)).toHaveCount(0);
    await expect(switcher(page)).toContainText("Other");
    // It's still there: the next try opens it.
    await openProject(page, "Mine", "MockChain");
    await expect(switcher(page)).toContainText("Mine", {
      timeout: TRANSACTION_TIMEOUT,
    });
  },
);

// A blank or taken name says what's wrong, and the dialog stays open.
mockChainTest(
  "the save dialog refuses blank and duplicate names",
  async ({ page }) => {
    logBrowserErrors(page);
    await openSynced(page, "/", MOCK_CHAIN_BADGE);
    await saveAs(page, "Mine");

    await clickProjectsItem(page, "Save as…");
    const dialog = page.getByRole("dialog", { name: "Save Project As" });
    const name = dialog.getByLabel("Name");
    const save = dialog.getByRole("button", { name: "Save", exact: true });
    // "Share project…" ends with the network too: "Not on MockChain".
    const projectRows = async () => {
      const menu = await openProjectsMenu(page);
      const count = await menu
        .getByRole("menuitem", { name: /^(?!Share project).*MockChain$/ })
        .count();
      await closeMenu(page);
      return count;
    };

    await name.fill("   ");
    await save.click();
    await expect(dialog.getByText("Enter a name.")).toBeVisible();
    await expect(dialog).toBeVisible();

    // Whatever the case and the spaces around it.
    await name.fill(" mine ");
    await expect(dialog.getByText("Enter a name.")).toHaveCount(0);
    await save.click();
    await expect(
      dialog.getByText("A project with this name already exists."),
    ).toBeVisible();
    await expect(dialog).toBeVisible();

    await name.fill("Mine 2");
    await save.click();
    await expect(dialog).toBeHidden();
    await expect(switcher(page)).toContainText("Mine 2");
    expect(await projectRows()).toBe(2);
  },
);
