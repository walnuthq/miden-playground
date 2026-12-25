import { expect, type Page } from "@playwright/test";
import { goToPage, networkBadge, openSynced, switcher } from "./projects-menu";
import { submitDialog } from "./settled";
import {
  expectStep,
  startTutorial,
  TRANSACTION_TIMEOUT,
  tutorialCard,
} from "./tutorial";

// The MockChain (`mmck`): the chain runs in the browser, so nothing reaches a
// node, a prover or a faucet, and a block is proven after each transaction.
// What a transaction, a deploy or a sync is given there.
export const MOCK_TIMEOUT = 30_000;
// How `submitDialog` (./settled.ts) and `submitPreview` (./example.ts) submit
// there: nothing is remote, so a failure isn't transient and fails at once.
export const MOCK_SUBMIT = { timeout: MOCK_TIMEOUT, retries: 0 };
// The store of the app's client there: the SDK's default name.
export const MOCK_CHAIN_STORE = "mock_client_db";
// Its addresses carry its own prefix, on the pages and in their URLs.
export const MOCK_ACCOUNT_URL = /\/accounts\/mmck1[0-9a-z]+$/;
// The header badge once the switch to the MockChain is over.
export const MOCK_CHAIN_BADGE = /MockChain\s*\|\s*#\d+/;

// Waits for the switch to the MockChain to be over. The badge names it: until
// then it still shows the previous network's height, and the page that
// network's menus (against production the switch is slow enough for a click
// to land there). From a MockChain workspace to another, the badge names the
// network all along: wait for what the next workspace shows (a tutorial's
// step, `expectNewMockChainSandbox`) too. The wait is a real network's: the
// switch can start from one, and the API's counter packages can come first.
export const expectMockChainBadge = (page: Page) =>
  expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE, {
    timeout: TRANSACTION_TIMEOUT,
  });

// Waits for a MockChain sandbox just asked for, from any workspace. From
// another MockChain one the badge is the old one's, and an empty one looks the
// same: the new one lands once the API has compiled its counter scripts,
// seconds under load, and those are what a sandbox the test started on
// (./mock-chain-start.ts) doesn't have. A switch made before then is
// overwritten when it lands.
export const expectNewMockChainSandbox = async (page: Page) => {
  await expect(page).toHaveURL(/\/accounts$/, { timeout: TRANSACTION_TIMEOUT });
  // A fresh mock chain: no public faucet, and a block height of its own.
  await expectMockChainBadge(page);
  // From the app's state: a phone's closed sidebar doesn't list the scripts.
  await page.waitForFunction(
    () =>
      (
        JSON.parse(localStorage.getItem("state") ?? "{}") as {
          scripts?: { name: string }[];
        }
      ).scripts?.some(({ name }) => name === "counter-account"),
    null,
    { timeout: TRANSACTION_TIMEOUT },
  );
  // The one before it, if it had these scripts too, had accounts.
  await expect(page.getByText("No results.")).toBeVisible({
    timeout: TRANSACTION_TIMEOUT,
  });
};

export const newMockChainSandbox = async (page: Page) => {
  await openSynced(page, "/");
  await switcher(page).click();
  // The menu is open once its other entries show.
  await expect(
    page.getByRole("menuitem", { name: "New Testnet sandbox" }),
  ).toBeVisible();
  await page.getByRole("menuitem", { name: "New MockChain sandbox" }).click();
  await expectNewMockChainSandbox(page);
};

export const openAccount = async (page: Page, name: string) => {
  await goToPage(page, "Accounts");
  await page.getByRole("cell", { name, exact: true }).click();
  await expect(page).toHaveURL(MOCK_ACCOUNT_URL);
  await expect(page.getByRole("row", { name: /^Name/ })).toHaveText(
    new RegExp(`^Name\\s*${name}$`),
  );
};

// Creates a wallet from the accounts page, which is open.
export const createWallet = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Create new wallet" }).click();
  const dialog = page.getByRole("dialog", { name: "Create Wallet" });
  await dialog.getByRole("textbox", { name: "Name" }).fill(name);
  await submitDialog(dialog, "Create", MOCK_SUBMIT);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText(
    "Public",
  );
};

// Leaves the MockChain tutorial titled `tutorial` for the one titled `via`,
// then resumes it from its card at `step`: its chain comes back with the
// saved state, where the tutorial finds its accounts again by their
// components. Each switch is over once the badge names its network: `landed`
// waits for the other tutorial's.
export const leaveAndResume = async (
  page: Page,
  {
    tutorial,
    via,
    step,
    landed,
  }: {
    tutorial: string;
    via: string;
    step: number;
    landed: (page: Page) => Promise<void>;
  },
) => {
  await startTutorial(page, via);
  await landed(page);
  const card = await tutorialCard(page, tutorial);
  await card.getByRole("button", { name: "Resume tutorial" }).click();
  await expectStep(page, step);
  // Back from the other tutorial's chain.
  await expectMockChainBadge(page);
};

declare global {
  interface Window {
    importSyncs?: {
      on: boolean;
      writes: number;
      asked: number;
      during: number;
    };
  }
}

// The client's panics, as they're logged.
export const clientPanics = (page: Page) => {
  const panics: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("panicked at")) {
      panics.push(message.text());
    }
  });
  return panics;
};

// Before the first page load, for `syncDuringImports`: gets hold of the SDK's
// auto-sync (every 5 s, `autoSyncInterval`), and of the writes to the
// MockChain's store and the syncs' lock requests.
export const watchImports = (page: Page) =>
  page.addInitScript(() => {
    const syncs = { on: false, writes: 0, asked: 0, during: 0 };
    window.importSyncs = syncs;
    const setInterval = window.setInterval.bind(window);
    let autoSync = () => {};
    window.setInterval = ((handler: () => void, ms?: number) => {
      if (ms === 5_000) {
        autoSync = handler;
      }
      return setInterval(handler, ms);
    }) as typeof window.setInterval;
    const request = navigator.locks.request.bind(navigator.locks) as (
      ...args: unknown[]
    ) => Promise<unknown>;
    navigator.locks.request = ((...args: unknown[]) => {
      if (args[0] === "miden-sync-mock_client_db" && syncs.writes > 0) {
        syncs.asked += 1;
      }
      return request(...args);
    }) as typeof navigator.locks.request;
    for (const method of ["add", "put"] as const) {
      const write = IDBObjectStore.prototype[method];
      IDBObjectStore.prototype[method] = function (...args) {
        if (syncs.on && this.transaction.db.name === "mock_client_db") {
          syncs.writes += 1;
          // Those asked for between two writes.
          syncs.during = syncs.asked;
          // From a task of its own, as its timer does: started in here, its
          // reads would join the import's transaction (Dexie's zones).
          setTimeout(autoSync);
        }
        return write.apply(this, args);
      };
    }
  });

// From here, the auto-sync runs while a store is imported, where timing rarely
// puts it. Until `syncsDuringImports`, which tells how many did.
export const syncDuringImports = (page: Page) =>
  page.evaluate(() => {
    if (window.importSyncs) {
      window.importSyncs.on = true;
    }
  });

export const syncsDuringImports = (page: Page) =>
  page.evaluate(() => {
    if (!window.importSyncs) {
      return 0;
    }
    window.importSyncs.on = false;
    return window.importSyncs.during;
  });

declare global {
  interface Window {
    chainSaveHeld?: boolean;
  }
}

// Holds the next save of the chain, from now until the page goes: a write
// transaction kept open on the chain's database makes it wait behind it.
// Resolves once the hold is in place; `expectChainSaveHeld` waits for the save.
// `holdSetup` (./tutorial-setup.ts) does the same from before the page loads.
export const holdNextChainSave = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("PlaygroundMockChain");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const store = open.result
            .transaction("chain", "readwrite")
            .objectStore("chain");
          // A transaction lives as long as it has requests.
          const spin = () => {
            store.count().onsuccess = spin;
          };
          spin();
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...args) {
            if (this.name === "chain") {
              window.chainSaveHeld = true;
              IDBObjectStore.prototype.put = put;
            }
            return put.apply(this, args);
          };
          resolve();
        };
      }),
  );

export const expectChainSaveHeld = (page: Page) =>
  page.waitForFunction(() => window.chainSaveHeld === true, null, {
    timeout: MOCK_TIMEOUT,
  });

// From now until the page goes, the chain can't be saved, as on a full disk.
export const failChainSaves = (page: Page) =>
  page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "chain") {
        throw new DOMException(
          "The quota has been exceeded.",
          "QuotaExceededError",
        );
      }
      return put.apply(this, args);
    };
  });

declare global {
  interface Window {
    ticksHeld?: boolean;
  }
}

// Lets `holdTicks` stop what the page does on an interval of a second or more:
// the app's sync loop and the SDK's auto-sync. Shorter intervals and timeouts
// run on. Call it before the page loads.
export const watchTicks = (page: Page) =>
  page.addInitScript(() => {
    const setInterval = window.setInterval;
    window.setInterval = ((
      handler: TimerHandler,
      delay?: number,
      ...args: unknown[]
    ) =>
      setInterval(
        typeof handler === "function" && (delay ?? 0) >= 1_000
          ? (...passed: unknown[]) => {
              if (!window.ticksHeld) {
                handler(...passed);
              }
            }
          : handler,
        delay,
        ...args,
      )) as typeof window.setInterval;
  });

// Holds those intervals' ticks, or lets them run again (`watchTicks`). While
// they're held, what shows up on the page came without waiting for one.
export const holdTicks = (page: Page, held: boolean) =>
  page.evaluate((hold) => {
    window.ticksHeld = hold;
  }, held);
