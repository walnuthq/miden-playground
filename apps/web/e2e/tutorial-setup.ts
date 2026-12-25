import { expect, type Page } from "@playwright/test";
import { MOCK_CHAIN_STORE, MOCK_TIMEOUT } from "./mock-chain";
import { setTabHidden } from "./node-health";
import { networkBadge, openSubmenu } from "./projects-menu";

// What tutorial-setup.spec.ts and tutorial-15-setup.spec.ts share: holding a
// MockChain tutorial's setup at one of its chain saves.

declare global {
  interface Window {
    setupHeld?: boolean;
    setupBlocked?: boolean;
    releaseSetup?: () => void;
  }
}

// Holds the `save`th save of the chain (from 1) made once the tutorial's
// state is the persisted one: those are the setup's, a block each (the
// switch's own save comes before). A write transaction kept open on the
// chain's database makes that save wait behind it, until
// `window.releaseSetup()`. Once per tab: after a reload the setup runs free.
export const holdSetup = (page: Page, tutorialId: string, save = 1) =>
  page.addInitScript(
    ({ heldTutorialId, heldSave }) => {
      if (sessionStorage.getItem("setupHeld")) {
        return;
      }
      // Opens the write transaction, then flags the save that waits behind it.
      const hold = () => {
        const open = indexedDB.open("PlaygroundMockChain");
        open.onsuccess = () => {
          const database = open.result;
          const transaction = database.transaction("chain", "readwrite");
          const store = transaction.objectStore("chain");
          let released = false;
          window.releaseSetup = () => {
            released = true;
          };
          // A transaction lives as long as it has requests.
          const spin = () => {
            if (!released) {
              store.count().onsuccess = spin;
            }
          };
          spin();
          transaction.oncomplete = () => database.close();
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...args) {
            if (this.name === "chain") {
              window.setupBlocked = true;
              IDBObjectStore.prototype.put = put;
            }
            return put.apply(this, args);
          };
          window.setupHeld = true;
        };
      };
      const timer = setInterval(() => {
        let tutorialId = "";
        try {
          tutorialId = JSON.parse(
            localStorage.getItem("state") ?? "{}",
          ).tutorialId;
        } catch {
          return;
        }
        if (tutorialId !== heldTutorialId) {
          return;
        }
        clearInterval(timer);
        sessionStorage.setItem("setupHeld", "1");
        if (heldSave === 1) {
          hold();
          return;
        }
        // Lets the saves before it through: the transaction is opened once
        // the one right before has asked for its write, and queues behind it.
        let saves = 0;
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          const request = put.apply(this, args);
          if (this.name === "chain" && ++saves === heldSave - 1) {
            IDBObjectStore.prototype.put = put;
            hold();
          }
          return request;
        };
      }, 5);
    },
    { heldTutorialId: tutorialId, heldSave: save },
  );

export const accountRows = (page: Page, name: string) =>
  page.getByRole("row", { name: new RegExp(name) });

export const expectSetupHeld = (page: Page) =>
  page.waitForFunction(() => window.setupBlocked === true, null, {
    timeout: MOCK_TIMEOUT,
  });

// Once the setup is held at its `save`th save, waits for a sync to be asked for
// and checks that it waits for the save. One that ran would write the block to
// the store before the chain that has it is saved, and the client would panic
// on every load after a reload. The setup proves a block per save, from block 1.
export const expectSyncHeldBack = async (page: Page, save: number) => {
  const block = new RegExp(`#${save}\\b`);
  const syncStatus = async () => {
    if (block.test(await networkBadge(page).innerText())) {
      return "wrote the block";
    }
    const waits = await page.evaluate(
      async (name) =>
        (await navigator.locks.query()).pending?.some(
          (request) => request.name === name,
        ),
      `miden-sync-${MOCK_CHAIN_STORE}`,
    );
    return waits ? "waits for the save" : "not asked for";
  };
  // The client syncs by itself every 5 s, and the app syncs it when the tab
  // shows again after it paused it for a hidden one (PauseSyncWhenHidden): ask
  // that way, not by waiting for the next one. Should the app not pause (it
  // reads the tab in an effect, and leaves another's pause alone), the next
  // auto-sync still comes.
  await setTabHidden(page, true);
  await page.waitForTimeout(100);
  await setTabHidden(page, false);
  let status = "";
  await expect
    .poll(async () => (status = await syncStatus()), { timeout: MOCK_TIMEOUT })
    .not.toBe("not asked for");
  expect(status).toBe("waits for the save");
  await expect(networkBadge(page)).not.toContainText(block);
};

// Starts, or resumes, a tutorial from the switcher: without a page load.
export const switchToTutorial = async (page: Page, title: string) => {
  const menu = await openSubmenu(page, "Tutorials");
  await menu.getByRole("menuitem", { name: title }).click();
};
