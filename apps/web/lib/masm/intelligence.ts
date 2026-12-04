// The MASM editor's completions and hover docs: the libraries' procedures,
// constants, types and modules (`library.json`, `pnpm masm:sync`), the open
// file's own, and the script's dependencies' (from their sources). Registered
// once per Monaco instance by `registerMasm` (`language.ts`): standalone Monaco
// shares providers across the page's editors, so registering per editor would
// show every suggestion twice.
//
// `library.json` is about 675 KB: this module is its only importer, through a
// dynamic import, so it gets its own chunk, loaded on the first MASM editor's
// mount. The providers wait for it rather than answer empty.
import type { Monaco } from "@monaco-editor/react";
import vocabulary from "@/lib/masm/vocabulary.json";
import { importInsertion } from "./auto-import.ts";
import {
  completionContext,
  type PathAtCursor,
  pathAt,
  tokenAt,
} from "./context.ts";
import {
  type DocumentedItem,
  type InstructionDocumentation,
  instructionMarkdown,
  itemMarkdown,
  MASM_ATTRIBUTES,
  moduleMarkdown,
  signatureTypes,
} from "./docs.ts";
import type { LibraryItem, LibraryModule } from "./library.ts";
import { type MasmModule, parseMasmModule } from "./module.ts";
import { expandSnippet, MASM_SNIPPETS, type MasmSnippet } from "./snippets.ts";
import { instructionOf } from "./vocabulary.ts";

// `Monaco` is `any` here (monaco-editor isn't resolvable from the app): the
// shapes this module uses.
type Model = {
  getVersionId: () => number;
  getValue: () => string;
  getLineContent: (lineNumber: number) => string;
};
type Position = { lineNumber: number; column: number };
type Range = {
  startLineNumber: number;
  endLineNumber: number;
  startColumn: number;
  endColumn: number;
};
type CompletionItem = {
  label: string;
  kind: number;
  detail?: string;
  documentation?: { value: string };
  insertText: string;
  // 4: insert as a snippet (`${1:1}` placeholders).
  insertTextRules?: number;
  filterText?: string;
  range: Range;
  // An auto-import's `use` line.
  additionalTextEdits?: { range: Range; text: string }[];
  command?: { id: string; title: string };
};

const instructionDocs = vocabulary.instructionDocs as Record<
  string,
  InstructionDocumentation
>;

// The block forms offered with the instructions.
const BLOCK_KEYWORDS = [
  "if.true",
  "if.false",
  "else",
  "while.true",
  "repeat",
  "end",
];

// The hover of the instruction under the cursor, if the reference has it.
const instructionHover = (line: string, column: number) => {
  const token = tokenAt(line, column);
  const name = token && instructionOf(token.text, vocabulary.instructions);
  const doc = name ? instructionDocs[name] : undefined;
  return token && doc
    ? {
        startColumn: token.startColumn,
        endColumn: token.endColumn,
        markdown: instructionMarkdown(doc),
      }
    : undefined;
};

type Library = { sources: Record<string, string>; modules: LibraryModule[] };

type LibraryIndex = {
  sources: Record<string, string>;
  modules: Map<string, LibraryModule>;
  // Child segments by parent path, `""` for the namespaces' first segment.
  children: Map<string, string[]>;
  // Types and enums by name, to append their definitions to a hover.
  types: Map<string, LibraryItem[]>;
};

const buildIndex = ({ sources, modules }: Library): LibraryIndex => {
  const children = new Map<string, string[]>();
  for (const { path } of modules) {
    const segments = path.split("::");
    segments.forEach((segment, index) => {
      const parent = segments.slice(0, index).join("::");
      const list = children.get(parent) ?? [];
      if (!list.includes(segment)) {
        list.push(segment);
        children.set(parent, list);
      }
    });
  }
  const types = new Map<string, LibraryItem[]>();
  for (const { items } of modules) {
    for (const item of items) {
      if (item.kind === "type" || item.kind === "enum") {
        types.set(item.name, [...(types.get(item.name) ?? []), item]);
      }
    }
  }
  return {
    sources,
    modules: new Map(modules.map((module) => [module.path, module])),
    children,
    types,
  };
};

let library: Promise<LibraryIndex> | undefined;

// Starts loading `library.json` (once).
export const loadMasmLibrary = () => {
  library ??= import("@/lib/masm/library.json").then(({ default: json }) =>
    buildIndex(json as unknown as Library),
  );
  return library;
};

// The script's dependencies with a source, by model: the source editor's
// model gets a getter reading the app state when it mounts (`Editor`), so a
// dependency added later is picked up without a remount. Keyed by model,
// never "the current editor": the hidden source editor stays mounted.
export type MasmDependency = { namespace: string; source: string };
const modelDependencies = new WeakMap<Model, () => MasmDependency[]>();

export const setModelDependencies = (
  model: Model,
  dependencies: () => MasmDependency[],
) => {
  modelDependencies.set(model, dependencies);
};

// The open file's parse, per model and version.
const parsedModels = new WeakMap<
  Model,
  { version: number; module: MasmModule }
>();
const parseModel = (model: Model) => {
  const version = model.getVersionId();
  const cached = parsedModels.get(model);
  if (cached?.version === version) {
    return cached.module;
  }
  const module = parseMasmModule(model.getValue());
  parsedModels.set(model, { version, module });
  return module;
};

// Dependencies' parses, by source: a few scripts at most.
const parsedSources = new Map<string, MasmModule>();
const parseSource = (source: string) => {
  let module = parsedSources.get(source);
  if (!module) {
    if (parsedSources.size > 50) {
      parsedSources.clear();
    }
    module = parseMasmModule(source);
    parsedSources.set(source, module);
  }
  return module;
};

type FileContext = {
  file: MasmModule;
  dependencies: Map<string, MasmModule>;
  index: LibraryIndex;
};

const fileContext = (model: Model, index: LibraryIndex): FileContext => ({
  file: parseModel(model),
  dependencies: new Map(
    (modelDependencies.get(model)?.() ?? []).map(({ namespace, source }) => [
      namespace,
      parseSource(source),
    ]),
  ),
  index,
});

// A module by path: one of the libraries', or a dependency (its namespace).
type Scope =
  | { kind: "library"; path: string; module: LibraryModule }
  | { kind: "dependency"; path: string; module: MasmModule };

const scopeOf = (
  path: string,
  { index, dependencies }: FileContext,
): Scope | undefined => {
  const library = index.modules.get(path);
  if (library) {
    return { kind: "library", path, module: library };
  }
  const dependency = dependencies.get(path);
  return dependency
    ? { kind: "dependency", path, module: dependency }
    : undefined;
};

// What callers can name in a scope: a library module's items are public, a
// dependency's public ones only.
const scopeItems = (scope: Scope): DocumentedItem[] =>
  scope.kind === "library"
    ? scope.module.items
    : scope.module.items.filter((item) => item.public);

const aliasPath = (alias: string, { file }: FileContext) =>
  file.imports.find((entry) => entry.kind === "module" && entry.alias === alias)
    ?.path;

// An item's file and line on GitHub, at the pinned tag.
const sourceUrl = (
  index: LibraryIndex,
  modulePath: string,
  file: string,
  line: number,
) => {
  const namespace = Object.keys(index.sources)
    .filter((key) => modulePath === key || modulePath.startsWith(`${key}::`))
    .sort((a, b) => b.length - a.length)[0];
  // `<owner>/<repo>:<path>`: a re-export from another repository.
  const [repository, path] = file.includes(":")
    ? (file.split(":") as [string, string])
    : [undefined, file];
  const tree = repository
    ? Object.values(index.sources).find((url) =>
        url.startsWith(`https://github.com/${repository}/tree/`),
      )
    : namespace && index.sources[namespace];
  return tree
    ? `${tree.replace("/tree/", "/blob/")}/${path}#L${line}`
    : undefined;
};

// The definitions of the types a signature names, when their names are unique
// among the libraries'.
const typesOf = (item: DocumentedItem, index: LibraryIndex) =>
  signatureTypes(item.signature).flatMap((name) => {
    const types = index.types.get(name) ?? [];
    return types.length === 1 ? types : [];
  });

const scopeItemMarkdown = (
  item: DocumentedItem,
  scope: Scope,
  index: LibraryIndex,
) =>
  itemMarkdown({
    item,
    location: scope.path,
    source:
      scope.kind === "library"
        ? sourceUrl(
            index,
            scope.path,
            (item as LibraryItem).file ?? scope.module.file,
            (item as LibraryItem).line,
          )
        : undefined,
    types: typesOf(item, index),
  });

const scopeMarkdown = (scope: Scope, index: LibraryIndex) =>
  moduleMarkdown({
    path: scope.path,
    doc: scope.module.doc,
    procedures: scopeItems(scope).filter(({ kind }) => kind === "proc").length,
    source:
      scope.kind === "library"
        ? sourceUrl(index, scope.path, scope.module.file, 1)
        : undefined,
  });

// A path segment that isn't a module (`miden`, `miden::core` has a file).
const segmentMarkdown = (path: string) => `\`${path}\``;

// An item the file imports by name (`use {MAX as LIMIT} from …`), by alias.
const importedItem = (alias: string, context: FileContext) => {
  for (const entry of context.file.imports) {
    if (entry.kind === "item" && entry.alias === alias) {
      const scope = scopeOf(entry.path, context);
      const item =
        scope && scopeItems(scope).find(({ name }) => name === entry.name);
      if (scope && item) {
        return { scope, item: { ...item, name: alias } };
      }
    }
  }
  return undefined;
};

const ownItemMarkdown = (name: string, context: FileContext) => {
  const item = context.file.items.find((item) => item.name === name);
  return item
    ? itemMarkdown({
        item,
        exported: item.public,
        types: typesOf(item, context.index),
      })
    : undefined;
};

const moduleOrSegmentMarkdown = (path: string, context: FileContext) => {
  const scope = scopeOf(path, context);
  if (scope) {
    return scopeMarkdown(scope, context.index);
  }
  return context.index.children.has(path) ? segmentMarkdown(path) : undefined;
};

// The hover's Markdown for the path under the cursor, `undefined` for what it
// doesn't know (the compile reports those).
export const hoverMarkdown = (
  at: PathAtCursor,
  context: FileContext,
): string | undefined => {
  const { segments, index } = at;
  const name = segments[index] as string;

  if (at.context === "use") {
    return moduleOrSegmentMarkdown(
      segments.slice(0, index + 1).join("::"),
      context,
    );
  }
  if (at.context === "useItem") {
    const scope = at.from ? scopeOf(at.from, context) : undefined;
    const item = scope && scopeItems(scope).find((item) => item.name === name);
    return scope && item
      ? scopeItemMarkdown(item, scope, context.index)
      : undefined;
  }

  // The module path the segments before the last name.
  let modulePath: string[] | undefined;
  if (at.absolute) {
    modulePath = segments.slice(0, -1);
  } else if (segments.length > 1) {
    const path = aliasPath(segments[0] as string, context);
    modulePath = path
      ? [path, ...segments.slice(1, -1)]
      : // A dependency's namespace, used directly.
        segments.slice(0, -1);
  }

  if (modulePath === undefined) {
    // A bare name: an item imported by name, the file's own, a module alias.
    const imported = importedItem(name, context);
    if (imported) {
      return scopeItemMarkdown(imported.item, imported.scope, context.index);
    }
    const own = ownItemMarkdown(name, context);
    if (own) {
      return own;
    }
    const path = aliasPath(name, context);
    return path ? moduleOrSegmentMarkdown(path, context) : undefined;
  }

  if (index < segments.length - 1) {
    // A segment of the module path.
    const prefix = at.absolute
      ? segments.slice(0, index + 1)
      : [
          ...(modulePath.slice(0, 1) as string[]),
          ...segments.slice(1, index + 1),
        ];
    return moduleOrSegmentMarkdown(prefix.join("::"), context);
  }
  const scope = scopeOf(modulePath.join("::"), context);
  const item = scope && scopeItems(scope).find((item) => item.name === name);
  if (scope && item) {
    return scopeItemMarkdown(item, scope, context.index);
  }
  // `use ::miden::core::word`-like absolute module paths.
  return at.absolute
    ? moduleOrSegmentMarkdown(segments.join("::"), context)
    : undefined;
};

const ATTRIBUTE_LABELS: Record<string, string> = {
  "@account_procedure": "account procedure",
  "@note_script": "note script",
  "@transaction_script": "transaction script",
  "@auth_script": "auth script",
};

const detailOf = ({ kind, signature, attributes }: DocumentedItem) =>
  [
    kind === "proc" ? signature || "()" : `${kind} ${signature}`.trim(),
    ...attributes.flatMap((attribute) => ATTRIBUTE_LABELS[attribute] ?? []),
  ].join(" · ");

export const registerMasmIntelligence = (
  monaco: Monaco,
  languageId: string,
) => {
  const { CompletionItemKind } = monaco.languages;
  const kindOf = (kind: DocumentedItem["kind"]): number =>
    kind === "proc"
      ? CompletionItemKind.Function
      : kind === "const"
        ? CompletionItemKind.Constant
        : CompletionItemKind.Struct;

  const itemSuggestion = (
    item: DocumentedItem,
    documentation: string,
    range: Range,
  ): CompletionItem => ({
    label: item.name,
    kind: kindOf(item.kind),
    detail: detailOf(item),
    documentation: { value: documentation },
    insertText: item.name,
    range,
  });

  const moduleSuggestion = (
    label: string,
    documentation: string | undefined,
    range: Range,
    // `alias::`, then the widget again for its procedures.
    member = false,
  ): CompletionItem => ({
    label,
    kind: CompletionItemKind.Module,
    documentation: documentation ? { value: documentation } : undefined,
    insertText: member ? `${label}::` : label,
    range,
    ...(member
      ? { command: { id: "editor.action.triggerSuggest", title: "Suggest" } }
      : {}),
  });

  const scopeSuggestions = (
    scope: Scope,
    context: FileContext,
    range: Range,
    filter: (item: DocumentedItem) => boolean = () => true,
  ) =>
    scopeItems(scope)
      .filter(filter)
      .map((item) =>
        itemSuggestion(
          item,
          scopeItemMarkdown(item, scope, context.index),
          range,
        ),
      );

  // The child modules of a path: of the libraries, and the dependencies'
  // namespaces at the top.
  const childSuggestions = (
    parent: string[],
    context: FileContext,
    range: Range,
  ) => {
    const path = parent.join("::");
    const children = (context.index.children.get(path) ?? []).map((child) => {
      const childPath = path ? `${path}::${child}` : child;
      return moduleSuggestion(
        child,
        moduleOrSegmentMarkdown(childPath, context),
        range,
      );
    });
    const dependencies =
      parent.length === 0
        ? [...context.dependencies.keys()].map((namespace) =>
            moduleSuggestion(
              namespace,
              moduleOrSegmentMarkdown(namespace, context),
              range,
            ),
          )
        : [];
    return [...children, ...dependencies];
  };

  const snippetSuggestions = (
    position: MasmSnippet["position"],
    range: Range,
  ): CompletionItem[] =>
    MASM_SNIPPETS.filter((snippet) => snippet.position === position).map(
      ({ label, filterText, description, body }) => ({
        label,
        kind: CompletionItemKind.Snippet,
        detail: "snippet",
        documentation: {
          value: `${description}\n\n\`\`\`masm\n${expandSnippet(body)}\n\`\`\``,
        },
        insertText: body,
        insertTextRules:
          monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        filterText,
        range,
      }),
    );

  monaco.languages.registerCompletionItemProvider(languageId, {
    triggerCharacters: [".", ":", "@"],
    provideCompletionItems: async (
      model: Model,
      position: Position,
    ): Promise<{ suggestions: CompletionItem[] }> => {
      const line = model.getLineContent(position.lineNumber);
      const cursor = completionContext(
        line.slice(0, position.column - 1),
        line.slice(position.column - 1),
      );
      if (cursor.kind === "none") {
        return { suggestions: [] };
      }
      const partialRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: position.column - cursor.partial.length,
        endColumn: position.column,
      };
      if (cursor.kind === "attribute") {
        return {
          suggestions: MASM_ATTRIBUTES.map(({ name, snippet, doc }) => ({
            label: name,
            kind: CompletionItemKind.Property,
            documentation: { value: doc },
            insertText: snippet,
            insertTextRules:
              monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range: partialRange,
          })),
        };
      }
      if (cursor.kind === "instruction") {
        return {
          suggestions: [
            ...vocabulary.instructions.map((name) => {
              const doc = instructionDocs[name];
              return {
                label: name,
                kind: CompletionItemKind.Operator,
                detail: doc ? `${doc.input} → ${doc.output}` : undefined,
                documentation: doc
                  ? { value: instructionMarkdown(doc) }
                  : undefined,
                insertText: name,
                range: partialRange,
              };
            }),
            ...BLOCK_KEYWORDS.map((keyword) => ({
              label: keyword,
              kind: CompletionItemKind.Keyword,
              insertText: keyword,
              range: partialRange,
            })),
            ...snippetSuggestions("block", partialRange),
          ],
        };
      }
      if (cursor.kind === "declaration") {
        return { suggestions: snippetSuggestions("declaration", partialRange) };
      }
      const index = await loadMasmLibrary();
      const context = fileContext(model, index);
      // The partial name only: `exec.` and `alias::` stay.
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: position.column - cursor.partial.length,
        endColumn: position.column,
      };
      const own = (kind: DocumentedItem["kind"]) =>
        context.file.items
          .filter((item) => item.kind === kind)
          .map((item) =>
            itemSuggestion(
              item,
              itemMarkdown({
                item,
                exported: item.public,
                types: typesOf(item, index),
              }),
              range,
            ),
          );
      const imported = (kind: DocumentedItem["kind"]) =>
        context.file.imports.flatMap((entry) => {
          if (entry.kind !== "item") {
            return [];
          }
          const found = importedItem(entry.alias, context);
          return found?.item.kind === kind
            ? [
                itemSuggestion(
                  found.item,
                  scopeItemMarkdown(found.item, found.scope, index),
                  range,
                ),
              ]
            : [];
        });

      switch (cursor.kind) {
        case "modulePath":
          return {
            suggestions: childSuggestions(cursor.parent, context, range),
          };
        case "useItems": {
          const scope = scopeOf(cursor.path, context);
          return {
            suggestions: scope ? scopeSuggestions(scope, context, range) : [],
          };
        }
        case "invocation":
          return {
            suggestions: [
              ...context.file.imports.flatMap((entry) =>
                entry.kind === "module"
                  ? [
                      moduleSuggestion(
                        entry.alias,
                        moduleOrSegmentMarkdown(entry.path, context),
                        range,
                        true,
                      ),
                    ]
                  : [],
              ),
              ...imported("proc"),
              ...own("proc"),
            ],
          };
        case "member": {
          const path = aliasPath(cursor.alias, context);
          const scope = path ? scopeOf(path, context) : undefined;
          if (scope) {
            return {
              suggestions: scopeSuggestions(
                scope,
                context,
                range,
                ({ kind }) => kind === "proc",
              ),
            };
          }
          if (path) {
            return { suggestions: [] };
          }
          // Not imported: the procedures of every module of that name (a
          // library's, a dependency's), each adding its `use`.
          const candidates = [
            ...[...index.modules.keys()].filter(
              (modulePath) => modulePath.split("::").at(-1) === cursor.alias,
            ),
            ...(context.dependencies.has(cursor.alias) ? [cursor.alias] : []),
          ].flatMap((modulePath) => {
            const candidate = scopeOf(modulePath, context);
            return candidate ? [candidate] : [];
          });
          return {
            suggestions: candidates.flatMap((candidate) => {
              const insertion = importInsertion(
                model.getValue(),
                candidate.path,
              );
              return scopeSuggestions(
                candidate,
                context,
                range,
                ({ kind }) => kind === "proc",
              ).map((suggestion) => ({
                ...suggestion,
                // Names the module, for two of the same name
                // (`miden::protocol::note`, `miden::standards::note`).
                detail: `use ${candidate.path} · ${suggestion.detail ?? ""}`,
                additionalTextEdits: [
                  {
                    range: {
                      startLineNumber: insertion.lineNumber,
                      endLineNumber: insertion.lineNumber,
                      startColumn: insertion.column,
                      endColumn: insertion.column,
                    },
                    text: insertion.text,
                  },
                ],
              }));
            }),
          };
        }
        case "absolute": {
          const scope = scopeOf(cursor.parent.join("::"), context);
          return {
            suggestions: [
              ...childSuggestions(cursor.parent, context, range).map(
                (suggestion) => ({
                  ...suggestion,
                  insertText: `${suggestion.label}::`,
                  command: {
                    id: "editor.action.triggerSuggest",
                    title: "Suggest",
                  },
                }),
              ),
              ...(scope
                ? scopeSuggestions(
                    scope,
                    context,
                    range,
                    ({ kind }) => kind === "proc",
                  )
                : []),
            ],
          };
        }
        case "constant":
          return { suggestions: [...imported("const"), ...own("const")] };
      }
    },
  });

  monaco.languages.registerHoverProvider(languageId, {
    provideHover: async (model: Model, position: Position) => {
      const line = model.getLineContent(position.lineNumber);
      const at = pathAt(line, position.column);
      const markdown =
        at && hoverMarkdown(at, fileContext(model, await loadMasmLibrary()));
      // A library or file item first, then an instruction (`push`, `dup.3`).
      const hover =
        at && markdown
          ? { startColumn: at.startColumn, endColumn: at.endColumn, markdown }
          : instructionHover(line, position.column);
      return hover
        ? {
            range: {
              startLineNumber: position.lineNumber,
              endLineNumber: position.lineNumber,
              startColumn: hover.startColumn,
              endColumn: hover.endColumn,
            },
            contents: [{ value: hover.markdown }],
          }
        : null;
    },
  });
};
