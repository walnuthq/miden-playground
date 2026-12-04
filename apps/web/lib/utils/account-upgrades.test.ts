import assert from "node:assert/strict";
import { describe, test } from "node:test";
import defaultScripts from "../types/default-scripts/index.ts";
import {
  UPGRADE_MANAGER_ID,
  UPGRADE_PROCEDURE_ROOT,
  supportsAccountUpgrades,
  upgradeManagerComponent,
} from "./account-upgrades.ts";

describe("account upgrades", () => {
  test("off on Mainnet and Local, on elsewhere", () => {
    assert.equal(supportsAccountUpgrades("mm"), false);
    assert.equal(supportsAccountUpgrades("mlcl"), false);
    assert.equal(supportsAccountUpgrades("mtst"), true);
    assert.equal(supportsAccountUpgrades("mdev"), true);
    assert.equal(supportsAccountUpgrades("mmck"), true);
  });

  test("the Upgrade Manager is deployed with its Authority slot empty", () => {
    assert.deepEqual(upgradeManagerComponent(), {
      scriptId: UPGRADE_MANAGER_ID,
      storageSlots: [
        {
          name: "miden::standards::access::authority::authority_config",
          type: "value",
          value: "0",
        },
      ],
    });
  });

  test("the built-in exports the standard upgrade procedure", () => {
    const upgradeManager = defaultScripts.find(
      ({ id }) => id === UPGRADE_MANAGER_ID,
    );
    assert.equal(upgradeManager?.type, "account-component");
    assert.deepEqual(
      upgradeManager?.procedureExports.map(({ digest }) => digest),
      [UPGRADE_PROCEDURE_ROOT],
    );
    assert.deepEqual(
      upgradeManager?.metadata?.storage?.slots.map(({ name }) => name),
      upgradeManagerComponent().storageSlots.map(({ name }) => name),
    );
  });
});
