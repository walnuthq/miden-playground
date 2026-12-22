import { expect, type Page } from "@playwright/test";
import { test } from "./base-test";
import {
  importAccount,
  startExample,
  TESTNET_COUNTER_ADDRESS,
} from "./example";
import { expectMockChainBadge } from "./mock-chain";
import {
  clickProjectsItem,
  closeMenu,
  networkBadge,
  openProjectsMenu,
  saveProjectAs,
  switcher,
} from "./projects-menu";
import {
  logBrowserErrors,
  startTutorial,
  TRANSACTION_TIMEOUT,
} from "./tutorial";

const tutorial2 = "Transfer assets between wallets";
// On Testnet, with an account from the start.
const tutorial10 = "Foreign procedure invocation";
const tutorial10Id = "foreign-procedure-invocation";

// Waits for the app to be live on `network` after a switch to it: the switch
// replaces the page with the app shell, whose badge names the new network
// without a block height, until the client has re-initialized and synced. The
// page then stays (projects.spec opens a menu right away: it used to be
// remounted a few more times by the signer providers settling).
const expectNetworkSwitch = async (
  page: Page,
  network: "Testnet" | "Mainnet",
) => {
  await expect(networkBadge(page)).toContainText(network, {
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(networkBadge(page)).not.toContainText("#", {
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(networkBadge(page)).toContainText(/#\d+/, {
    timeout: TRANSACTION_TIMEOUT,
  });
};

// Opens a saved project from the submenu, whose items read "<name> <network>".
const openProject = (page: Page, item: string) => clickProjectsItem(page, item);

// Stamps a saved project's store with a newer client version, which the
// running client then refuses to import (as after a rollback).
const stampProjectWithNewerClient = (page: Page, name: string) =>
  page.evaluate(
    (name) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("PlaygroundProjects");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result;
          const transaction = database.transaction(
            ["meta", "projects"],
            "readwrite",
          );
          const metas = transaction.objectStore("meta");
          const projects = transaction.objectStore("projects");
          const getMetas = metas.getAll();
          getMetas.onsuccess = () => {
            const meta = (
              getMetas.result as { kind: string; id: string; name: string }[]
            ).find((meta) => meta.kind === "project" && meta.name === name);
            if (!meta) {
              transaction.abort();
              reject(new Error(`No saved project named "${name}".`));
              return;
            }
            const key = `${meta.kind}:${meta.id}`;
            const get = projects.get(key);
            get.onsuccess = () => {
              const project = get.result;
              const store = JSON.parse(project.store);
              for (const setting of store.settings) {
                if (setting.key === "clientVersion") {
                  setting.value.data = btoa("99.0.0");
                }
              }
              projects.put({ ...project, store: JSON.stringify(store) }, key);
            };
          };
          transaction.oncomplete = () => {
            database.close();
            resolve();
          };
          transaction.onerror = () => reject(transaction.error);
        };
      }),
    name,
  );

// An example is saved under its own title, and opens again with its scripts.
// Its account is still being deployed, which nothing here waits for. Its
// packages come from apps/api: run it along with the dev server.
test("save an example and open it again", async ({ page }) => {
  logBrowserErrors(page);
  const note = page.getByRole("link", { name: "increment-note" });
  await startExample(page);
  await expect(switcher(page)).toContainText("Counter Contract");
  await saveProjectAs(page, {
    item: "Save",
    proposed: "Counter Contract",
    name: "My example",
  });
  await switcher(page).click();
  await page.getByRole("menuitem", { name: "New Testnet sandbox" }).click();
  await expect(switcher(page)).toContainText("Testnet sandbox", {
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(note).toHaveCount(0);

  await openProject(page, "My example Testnet");
  await expect(switcher(page)).toContainText("My example", {
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(note.first()).toBeVisible();
});

// Saving a sandbox makes it a project, listed in the sidebar's Projects
// submenu, which opens it again (switching networks when needed). The Testnet
// one holds an imported account, which tells it apart without a deploy.
// Creating the Mainnet sandbox needs no wallet.
test("save, open and delete projects", async ({ page }) => {
  logBrowserErrors(page);

  await test.step("save a sandbox holding a counter as a project", async () => {
    await importAccount(page, "Counter Contract", TESTNET_COUNTER_ADDRESS);
    await expect(
      page.getByRole("row", { name: /Counter Contract/ }),
    ).toBeVisible();
    await saveProjectAs(page, {
      item: "Save",
      proposed: "Testnet sandbox",
      name: "My counter",
    });
  });

  await test.step("save it as a copy, which becomes the active project", async () => {
    await saveProjectAs(page, {
      item: "Save as…",
      proposed: "My counter copy",
      name: "My counter copy",
    });
    // Save, with an active project, saves without asking.
    await clickProjectsItem(page, "Save");
    await expect(page.getByText("Project saved.").last()).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("The project couldn't be saved.")).toHaveCount(
      0,
    );
  });

  await test.step("save a new Mainnet sandbox", async () => {
    await switcher(page).click();
    await page.getByRole("menuitem", { name: "New Mainnet sandbox" }).click();
    await expect(page).toHaveURL(/\/accounts$/);
    await expectNetworkSwitch(page, "Mainnet");
    await expect(switcher(page)).toContainText("Mainnet sandbox");
    await expect(page.getByRole("row", { name: /USDCx Faucet/ })).toBeVisible();
    await saveProjectAs(page, {
      item: "Save",
      proposed: "Mainnet sandbox",
      name: "Mainnet scratch",
    });
  });

  await test.step("the submenu lists them, most recently saved first", async () => {
    const menu = await openProjectsMenu(page);
    const items = menu.getByRole("menuitem");
    const names = (await items.allTextContents()).map((text) =>
      text.replace(/\s+/g, " ").trim(),
    );
    expect(names.slice(-3)).toEqual([
      "Mainnet scratch Mainnet",
      "My counter copy Testnet",
      "My counter Testnet",
    ]);
    // The active project is checked.
    await expect(
      items
        .filter({ hasText: "Mainnet scratch" })
        .locator("svg.text-green-500"),
    ).toHaveCount(1);
    await expect(
      items
        .filter({ hasText: "My counter copy" })
        .locator("svg.text-green-500"),
    ).toHaveCount(0);
    await closeMenu(page);
  });

  await test.step("open a Testnet project from the Mainnet sandbox", async () => {
    await openProject(page, "My counter Testnet");
    await expect(page).toHaveURL(/\/accounts$/);
    await expectNetworkSwitch(page, "Testnet");
    await expect(switcher(page)).toContainText("My counter");
    await expect(
      page.getByRole("row", { name: /Counter Contract/ }),
    ).toBeVisible({ timeout: 60_000 });
  });

  await test.step("open the Mainnet project back", async () => {
    await openProject(page, "Mainnet scratch Mainnet");
    await expect(page).toHaveURL(/\/accounts$/);
    await expectNetworkSwitch(page, "Mainnet");
    await expect(switcher(page)).toContainText("Mainnet scratch");
    await expect(page.getByRole("row", { name: /USDCx Faucet/ })).toBeVisible();
    await expect(
      page.getByRole("row", { name: /Counter Contract/ }),
    ).toBeHidden();
  });

  await test.step("delete the active project", async () => {
    await clickProjectsItem(page, "Delete project");
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete project" })
      .click();
    await expect(page.getByText("Project deleted.")).toBeVisible();
    // The workspace stays, as an unsaved sandbox.
    await expect(switcher(page)).toContainText("Mainnet sandbox");
    await expect(page.getByRole("row", { name: /USDCx Faucet/ })).toBeVisible();
    const reopened = await openProjectsMenu(page);
    await expect(
      reopened.getByRole("menuitem", { name: "Mainnet scratch Mainnet" }),
    ).toHaveCount(0);
    await expect(
      reopened.getByRole("menuitem", { name: "Delete project" }),
    ).toHaveAttribute("aria-disabled", "true");
    await closeMenu(page);
  });

  await test.step("a project the client refuses starts a new sandbox", async () => {
    await stampProjectWithNewerClient(page, "My counter");
    await openProject(page, "My counter Testnet");
    // The toast shows once the new client imported the fallback, while the
    // switch is still being watched: wait for both at once.
    await Promise.all([
      expect(page.getByText("The project couldn't be restored.")).toBeVisible({
        timeout: TRANSACTION_TIMEOUT,
      }),
      expectNetworkSwitch(page, "Testnet"),
    ]);
    await expect(switcher(page)).toContainText("Testnet sandbox");
    await expect(page.getByRole("row", { name: /USDCx Faucet/ })).toBeVisible();
    await expect(
      page.getByRole("row", { name: /Counter Contract/ }),
    ).toBeHidden();
    // The other Testnet project still opens.
    await openProject(page, "My counter copy Testnet");
    await expect(switcher(page)).toContainText("My counter copy");
    await expect(
      page.getByRole("row", { name: /Counter Contract/ }),
    ).toBeVisible({ timeout: 60_000 });
  });

  await test.step("a tutorial lists the projects, without saving", async () => {
    await switcher(page).click();
    await page.getByRole("menuitem", { name: "Tutorials" }).click();
    await page.getByRole("menuitem", { name: /^2\. / }).click();
    await expect(switcher(page)).toContainText(tutorial2, { timeout: 60_000 });
    await expectMockChainBadge(page);
    await expect(page.getByRole("row", { name: /Wallet A/ })).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.getByRole("row", { name: /Counter Contract/ }),
    ).toBeHidden();
    const menu = await openProjectsMenu(page);
    for (const name of ["Save", "Save as…", "Delete project"]) {
      await expect(
        menu.getByRole("menuitem", { name, exact: true }),
      ).toHaveCount(0);
    }
    await expect(
      menu.getByRole("menuitem", { name: "My counter copy Testnet" }),
    ).toBeVisible();
    await closeMenu(page);
  });

  await test.step("open a project from the tutorial, which can be resumed", async () => {
    await openProject(page, "My counter copy Testnet");
    await expect(switcher(page)).toContainText("My counter copy", {
      timeout: 60_000,
    });
    await expect(
      page.getByRole("row", { name: /Counter Contract/ }),
    ).toBeVisible({ timeout: 60_000 });
    await switcher(page).click();
    await page.getByRole("menuitem", { name: "Tutorials" }).click();
    await expect(
      page.getByRole("menuitem", { name: /^2\. / }).getByTitle("In progress"),
    ).toBeVisible();
    await closeMenu(page);
  });
});

// The node's submit method, as named in the SDK's WASM (NodeService/SubmitProvenTx).
// The `$` keeps it from matching SubmitProvenTxBatch.
const SUBMIT_ROUTE =
  /rpc\.testnet\.miden\.io\/miden\.node\.v1\.NodeService\/SubmitProvenTx$/;

// How long the client waits for the prover and for the node's submit before
// giving up (local, testnet, 2026-11-11: about 10.0 s and 10.2 s).
const PROVER_DEADLINE_MS = 10_000;
const SUBMIT_DEADLINE_MS = 10_200;
// Mirrors TRANSACTION_COMMIT_TIMEOUT in apps/web/hooks/use-fund-account.ts.
const TRANSACTION_COMMIT_TIMEOUT_MS = 60_000;

// Leaving an example while its account is being deployed abandons the deploy,
// which must not report to, or add its account to, the next workspace. The
// proof is held back so the deploy is mid-transaction during the switch.
test("a deploy still running doesn't reach the next workspace", async ({
  page,
}) => {
  logBrowserErrors(page);
  // Registered from the start: the warning comes during the switch, before
  // the proof is released.
  let deployAbandoned = false;
  page.on("console", (message) => {
    if (message.text().includes("deploy abandoned")) {
      deployAbandoned = true;
    }
  });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let proving = () => {};
  const provingStarted = new Promise<void>((resolve) => {
    proving = resolve;
  });
  await page.route(/prover/, async (route) => {
    proving();
    await held;
    try {
      await route.continue();
    } catch {
      // The page abandoned the request meanwhile.
    }
  });
  let submitted = false;
  await page.route(SUBMIT_ROUTE, async (route) => {
    submitted = true;
    try {
      await route.continue();
    } catch {
      // The page abandoned the request meanwhile.
    }
  });
  await startExample(page);
  await provingStarted;

  await switcher(page).click();
  await page.getByRole("menuitem", { name: "Tutorials" }).click();
  await page.getByRole("menuitem", { name: /^2\. / }).click();
  await expect(switcher(page)).toContainText(tutorial2, { timeout: 60_000 });
  await expectMockChainBadge(page);
  await expect(page.getByRole("row", { name: /Wallet A/ })).toBeVisible({
    timeout: 60_000,
  });
  // The prover is held for the whole switch (about 10.4 s, measured
  // 2026-11-11), which outlasts its deadline of about 10 s: the deploy ends
  // with "deploy abandoned" and never submits. The test waits on that warning
  // and fails if a submit gets through, because then it no longer covers the
  // failing path (the next test covers the succeeding one).
  release();
  await expect
    .poll(() => deployAbandoned, {
      message: "the deploy never ended with the abandoned warning",
      timeout: PROVER_DEADLINE_MS + 15_000,
    })
    .toBe(true);
  expect(
    submitted,
    "a submit got through: the deploy no longer fails during the switch, see the comment above",
  ).toBe(false);
  // The settle lets the page render whatever the abandoned deploy wrote.
  await page.waitForTimeout(5_000);
  await expect(page.getByRole("row", { name: /Counter Contract/ })).toHaveCount(
    0,
  );
  await expect(
    page.getByText(/Counter Contract (deployed|couldn't)/),
  ).toHaveCount(0);
});

// The tutorial snapshot saved when leaving it: its app state, its store and
// when it was saved, read from the saved projects' database.
const savedTutorial = (page: Page, id: string) =>
  page.evaluate(
    (id) =>
      new Promise<{ state: string; store: string; savedAt: number }>(
        (resolve, reject) => {
          const open = indexedDB.open("PlaygroundProjects");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const database = open.result;
            const get = database
              .transaction("projects")
              .objectStore("projects")
              .get(`tutorial:${id}`);
            get.onsuccess = () => {
              database.close();
              if (!get.result) {
                reject(new Error(`No saved tutorial "${id}".`));
                return;
              }
              const { state, store, savedAt } = get.result;
              resolve({ state, store, savedAt });
            };
          };
        },
      ),
    id,
  );

// A deploy that succeeds after the user left the example must not write into
// the next workspace either: the Miden client is the same instance across a
// switch, so a transaction submitted after the next store was imported could
// land in that store. The app imports the next store once the proof in progress
// is in, and the deploy submits after that. So the prover is held only until
// the switch asks for the old store to be deleted: released before, the deploy
// could submit first; held longer, it would hold the switch too, and run into
// the prover's deadline. The submit is held until the next tutorial's `Counter
// Contract` is listed (its store is imported). The test asserts the submit was
// answered after the import, then that nothing of the deploy shows up in the
// tutorial or in its saved store.
//
// Starting tutorial 10 has the API compile its scripts, which took 8 of that
// deadline's 10 s (production, 2026-12-22). So the test starts it beforehand
// and resumes it for the switch: its scripts and its account come from its
// snapshot. Resuming asks the API for the scripts too, for the state to fall
// back on, hence the API cut meanwhile.
test("a deploy that succeeds after leaving its example doesn't reach the next workspace", async ({
  page,
}) => {
  logBrowserErrors(page);
  // Tutorial 10 opens on its scripts page: its accounts are read from the
  // sidebar, without a page load, which would cut the deploy.
  const counterLinks = page.getByRole("link", {
    name: "Counter Contract",
    exact: true,
  });
  // Registered from the start: the warning comes 1-2 s after the node's answer.
  let deployAbandoned = false;
  page.on("console", (message) => {
    if (message.text().includes("deploy abandoned")) {
      deployAbandoned = true;
    }
  });
  let proverFired = () => {};
  const proverStarted = new Promise<void>((resolve) => {
    proverFired = resolve;
  });
  let releaseProver = () => {};
  const switching = new Promise<void>((resolve) => {
    releaseProver = resolve;
  });
  let imported = false;
  let importedBeforeSubmit = false;
  let submitted = false;
  // The prover and the node are called through the page (continue, not fetch:
  // a request replayed from Node is refused by their load balancer).
  await page.route(/prover/, async (route) => {
    proverFired();
    await switching;
    await route.continue();
  });
  await page.route(SUBMIT_ROUTE, async (route) => {
    submitted = true;
    const until = Date.now() + SUBMIT_DEADLINE_MS - 3_000;
    while (!imported && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    importedBeforeSubmit = imported;
    await route.continue();
  });
  await startTutorial(page, tutorial10);
  await expect(counterLinks).toHaveCount(1, { timeout: 60_000 });
  // Saves the tutorial, as it leaves it.
  await startExample(page);
  await proverStarted;
  // Awaited from here, so that starting the tutorial doesn't use up its timeout.
  const submitAnswer = page
    .waitForResponse((response) => SUBMIT_ROUTE.test(response.url()), {
      timeout: 120_000,
    })
    .then(
      (response) => response.status(),
      () => null,
    );

  // The requests that start a tutorial's scripts: a template's, an example's.
  for (const url of ["**/scripts", "**/scripts/examples/*"]) {
    await page.route(url, (route) =>
      route.request().method() === "POST" ? route.abort() : route.fallback(),
    );
  }
  await switcher(page).click();
  await page.getByRole("menuitem", { name: "Tutorials" }).click();
  // Dexie's message, when a store it holds open is to be deleted.
  const storeDeleted = page.waitForEvent("console", (message) =>
    message.text().includes("wants to delete database 'MidenClientDB_mtst'"),
  );
  await page.getByRole("menuitem", { name: /^10\. / }).click();
  await storeDeleted;
  releaseProver();
  await expect(switcher(page)).toContainText(tutorial10, { timeout: 60_000 });
  // The tutorial's own Counter Contract, in its snapshot.
  await expect(counterLinks).toHaveCount(1, { timeout: 60_000 });
  imported = true;
  expect(await submitAnswer, "the node never answered the submit").toBe(200);
  expect(
    submitted,
    "the deploy never submitted: the timings changed, see the comment above",
  ).toBe(true);
  expect(
    importedBeforeSubmit,
    "the next store wasn't imported while the submit was held: the order changed, see the comment above",
  ).toBe(true);
  // Observed: applying the answered transaction fails in the new store (its
  // account isn't there), and the deploy ends by logging "deploy abandoned".
  // The wait counts from the answer and covers the app's 60 s commit wait
  // plus a margin. If the warning stops appearing, the test fails here:
  // someone has to look at the new behaviour.
  await expect
    .poll(() => deployAbandoned, {
      message: "the late deploy never ended with the abandoned warning",
      timeout: TRANSACTION_COMMIT_TIMEOUT_MS + 15_000,
    })
    .toBe(true);
  // The settle lets the page render whatever the deploy wrote.
  await page.waitForTimeout(5_000);
  // Still the tutorial's only: the example's deploy added none.
  await expect(counterLinks).toHaveCount(1);
  await expect(
    page.getByText(/Counter Contract (deployed|couldn't)/),
  ).toHaveCount(0);

  // Leaving the tutorial saves its snapshot, whose store lists accounts by
  // id (hex, as the app state's accounts do): none may be missing from the
  // state, which the deploy's account would be.
  const resumed = await savedTutorial(page, tutorial10Id);
  await switcher(page).click();
  await page.getByRole("menuitem", { name: "New Testnet sandbox" }).click();
  await expect(switcher(page)).toContainText("Testnet sandbox", {
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(networkBadge(page)).toContainText(/#\d+/, {
    timeout: TRANSACTION_TIMEOUT,
  });
  const { state, store, savedAt } = await savedTutorial(page, tutorial10Id);
  // Not the snapshot the tutorial was resumed from.
  expect(savedAt, "leaving the tutorial didn't save it again").toBeGreaterThan(
    resumed.savedAt,
  );
  const normalize = (id: string) => id.toLowerCase().replace(/^0x/, "");
  const stateIds = new Set(
    (JSON.parse(state) as { accounts: { id: string }[] }).accounts.map(
      (account) => normalize(account.id),
    ),
  );
  const storeIds = (
    JSON.parse(store) as { latestAccountHeaders: { id: string }[] }
  ).latestAccountHeaders.map((account) => normalize(account.id));
  expect(storeIds.length).toBeGreaterThan(0);
  expect(storeIds.filter((id) => !stateIds.has(id))).toEqual([]);
});
