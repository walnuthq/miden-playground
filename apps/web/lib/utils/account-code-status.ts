// What an account's code says about its components (spec/account-upgrades.md,
// PR B): which ones it runs an older build of, and what an upgrade to a new
// build would put in its storage. The code itself is asked through
// `hasProcedure` (useAccountCodeStatus); this module only reasons on the
// answers. No SDK import: the unit tests run on plain node.
import type { StorageItem } from "../types/account.ts";
import type { Script } from "../types/script.ts";
import type { StorageSlot } from "../types/storage-slot.ts";
import {
  authComponents,
  componentStorageSlots,
  deployableAccountComponents,
  isBuiltInScript,
} from "./account-components.ts";
import { SINGLE_SIG_ID } from "./single-sig.ts";

// The roots to ask an account's code for: the known ones (the upgrade
// procedure's, set_public_key's), and every export of its non-built-in
// components.
export const codeStatusRoots = ({
  componentScripts,
  knownRoots,
}: {
  componentScripts: Pick<Script, "id" | "procedureExports">[];
  knownRoots: string[];
}) => [
  ...new Set([
    ...knownRoots,
    ...componentScripts
      .filter((script) => !isBuiltInScript(script))
      .flatMap(({ procedureExports }) =>
        procedureExports.map(({ digest }) => digest),
      ),
  ]),
];

// The roots the code lacks that its components answer for: a known root
// (asked of every account) only when one of them exports it. The Rotatable
// Single Sig is a user's script, so a build of it the code doesn't run must
// still show as stale.
export const componentMissingRoots = ({
  componentScripts,
  knownRoots,
  missing,
}: {
  componentScripts: Pick<Script, "procedureExports">[];
  knownRoots: string[];
  missing: string[];
}) => {
  const exported = new Set(
    componentScripts.flatMap(({ procedureExports }) =>
      procedureExports.map(({ digest }) => digest),
    ),
  );
  return missing.filter(
    (root) => !knownRoots.includes(root) || exported.has(root),
  );
};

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

// An authentication component an upgrade may put in or take out: the
// built-in Single Sig, or one of the user's. No Auth, the guarded multisig
// and the network account are fixed: their storage is another layout, and
// the last two aren't built from their slots alone.
const isSwappableAuth = (script: Pick<Script, "id">) =>
  script.id === SINGLE_SIG_ID || !isBuiltInScript(script);

// What an upgrade can replace on an account, and with what: its
// authentication component and its own (non-built-in) account component.
// `replacedId` is the account's component, `choices` what the dialog offers
// in its place, the component itself included: none when it's fixed, or
// when the account has no such component.
//
// What a user's authentication component checks isn't known here: the
// storage layout check is what refuses one with other slots.
export const upgradeTargets = ({
  componentIds,
  scripts,
}: {
  componentIds: string[];
  scripts: Script[];
}) => {
  const componentScripts = componentIds.flatMap((id) =>
    scripts.filter((script) => script.id === id),
  );
  const authScript = componentScripts.find(
    ({ type }) => type === "authentication-component",
  );
  const componentScript = componentScripts.find(
    (script) => script.type === "account-component" && !isBuiltInScript(script),
  );
  return {
    auth: {
      replacedId: authScript?.id ?? "",
      choices:
        authScript && isSwappableAuth(authScript)
          ? authComponents(scripts).filter(isSwappableAuth)
          : [],
    },
    component: {
      replacedId: componentScript?.id ?? "",
      choices: componentScript ? deployableAccountComponents(scripts) : [],
    },
  };
};

// The components an upgrade builds the new code from: the account's, in its
// order, each id in `replacements` swapped for its new script, without the
// basic wallet (the builder adds it). Each with its slots at empty values,
// named and typed by its script's schema, else as the account's storage has
// them: the code doesn't depend on the values, and the storage is kept as it
// is.
export const upgradeComponents = ({
  componentIds,
  replacements,
  scripts,
  storage,
}: {
  componentIds: string[];
  // The account's component ids, each to the id of the script that takes
  // its place.
  replacements: Record<string, string>;
  scripts: Script[];
  storage: StorageItem[];
}) =>
  componentIds
    .filter((id) => id !== "basic-wallet")
    .map((id) => replacements[id] ?? id)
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
