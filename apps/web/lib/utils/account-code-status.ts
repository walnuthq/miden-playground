// What an account's code says about its components (spec/account-upgrades.md,
// PR B): which ones it runs an older build of, and what an upgrade to a new
// build would put in its storage. The code itself is asked through
// `hasProcedure` (useAccountCodeStatus); this module only reasons on the
// answers. No SDK import: the unit tests run on plain node.
import type { StorageItem } from "../types/account.ts";
import type { Script } from "../types/script.ts";
import type { StorageSlot } from "../types/storage-slot.ts";
import {
  componentStorageSlots,
  isBuiltInScript,
} from "./account-components.ts";

// The roots to ask an account's code for: the upgrade procedure's, and every
// export of its non-built-in components.
export const codeStatusRoots = ({
  componentScripts,
  upgradeRoot,
}: {
  componentScripts: Pick<Script, "id" | "procedureExports">[];
  upgradeRoot: string;
}) => [
  ...new Set([
    upgradeRoot,
    ...componentScripts
      .filter((script) => !isBuiltInScript(script))
      .flatMap(({ procedureExports }) =>
        procedureExports.map(({ digest }) => digest),
      ),
  ]),
];

// The components the account runs an older build of: a non-built-in one with
// an export whose root isn't in the code. A recompile replaces the script in
// place, so its exports are the new build's.
export const staleComponentIds = ({
  componentScripts,
  missingRoots,
}: {
  componentScripts: Pick<Script, "id" | "procedureExports">[];
  missingRoots: string[];
}) =>
  componentScripts
    .filter(
      (script) =>
        !isBuiltInScript(script) &&
        script.procedureExports.some(({ digest }) =>
          missingRoots.includes(digest),
        ),
    )
    .map(({ id }) => id);

// The components an upgrade builds the new code from: the account's, in its
// order, `replacedId` swapped for `scriptId`, without the basic wallet (the
// builder adds it). Each with its slots at empty values, named and typed by
// its script's schema, else as the account's storage has them: the code
// doesn't depend on the values, and the storage is kept as it is.
export const upgradeComponents = ({
  componentIds,
  replacedId,
  scriptId,
  scripts,
  storage,
}: {
  componentIds: string[];
  replacedId: string;
  scriptId: string;
  scripts: Script[];
  storage: StorageItem[];
}) =>
  componentIds
    .filter((id) => id !== "basic-wallet")
    .map((id) => (id === replacedId ? scriptId : id))
    .map((id) => {
      const script = scripts.find((script) => script.id === id);
      const slots = script ? componentStorageSlots(script, storage) : [];
      return {
        scriptId: id,
        storageSlots: slots.map(({ name, type }): StorageSlot => ({
          name,
          type,
          value: type === "value" ? "0" : "",
        })),
      };
    });

// The slot the builder adds to every account (`build()`'s storage schema
// commitment): on both sides of a comparison, never a component's.
const SCHEMA_COMMITMENT_SLOT =
  "miden::standards::inspection::storage_schema::commitment";

export type LayoutMismatch = {
  name: string;
  reason: "added" | "removed" | "kind";
};

// How the new code's storage layout differs from the account's: slots the
// new components declare and the account lacks, slots the account has and
// they don't declare, and slots whose kind (value or map) differs. Names and
// kinds only: a slot's type inside a word isn't known.
export const storageLayoutMismatches = ({
  newSlots,
  storage,
}: {
  newSlots: Pick<StorageSlot, "name" | "type">[];
  storage: Pick<StorageItem, "name" | "type">[];
}): LayoutMismatch[] => {
  const relevant = <T extends { name: string }>(slots: T[]) =>
    slots.filter(({ name }) => name !== SCHEMA_COMMITMENT_SLOT);
  const added = relevant(newSlots)
    .filter(({ name }) => !storage.some((item) => item.name === name))
    .map(({ name }) => ({ name, reason: "added" as const }));
  const removed = relevant(storage)
    .filter(({ name }) => !newSlots.some((slot) => slot.name === name))
    .map(({ name }) => ({ name, reason: "removed" as const }));
  const kind = relevant(newSlots)
    .filter(({ name, type }) =>
      storage.some((item) => item.name === name && item.type !== type),
    )
    .map(({ name }) => ({ name, reason: "kind" as const }));
  return [...added, ...removed, ...kind];
};
