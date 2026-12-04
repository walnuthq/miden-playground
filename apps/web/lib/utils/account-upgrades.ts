// Upgrading a deployed account's code (spec/account-upgrades.md). An account
// can be upgraded when its code has the standard `upgrade` procedure, which
// the built-in Upgrade Manager component brings. No SDK import: the unit tests
// run on plain node, and the deploy dialog's checkbox reads it.
import { upgradeManagerStorage } from "../types/default-scripts/storage-schemas.ts";
import type { NetworkId } from "../types/network.ts";
import type { StorageSlot } from "../types/storage-slot.ts";
import { schemaStorageSlots } from "./storage-schema.ts";

export const UPGRADE_MANAGER_ID = "upgrade-manager";

// The root of the standard `upgrade` procedure (spec/account-upgrades.md,
// step 0.5): an account whose code has it can be upgraded, whichever component
// brought it. It takes the new code's commitment and needs the code itself in
// the advice map, which only the upgrade action provides.
export const UPGRADE_PROCEDURE_ROOT =
  "0xb3178e4f59112b68ed6c6b878146e886040c4e1e5500b5aaecbc91d790c50612";

// Off on Mainnet until an upgrade has been seen on Testnet. Its node runs
// protocol 0.19 like Testnet's, by inference only (step 0.9 of the spec).
const upgradeNetworks: NetworkId[] = ["mmck", "mtst", "mdev", "mlcl"];

export const supportsAccountUpgrades = (networkId: NetworkId) =>
  upgradeNetworks.includes(networkId);

// The component an upgradable account is deployed with: the Upgrade Manager,
// its `Authority` slot empty (the account's auth procedure alone authorises an
// upgrade). The slot isn't the user's to edit.
export const upgradeManagerComponent = (): {
  scriptId: string;
  storageSlots: StorageSlot[];
} => ({
  scriptId: UPGRADE_MANAGER_ID,
  storageSlots: schemaStorageSlots(upgradeManagerStorage),
});
