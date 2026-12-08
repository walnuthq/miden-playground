// An account component is a script of type `account-component` or
// `authentication-component`: the built-ins assembled from MASM, and the
// packages the user compiles or imports. Its storage layout is the script's
// storage schema (`metadata.storage`). No SDK import. Not in script.ts: the
// built-in scripts import that module, and this one imports them.
import type { StorageItem } from "@/lib/types/account";
import defaultScripts, { defaultScriptIds } from "@/lib/types/default-scripts";
import type { Script } from "@/lib/types/script";
import type { StorageSlotType } from "@/lib/types/storage-slot";
import { storageSlotPrefix } from "@/lib/utils/storage-slots";

// The built-in components' titles, in the order the Deploy dialog lists them.
// Every other component goes by its script's name.
const builtInComponentTitles: Record<string, string> = {
  "auth-no-auth": "No Auth",
  "auth-single-sig": "Single Sig",
  "auth-guarded-multisig": "Guarded Multisig",
  "auth-network-account": "Network Account",
  "basic-wallet": "Basic Wallet",
  "upgrade-manager": "Upgrade Manager",
  "fungible-faucet": "Fungible Faucet",
};

const builtInOrder = Object.keys(builtInComponentTitles);

// A script the code defines (lib/types/default-scripts), or a retired one's
// persisted copy.
export const isBuiltInScript = ({ id }: Pick<Script, "id">) =>
  defaultScriptIds.includes(id);

export const componentTitle = ({ id, name }: Pick<Script, "id" | "name">) =>
  builtInComponentTitles[id] ?? name;

const isCompiledPackage = ({ status, masp }: Script) =>
  status === "compiled" && masp !== "";

// The account components an account can be deployed with: the user's
// compiled packages (the built-in wallet and faucet come with their own
// dialogs).
export const deployableAccountComponents = (scripts: Script[]) =>
  scripts.filter(
    (script) =>
      script.type === "account-component" &&
      isCompiledPackage(script) &&
      !isBuiltInScript(script),
  );

// The authentication components an account can be deployed with: the
// built-in ones, then the user's compiled packages.
export const authComponents = (scripts: Script[]) => [
  ...defaultScripts
    .filter(({ type }) => type === "authentication-component")
    .toSorted(
      (a, b) => builtInOrder.indexOf(a.id) - builtInOrder.indexOf(b.id),
    ),
  ...scripts.filter(
    (script) =>
      script.type === "authentication-component" &&
      isCompiledPackage(script) &&
      !isBuiltInScript(script),
  ),
];

// The slots of an account's storage that belong to a component: those its
// script's schema declares, else (a package without a schema) those named
// with its package's prefix, as the templates name them (`storageSlotPrefix`).
// A schema's slot comes with its description, when it has one.
export const componentStorageSlots = (
  { name, metadata }: Pick<Script, "name" | "metadata">,
  storage: StorageItem[],
): { name: string; type: StorageSlotType; description?: string }[] =>
  metadata?.storage
    ? metadata.storage.slots.map(({ name, type, description }) => ({
        name,
        type,
        ...(description ? { description } : {}),
      }))
    : storage
        .filter((item) => item.name.startsWith(storageSlotPrefix(name)))
        .map(({ name, type }) => ({ name, type }));

// A component's code: its procedures' digests. The registry keeps one package
// per name, and a package's commitment covers its name, so the same code
// verified under two names has two commitments: compare the digests instead.
// A component with no procedures falls back to its commitment.
const componentCode = ({
  commitment,
  procedureExports,
}: Pick<Script, "commitment" | "procedureExports">) =>
  procedureExports.length > 0
    ? procedureExports
        .map(({ digest }) => digest)
        .toSorted()
        .join(",")
    : commitment;

// What an account's Components tab lists: the workspace scripts the account
// names, then one registry copy per code that none of them already has. The
// registry answers by the account's code with every package anyone verified
// for it, so the same component can come under several names: the first
// verified stands for its code.
//
// After a recompile the workspace's script is a newer build than the account
// runs. With `replaceStale`, a copy of the running build under the script's
// own name replaces it: the tab shows the account's code. Without it (in a
// tutorial, whose steps describe the workspace's script and which never
// verifies) the script stays, and the copy is listed too. A copy that
// replaces nothing is labelled (`labelledIds`): it isn't the user's script.
export const listedAccountComponents = ({
  accountScripts,
  registryScripts,
  staleIds,
  replaceStale,
}: {
  accountScripts: Script[];
  registryScripts: Script[];
  staleIds: string[];
  replaceStale: boolean;
}) => {
  const workspaceCodes = new Set(accountScripts.map(componentCode));
  // Not `Object.groupBy`: the unit tests type-check against ES2023.
  const copies = new Map<string, Script[]>();
  for (const script of registryScripts.toSorted(
    (a, b) => a.createdAt - b.createdAt,
  )) {
    const code = componentCode(script);
    if (!workspaceCodes.has(code)) {
      copies.set(code, [...(copies.get(code) ?? []), script]);
    }
  }
  const replacedIds = new Set<string>();
  const listedCopies = [...copies.values()].flatMap((group) => {
    const replaced = replaceStale
      ? accountScripts.find(
          ({ id, name }) =>
            staleIds.includes(id) &&
            !replacedIds.has(id) &&
            group.some((copy) => copy.name === name),
        )
      : undefined;
    const script = replaced
      ? group.find(({ name }) => name === replaced.name)
      : group[0];
    if (!script) {
      return [];
    }
    if (replaced) {
      replacedIds.add(replaced.id);
    }
    return [{ script, labelled: !replaced }];
  });
  return {
    components: [
      ...accountScripts.filter(({ id }) => !replacedIds.has(id)),
      ...listedCopies.map(({ script }) => script),
    ],
    labelledIds: new Set(
      listedCopies
        .filter(({ labelled }) => labelled)
        .map(({ script }) => script.id),
    ),
  };
};
