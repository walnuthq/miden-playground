// What is being typed at the cursor of a MASM line, for completions, and the
// path under the cursor, for hovers (`intelligence.ts`). Pure: no Monaco.

export type CompletionContext =
  // `use ` or `… from ` and a partial module path: the children of `parent`
  // (no parent: the namespaces).
  | { kind: "modulePath"; parent: string[]; partial: string }
  // `use {` with a `from <path>` later on the line: the module's items.
  | { kind: "useItems"; path: string; partial: string }
  // `exec.`, `call.`, `procref.` and a name without `::`: module aliases,
  // procedures imported by name, the file's own.
  | { kind: "invocation"; partial: string }
  // `exec.alias::` and a partial name: the module's procedures.
  | { kind: "member"; alias: string; partial: string }
  // `exec.::` and a partial absolute path: child modules, then the last
  // module's procedures.
  | { kind: "absolute"; parent: string[]; partial: string }
  // `push.` and an uppercase partial name: constants.
  | { kind: "constant"; partial: string }
  // `@` at a line's start: attributes. The partial includes the `@`.
  | { kind: "attribute"; partial: string }
  // A partial lowercase word where an instruction goes (an indented line, at
  // its start or after other instructions): instructions and block keywords.
  | { kind: "instruction"; partial: string }
  // A partial lowercase word alone at an unindented line's start, where a
  // declaration goes: the declaration snippets.
  | { kind: "declaration"; partial: string }
  | { kind: "none" };

const NAME = String.raw`(?:[\w$]+|"[^"]*")`;
const PARTIAL = String.raw`[\w$]*`;

// The text outside comments and strings matters: `undefined` when the cursor
// sits in a comment or a string.
const codeBefore = (before: string) => {
  let quoted = false;
  for (const char of before) {
    if (char === '"') {
      quoted = !quoted;
    } else if (char === "#" && !quoted) {
      return undefined;
    }
  }
  return quoted ? undefined : before;
};

// Where a line's comment starts (its length when it has none).
const commentStart = (line: string) => {
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      quoted = !quoted;
    } else if (char === "#" && !quoted) {
      return index;
    }
  }
  return line.length;
};

const segments = (path: string) => (path === "" ? [] : path.split("::"));

export const completionContext = (
  before: string,
  after = "",
): CompletionContext => {
  const code = codeBefore(before);
  if (code === undefined) {
    return { kind: "none" };
  }

  // `use {a, b` … `} from path`: the names come before the path.
  const useItems = code.match(
    new RegExp(String.raw`^\s*(?:pub\s+)?use\s*\{[^}]*?(${PARTIAL})$`),
  );
  if (useItems) {
    const from = after.match(/\}\s*from\s+(?:::)?([\w$]+(?:::[\w$]+)*)/);
    return from
      ? {
          kind: "useItems",
          path: from[1] as string,
          partial: useItems[1] ?? "",
        }
      : { kind: "none" };
  }

  // `use miden::protocol::` or `use {…} from miden::`
  const usePath = code.match(
    new RegExp(
      String.raw`^\s*(?:(?:pub\s+)?use\s+|(?:pub\s+)?use\s*\{[^}]*\}\s*from\s+)(?:::)?((?:[\w$]+::)*)(${PARTIAL})$`,
    ),
  );
  if (usePath) {
    return {
      kind: "modulePath",
      parent: segments((usePath[1] ?? "").replace(/::$/, "")),
      partial: usePath[2] ?? "",
    };
  }

  // The last instruction on the line.
  const invocation = code.match(
    new RegExp(
      String.raw`(?:^|[\s])(exec|call|procref|syscall)\.((?:::)?(?:${NAME}::)*)(${PARTIAL})$`,
    ),
  );
  if (invocation) {
    const [, instruction, path = "", partial = ""] = invocation;
    if (instruction === "syscall") {
      // Users don't write kernel calls.
      return { kind: "none" };
    }
    if (path.startsWith("::")) {
      return {
        kind: "absolute",
        parent: segments(path.slice(2).replace(/::$/, "")),
        partial,
      };
    }
    if (path === "") {
      return { kind: "invocation", partial };
    }
    const parts = segments(path.replace(/::$/, ""));
    return parts.length === 1
      ? { kind: "member", alias: parts[0] as string, partial }
      : { kind: "none" };
  }

  const constant = code.match(/(?:^|[\s])push\.([A-Z][\w$]*)?$/);
  if (constant) {
    return { kind: "constant", partial: constant[1] ?? "" };
  }

  const attribute = code.match(/^\s*(@[\w]*)$/);
  if (attribute) {
    return { kind: "attribute", partial: attribute[1] as string };
  }

  // Declarations start a line; instructions are indented. An immediate
  // (`push.1`) is no instruction's name.
  const instruction = code.match(
    /^\s+(?:.*\s)?([a-z_]\w*(?:\.(?:[a-z_]\w*)?)?)$/,
  );
  if (
    instruction &&
    !/^\s*(?:pub\s|use\s|const\s|type\s|enum\s|proc\s)/.test(code)
  ) {
    return { kind: "instruction", partial: instruction[1] as string };
  }

  const declaration = code.match(/^([a-z_]\w*)$/);
  if (declaration) {
    return { kind: "declaration", partial: declaration[1] as string };
  }

  return { kind: "none" };
};

// The instruction-like token under the 1-based `column` (`dup.3`,
// `adv.push_mapval`, `u32assert.err`): the text from its start, dotted parts
// included, without the `::` of a path or an `=` value. `undefined` in a
// comment or a string, or on a path.
export const tokenAt = (line: string, column: number) => {
  const offset = column - 1;
  if (offset > commentStart(line)) {
    return undefined;
  }
  for (const match of line.matchAll(/[A-Za-z_][\w]*(?:\.[\w<>$]+)*/g)) {
    const start = match.index;
    const end = start + match[0].length;
    if (offset < start || offset > end) {
      continue;
    }
    const before = line.slice(0, start);
    const quotes = before.split('"').length - 1;
    if (
      quotes % 2 === 1 ||
      before.endsWith("::") ||
      before.endsWith(".") ||
      line.slice(end).startsWith("::")
    ) {
      return undefined;
    }
    return { text: match[0], startColumn: start + 1, endColumn: end + 1 };
  }
  return undefined;
};

export type PathAtCursor = {
  // The path's segments, quotes kept (`"get-count"`).
  segments: string[];
  // Which segment the cursor is on.
  index: number;
  // The path starts with `::`.
  absolute: boolean;
  // Where it sits: on a `use` line's module path, in a `use {…}` list (then
  // `from` is the module's path), after `exec.` and the like, or elsewhere.
  context: "use" | "useItem" | "invocation" | "other";
  from?: string;
  // 1-based columns of the segment under the cursor, end exclusive.
  startColumn: number;
  endColumn: number;
};

const PATH = new RegExp(String.raw`(?:::)?${NAME}(?:::${NAME})*`, "g");

// The path under the 1-based `column` of `line`, or `undefined` on anything
// else (a comment, a string, a number, punctuation).
export const pathAt = (
  line: string,
  column: number,
): PathAtCursor | undefined => {
  const offset = column - 1;
  if (offset > commentStart(line)) {
    return undefined;
  }
  for (const match of line.matchAll(PATH)) {
    const start = match.index;
    const text = match[0];
    if (offset < start || offset > start + text.length) {
      continue;
    }
    // A string (`err="…"`, `const X = "…"`), not a quoted name.
    if (text.startsWith('"') && /=\s*$/.test(line.slice(0, start))) {
      return undefined;
    }
    const absolute = text.startsWith("::");
    const parts = (absolute ? text.slice(2) : text).match(
      new RegExp(NAME, "g"),
    ) as string[];
    // Which segment, by the cursor's offset in the text.
    let position = start + (absolute ? 2 : 0);
    let index = 0;
    for (; index < parts.length; index += 1) {
      const end = position + (parts[index] as string).length;
      if (offset <= end || index === parts.length - 1) {
        break;
      }
      position = end + 2;
    }
    const segment = parts[index] as string;
    if (/^\d/.test(segment)) {
      return undefined;
    }
    const prefix = line.slice(0, start);
    const useLine = /^\s*(?:pub\s+)?use\b/.test(line);
    const inBraces = useLine && /\{[^}]*$/.test(prefix);
    const from = line.match(/\}\s*from\s+(?:::)?([\w$]+(?:::[\w$]+)*)/)?.[1];
    const context = inBraces
      ? "useItem"
      : useLine && !/\bas\s+$/.test(prefix) && !/^\s*(?:pub\s+)?$/.test(prefix)
        ? "use"
        : /(?:^|[\s])(?:exec|call|procref)\.$/.test(prefix)
          ? "invocation"
          : "other";
    if (useLine && context === "other") {
      // `use`, `pub` or an alias after `as`.
      return undefined;
    }
    return {
      segments: parts,
      index,
      absolute,
      context,
      ...(context === "useItem" && from ? { from } : {}),
      startColumn: position + 1,
      endColumn: position + segment.length + 1,
    };
  }
  return undefined;
};
