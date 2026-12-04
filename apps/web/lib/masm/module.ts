// Parses one MASM source into its declarations, their doc comments and its
// imports: the libraries at sync time (`library.ts`), and later the open file
// and the script's dependencies in the editor. Pure: no Monaco, no SDK.
//
// Line-based, like the tokenizer (`language.ts`): MASM declarations start a
// line. Doc comments are the `#!` lines directly above an item (above its
// attributes); a first `#!` block followed by a blank line documents the
// module. Plain `#` comments aren't documentation.

export type MasmItemKind = "proc" | "const" | "type" | "enum";

export type MasmItem = {
  kind: MasmItemKind;
  name: string;
  public: boolean;
  // proc: `(slot_id: StorageSlotId, key: StorageMapKey) -> word`, on one line.
  // const, type, enum: the text after the name (`= word`, `= struct { … }`).
  signature: string;
  // `@account_procedure`, `@locals(4)`: without trailing comments.
  attributes: string[];
  // The `#!` lines, prefix and one space stripped.
  doc: string;
  // 1-based, of the declaration.
  line: number;
};

export type MasmImport =
  | { kind: "module"; path: string; alias: string; line: number }
  | { kind: "item"; path: string; name: string; alias: string; line: number };

export type MasmModule = {
  doc: string;
  items: MasmItem[];
  // `pub mod x` / `mod x`
  modules: { name: string; public: boolean }[];
  // `pub use {a, B as C} from path`
  reexports: { name: string; alias: string; from: string; line: number }[];
  // `use path`, `use path as alias`, `use {a, B as C} from path`
  imports: MasmImport[];
  // `use` and `pub use` statements in a shape the parser doesn't know.
  unparsed: { text: string; line: number }[];
};

const DECLARATION =
  /^(pub\s+)?(proc|const|type|enum|mod)\s+("[^"]+"|[A-Za-z_$][\w$]*)(.*)$/;

// `# comment` at the end of a line, outside a string.
const withoutComment = (text: string) => {
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      quoted = !quoted;
    } else if (char === "#" && !quoted) {
      return text.slice(0, index).trimEnd();
    }
  }
  return text.trimEnd();
};

const count = (text: string, char: string) => text.split(char).length - 1;

// A path as written: an absolute one starts with `::`.
const normalizePath = (path: string) => path.trim().replace(/^::/, "");

const lastSegment = (path: string) => path.split("::").at(-1) ?? path;

// `a, B as C` → [{ name: "a", alias: "a" }, { name: "B", alias: "C" }]
const parseNames = (list: string) =>
  list
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const match = entry.match(
        /^("[^"]+"|[\w$]+)(?:\s+as\s+("[^"]+"|[\w$]+))?$/,
      );
      return match
        ? { name: match[1] as string, alias: match[2] ?? (match[1] as string) }
        : undefined;
    });

const PATH = String.raw`(?:::)?[\w$]+(?:::[\w$]+)*`;
const NAMED_USE = new RegExp(String.raw`^\{([^}]*)\}\s+from\s+(${PATH})$`);
const MODULE_USE = new RegExp(
  String.raw`^(${PATH})(?:\s+as\s+([A-Za-z_$][\w$]*))?$`,
);

// A `use` or `pub use` statement, without its keywords, on one line.
const parseUse = (
  statement: string,
  exported: boolean,
  line: number,
  module: MasmModule,
) => {
  const named = statement.match(NAMED_USE);
  if (named) {
    const names = parseNames(named[1] as string);
    const path = normalizePath(named[2] as string);
    if (names.length === 0 || names.some((name) => name === undefined)) {
      return false;
    }
    for (const entry of names) {
      const { name, alias } = entry as { name: string; alias: string };
      if (exported) {
        module.reexports.push({ name, alias, from: path, line });
      } else {
        module.imports.push({ kind: "item", path, name, alias, line });
      }
    }
    return true;
  }
  const whole = statement.match(MODULE_USE);
  if (whole && !exported) {
    const path = normalizePath(whole[1] as string);
    module.imports.push({
      kind: "module",
      path,
      alias: whole[2] ?? lastSegment(path),
      line,
    });
    return true;
  }
  return false;
};

// Whether a declaration's text still needs the next line.
const isOpen = (kind: string, text: string) => {
  if (kind === "proc") {
    // The parameters' `(` isn't closed, or the `->` has no result yet.
    return count(text, "(") > count(text, ")") || /->\s*$/.test(text);
  }
  if (kind === "type" || kind === "enum" || kind === "const") {
    return (
      count(text, "{") > count(text, "}") ||
      count(text, "(") > count(text, ")") ||
      count(text, "[") > count(text, "]") ||
      /=\s*$/.test(text)
    );
  }
  return false;
};

export const parseMasmModule = (source: string): MasmModule => {
  const lines = source.split(/\r?\n/);
  const module: MasmModule = {
    doc: "",
    items: [],
    modules: [],
    reexports: [],
    imports: [],
    unparsed: [],
  };
  let doc: string[] = [];
  let attributes: string[] = [];
  // Until the first statement, a doc block followed by a blank line is the
  // module's.
  let atTop = true;

  const clear = () => {
    doc = [];
    attributes = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index] as string;
    const line = raw.trim();
    const lineNumber = index + 1;

    if (line.startsWith("#!")) {
      doc.push(line.slice(2).replace(/^ /, "").trimEnd());
      continue;
    }
    if (line === "") {
      if (atTop && doc.length > 0 && !module.doc) {
        module.doc = doc.join("\n").trim();
        atTop = false;
      }
      clear();
      continue;
    }
    if (line.startsWith("#")) {
      continue;
    }
    if (line.startsWith("@")) {
      attributes.push(withoutComment(line));
      continue;
    }

    atTop = false;

    // `use` and `pub use`: until the `from <path>` when they open a `{`.
    const use = line.match(/^(pub\s+)?use\s+(.*)$/);
    if (use) {
      let statement = withoutComment(use[2] as string);
      let end = index;
      while (
        statement.startsWith("{") &&
        !/\}\s*from\s+\S+$/.test(statement) &&
        end + 1 < lines.length
      ) {
        end += 1;
        const next = withoutComment((lines[end] as string).trim());
        if (next) {
          statement = `${statement} ${next}`;
        }
      }
      statement = statement
        .replace(/\{\s+/, "{")
        .replace(/\s+\}/, "}")
        .replace(/\s+/g, " ");
      if (!parseUse(statement, Boolean(use[1]), lineNumber, module)) {
        module.unparsed.push({ text: statement, line: lineNumber });
      }
      index = end;
      clear();
      continue;
    }

    const declaration = line.match(DECLARATION);
    if (declaration) {
      const exported = Boolean(declaration[1]);
      const kind = declaration[2] as MasmItemKind | "mod";
      const name = declaration[3] as string;
      if (kind === "mod") {
        module.modules.push({ name, public: exported });
        clear();
        continue;
      }
      let rest = withoutComment(declaration[4] as string);
      let end = index;
      while (
        (isOpen(kind, rest) ||
          (kind === "proc" &&
            (lines[end + 1] ?? "").trim().startsWith("->"))) &&
        end + 1 < lines.length
      ) {
        end += 1;
        const next = withoutComment((lines[end] as string).trim());
        if (next) {
          rest = `${rest} ${next}`;
        }
      }
      // A proc signature ends at its result: the body follows.
      const signature = rest
        .replace(/\(\s+/g, "(")
        .replace(/\s+\)/g, ")")
        .replace(/,\s*\)/g, ")")
        .replace(/,\s*\}/g, " }")
        .replace(/\s+/g, " ")
        .trim();
      module.items.push({
        kind,
        name,
        public: exported,
        signature,
        attributes,
        doc: doc.join("\n").trim(),
        line: lineNumber,
      });
      index = end;
      clear();
      continue;
    }

    clear();
  }
  return module;
};
