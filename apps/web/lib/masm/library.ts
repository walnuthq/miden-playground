// Extracts the public API of the MASM libraries scripts import
// (`miden::core`, `miden::protocol`, `miden::standards`) from their sources,
// with their doc comments, for the editor's completions and hover docs. Run by
// `scripts/sync-masm-library.ts`, which writes `library.json`.
//
// The module tree follows `mod` declarations from each library's root module,
// so no directory listing is needed: a child `x` of `<dir>/mod.masm` or
// `<dir>.masm` is `<dir>/x.masm` or `<dir>/x/mod.masm`.
import { type MasmItem, type MasmModule, parseMasmModule } from "./module.ts";
import { MIDEN_VM_REPO } from "./vocabulary.ts";

export const MIDEN_PROTOCOL_REPO = "0xMiden/protocol";

export type MasmLibrary = {
  namespace: string;
  repository: string;
  // The package manifest next to the root: its `[lib]` gives the namespace
  // and the root's path. Its `version` is stale upstream: don't read it.
  manifest: string;
  root: string;
  // Only reachable through re-exports: parsed, never written.
  internal: boolean;
};

export const MASM_LIBRARIES: MasmLibrary[] = [
  {
    namespace: "miden::core",
    repository: MIDEN_VM_REPO,
    manifest: "crates/lib/core/asm/miden-project.toml",
    root: "crates/lib/core/asm/mod.masm",
    internal: false,
  },
  {
    namespace: "miden::protocol",
    repository: MIDEN_PROTOCOL_REPO,
    manifest: "crates/miden-protocol/asm/protocol/miden-project.toml",
    root: "crates/miden-protocol/asm/protocol/src/mod.masm",
    internal: false,
  },
  {
    namespace: "miden::standards",
    repository: MIDEN_PROTOCOL_REPO,
    manifest: "crates/miden-standards/asm/standards/miden-project.toml",
    root: "crates/miden-standards/asm/standards/mod.masm",
    internal: false,
  },
  {
    namespace: "miden::protocol_utils",
    repository: MIDEN_PROTOCOL_REPO,
    manifest: "crates/miden-protocol/asm/protocol_utils/miden-project.toml",
    root: "crates/miden-protocol/asm/protocol_utils/src/mod.masm",
    internal: true,
  },
];

export type LibraryItem = Omit<MasmItem, "public"> & {
  // The item's file, when it isn't its module's (a re-export). In the same
  // repository; `<owner>/<repo>:<path>` should a re-export ever cross
  // repositories.
  file?: string;
};

export type LibraryModule = {
  path: string;
  file: string;
  doc: string;
  items: LibraryItem[];
};

export type ExtractedLibrary = {
  modules: LibraryModule[];
  // What the extraction couldn't do: a missing file, an unparsed or
  // unresolved re-export, an unexpected manifest. `checkLibrary` fails on any.
  problems: string[];
};

// A file's text, or `undefined` when it doesn't exist.
export type ReadSource = (
  library: MasmLibrary,
  path: string,
) => Promise<string | undefined>;

type ParsedModule = {
  path: string;
  file: string;
  library: MasmLibrary;
  // Every `mod` on the way from the root is `pub`.
  public: boolean;
  parsed: MasmModule;
};

const directory = (file: string) => file.slice(0, file.lastIndexOf("/"));

// Where a module's children live.
const childDirectory = (file: string) =>
  file.endsWith("/mod.masm") ? directory(file) : file.replace(/\.masm$/, "");

// `[lib]`'s `namespace` and `path`.
export const parseManifest = (manifest: string) => {
  const section = manifest.match(
    /^\[lib\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m,
  )?.[1];
  const value = (key: string) =>
    section?.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, "m"))?.[1];
  return { namespace: value("namespace"), path: value("path") };
};

const parseModules = async (
  library: MasmLibrary,
  read: ReadSource,
  problems: string[],
) => {
  const modules: ParsedModule[] = [];
  const manifest = await read(library, library.manifest);
  if (manifest === undefined) {
    problems.push(`${library.repository}: ${library.manifest} not found`);
  } else {
    const { namespace, path } = parseManifest(manifest);
    if (namespace !== library.namespace) {
      problems.push(
        `${library.repository}: ${library.manifest} names the namespace ${namespace ?? "(none)"}, not ${library.namespace}`,
      );
    }
    if (`${directory(library.manifest)}/${path}` !== library.root) {
      problems.push(
        `${library.repository}: ${library.manifest} has its root at ${path ?? "(none)"}, not ${library.root}`,
      );
    }
  }
  const root = await read(library, library.root);
  if (root === undefined) {
    problems.push(`${library.repository}: ${library.root} not found`);
    return modules;
  }
  let level: ParsedModule[] = [
    {
      path: library.namespace,
      file: library.root,
      library,
      public: true,
      parsed: parseMasmModule(root),
    },
  ];
  while (level.length > 0) {
    modules.push(...level);
    level = await Promise.all(
      level.flatMap((parent) =>
        parent.parsed.modules.map(async (child) => {
          const base = `${childDirectory(parent.file)}/${child.name}`;
          let file = `${base}.masm`;
          let source = await read(library, file);
          if (source === undefined) {
            file = `${base}/mod.masm`;
            source = await read(library, file);
          }
          if (source === undefined) {
            problems.push(
              `${library.repository}: module ${parent.path}::${child.name} not found at ${base}.masm or ${base}/mod.masm`,
            );
          }
          return {
            path: `${parent.path}::${child.name}`,
            file,
            library,
            public: parent.public && child.public,
            parsed: parseMasmModule(source ?? ""),
          };
        }),
      ),
    );
  }
  return modules;
};

type Resolved = { item: MasmItem; module: ParsedModule };

const libraryItem = (
  { kind, name, signature, attributes, doc, line }: MasmItem,
  file?: string,
): LibraryItem => ({
  kind,
  name,
  signature,
  attributes,
  doc,
  ...(file ? { file } : {}),
  line,
});

export const extractLibrary = async (
  read: ReadSource,
  libraries: MasmLibrary[] = MASM_LIBRARIES,
): Promise<ExtractedLibrary> => {
  const problems: string[] = [];
  const parsed = (
    await Promise.all(
      libraries.map((library) => parseModules(library, read, problems)),
    )
  ).flat();
  const byPath = new Map(parsed.map((module) => [module.path, module]));

  // What `name` is in the module at `path`: one of its public items, or what
  // one of its re-exports names, through chains.
  const resolve = (
    path: string,
    name: string,
    seen: string[] = [],
  ): Resolved | undefined => {
    const key = `${path}::${name}`;
    const module = byPath.get(path);
    if (!module || seen.includes(key)) {
      return undefined;
    }
    const item = module.parsed.items.find(
      (candidate) => candidate.public && candidate.name === name,
    );
    if (item) {
      return { item, module };
    }
    const reexport = module.parsed.reexports.find(
      ({ alias }) => alias === name,
    );
    return reexport
      ? resolve(reexportPath(path, reexport.from), reexport.name, [
          ...seen,
          key,
        ])
      : undefined;
  };

  for (const module of parsed) {
    for (const { text, line } of module.parsed.unparsed) {
      problems.push(
        `${module.library.repository}: ${module.file}:${line}: unparsed \`use\`: ${text}`,
      );
    }
  }

  const modules = parsed
    .filter((module) => module.public && !module.library.internal)
    .map((module): LibraryModule => {
      const entries: { line: number; item: LibraryItem }[] = [
        ...module.parsed.items
          .filter((item) => item.public)
          .map((item) => ({ line: item.line, item: libraryItem(item) })),
        ...module.parsed.reexports.flatMap(({ name, alias, from, line }) => {
          const resolved = resolve(reexportPath(module.path, from), name);
          if (!resolved) {
            problems.push(
              `${module.library.repository}: ${module.file}:${line}: \`pub use\` of ${name} from ${from} doesn't resolve`,
            );
            return [];
          }
          const file =
            resolved.module.library.repository !== module.library.repository
              ? `${resolved.module.library.repository}:${resolved.module.file}`
              : resolved.module.file !== module.file
                ? resolved.module.file
                : undefined;
          return [
            {
              line,
              item: libraryItem({ ...resolved.item, name: alias }, file),
            },
          ];
        }),
      ];
      return {
        path: module.path,
        file: module.file,
        doc: module.parsed.doc,
        items: entries.sort((a, b) => a.line - b.line).map(({ item }) => item),
      };
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  return { modules, problems };
};

// A re-export's module path: absolute, or `self::<child>` of the module.
const reexportPath = (path: string, from: string) =>
  from === "self"
    ? path
    : from.startsWith("self::")
      ? `${path}${from.slice("self".length)}`
      : from;

// The items `checkLibrary` requires, with their doc: one per library, and a
// re-export.
export const REQUIRED_ITEMS = [
  "miden::protocol::active_account::get_id",
  "miden::protocol::native_account::set_map_item",
  "miden::protocol::account_id::eq",
  "miden::core::sys::truncate_stack",
  "miden::standards::wallets::basic::receive_asset",
];

// Fails on an upstream change the extraction no longer follows, rather than
// shipping a library with holes.
export const checkLibrary = (
  { modules, problems }: ExtractedLibrary,
  libraries: MasmLibrary[] = MASM_LIBRARIES,
  required: string[] = REQUIRED_ITEMS,
) => {
  const procedures = (namespace: string) =>
    modules
      .filter(
        ({ path }) => path === namespace || path.startsWith(`${namespace}::`),
      )
      .flatMap(({ items }) => items.filter(({ kind }) => kind === "proc"))
      .length;
  const byPath = new Map(modules.map((module) => [module.path, module]));
  const failures = [
    ...problems,
    ...libraries
      .filter(({ internal }) => !internal)
      .map(({ namespace }) => [namespace, procedures(namespace)] as const)
      .filter(([, count]) => count < 100)
      .map(
        ([namespace, count]) =>
          `${namespace} has ${count} procedures, fewer than 100`,
      ),
    ...required
      .filter((path) => {
        const separator = path.lastIndexOf("::");
        const item = byPath
          .get(path.slice(0, separator))
          ?.items.find(({ name }) => name === path.slice(separator + 2));
        return !item?.doc;
      })
      .map((path) => `${path} is missing, or has no doc comment`),
  ];
  if (failures.length > 0) {
    throw new Error(
      `The MASM libraries look incomplete: did their sources change shape?\n- ${failures.join("\n- ")}`,
    );
  }
};

// Counts per library, for the sync's summary.
export const libraryCounts = (modules: LibraryModule[]) =>
  Object.fromEntries(
    MASM_LIBRARIES.filter(({ internal }) => !internal).map(({ namespace }) => {
      const items = modules
        .filter(
          ({ path }) => path === namespace || path.startsWith(`${namespace}::`),
        )
        .flatMap(({ items }) => items);
      const of = (...kinds: string[]) =>
        items.filter(({ kind }) => kinds.includes(kind)).length;
      return [
        namespace,
        {
          procedures: of("proc"),
          constants: of("const"),
          types: of("type", "enum"),
        },
      ];
    }),
  );
