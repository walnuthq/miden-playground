// Turns MASM doc comments into the Markdown of the editor's hovers and
// completion details (`intelligence.ts`). Pure: no Monaco.
//
// The docs aren't Markdown: they're plain text with a house structure, where
// line breaks and alignment matter. Stack pictures (`Inputs:  [a, b]`) go in a
// plain fenced block, `- ` lists stay lists with their continuation lines
// joined, section headers (`Where:`, `Panics if:`) are bolded, and the rest is
// escaped. Anything else degrades to paragraphs: never throw.

// Lines that describe a stack, kept as they are.
const STACK_LINE =
  /^(?:Inputs?|Outputs?|Operand stack|Advice stack|Advice map|Expected stack state|Final stack state)\s*:/;
// `Stack transition:`, `Stack transition is as follows:`: the lines under it
// are a stack picture.
const TRANSITION = /^Stack transition\b.*:\s*$/;
// `Where:`, `Panics if:`, `Invocation: exec`: a short capitalized name.
const HEADER = /^([A-Z][A-Za-z]*(?: [A-Za-z]+){0,3}):(?:\s+(.*))?$/;
const LIST_ITEM = /^(\s*)[-*] (.*)$/;

const indentOf = (line: string) => line.length - line.trimStart().length;

// Escapes Markdown outside code spans (`…`), which are kept when balanced.
const escapeText = (text: string) =>
  text
    .replace(/[\\*_{}[\]<>#|~`]/g, "\\$&")
    .replace(/^(\s*)(\d+)\./, "$1$2\\.")
    .replace(/^(\s*)([+=-])/, "$1\\$2");

export const escapeMarkdown = (text: string) => {
  const parts = text.split("`");
  if (parts.length % 2 === 0) {
    return escapeText(text);
  }
  return parts
    .map((part, index) => (index % 2 === 1 ? `\`${part}\`` : escapeText(part)))
    .join("");
};

const fence = (lines: string[]) =>
  `\`\`\`\n${lines.join("\n").replaceAll("```", "'''")}\n\`\`\``;

export const docToMarkdown = (doc: string) => {
  const lines = doc.split("\n");
  const blocks: string[] = [];
  let index = 0;
  const at = (offset = 0) => lines[index + offset] ?? "";
  const blank = (line: string) => line.trim() === "";

  while (index < lines.length) {
    const line = at();
    if (blank(line)) {
      index += 1;
      continue;
    }

    // A stack picture: stack lines and the indented or bracketed lines
    // around them.
    if (STACK_LINE.test(line) || TRANSITION.test(line)) {
      const picture: string[] = [];
      if (TRANSITION.test(line)) {
        blocks.push(`**${escapeMarkdown(line.trim())}**`);
        index += 1;
        while (
          index < lines.length &&
          !blank(at()) &&
          (STACK_LINE.test(at()) ||
            indentOf(at()) > 0 ||
            /^[[(]|^=>|^->/.test(at().trim()))
        ) {
          picture.push(at());
          index += 1;
        }
      } else {
        while (
          index < lines.length &&
          !blank(at()) &&
          (picture.length === 0 ||
            STACK_LINE.test(at()) ||
            indentOf(at()) > 0 ||
            /^[[(]|^=>|^->/.test(at().trim()))
        ) {
          picture.push(at());
          index += 1;
        }
      }
      if (picture.length > 0) {
        blocks.push(fence(picture));
      }
      continue;
    }

    // A list, its items' continuation lines joined.
    if (LIST_ITEM.test(line)) {
      const items: { indent: number; text: string }[] = [];
      while (index < lines.length && !blank(at())) {
        const item = at().match(LIST_ITEM);
        if (item) {
          items.push({
            indent: (item[1] ?? "").length,
            text: item[2] ?? "",
          });
        } else if (indentOf(at()) > 0 && items.length > 0) {
          const last = items.at(-1) as { text: string };
          last.text = `${last.text} ${at().trim()}`;
        } else {
          break;
        }
        index += 1;
      }
      const base = Math.min(...items.map(({ indent }) => indent));
      blocks.push(
        items
          .map(
            ({ indent, text }) =>
              `${indent > base ? "  " : ""}- ${escapeMarkdown(text.trim())}`,
          )
          .join("\n"),
      );
      continue;
    }

    // A section header, with its text when it has some on the line.
    const header = line.match(HEADER);
    if (header && indentOf(line) === 0) {
      const name = escapeMarkdown(header[1] as string);
      index += 1;
      const rest = [header[2] ?? ""];
      // `Cycles: 215 + …` continued on indented lines.
      while (index < lines.length && !blank(at()) && indentOf(at()) > 0) {
        if (LIST_ITEM.test(at())) {
          break;
        }
        rest.push(at().trim());
        index += 1;
      }
      const text = rest.filter(Boolean).join(" ");
      blocks.push(
        text ? `**${name}:** ${escapeMarkdown(text)}` : `**${name}:**`,
      );
      continue;
    }

    // Indented lines: alignment matters.
    if (indentOf(line) > 1) {
      const block: string[] = [];
      while (index < lines.length && !blank(at()) && indentOf(at()) > 0) {
        block.push(at());
        index += 1;
      }
      blocks.push(fence(block));
      continue;
    }

    // A paragraph, its lines joined.
    const paragraph: string[] = [];
    while (index < lines.length && !blank(at())) {
      const next = at();
      if (
        paragraph.length > 0 &&
        (STACK_LINE.test(next) ||
          TRANSITION.test(next) ||
          LIST_ITEM.test(next) ||
          (HEADER.test(next) && indentOf(next) === 0) ||
          indentOf(next) > 1)
      ) {
        break;
      }
      paragraph.push(next.trim());
      index += 1;
    }
    blocks.push(escapeMarkdown(paragraph.join(" ")));
  }
  return blocks.join("\n\n");
};

export type DocumentedItem = {
  kind: "proc" | "const" | "type" | "enum";
  name: string;
  signature: string;
  attributes: string[];
  doc: string;
};

// The declaration as the source writes it.
export const declaration = (
  { kind, name, signature, attributes }: DocumentedItem,
  exported = true,
) =>
  [
    ...attributes,
    `${exported ? "pub " : ""}${kind} ${name}${
      kind === "proc" || signature === "" ? signature : ` ${signature}`
    }`,
  ].join("\n");

// The type names a signature uses (`types::Address` is `Address`).
export const signatureTypes = (signature: string) => [
  ...new Set(
    [
      ...signature.matchAll(
        /:\s*(?:[\w$]+::)*([A-Z][\w$]*)|->\s*\(?(?:[\w$]+::)*([A-Z][\w$]*)|,\s*(?:[\w$]+::)*([A-Z][\w$]*)/g,
      ),
    ].map((match) => (match[1] ?? match[2] ?? match[3]) as string),
  ),
];

const fenced = (language: string, code: string) =>
  `\`\`\`${language}\n${code}\n\`\`\``;

// A procedure's, constant's or type's hover.
export const itemMarkdown = ({
  item,
  exported = true,
  location,
  source,
  types = [],
}: {
  item: DocumentedItem;
  exported?: boolean;
  // `miden::protocol::active_account`, or a dependency's namespace.
  location?: string;
  // The item's file and line on GitHub, for the libraries.
  source?: string;
  // The definitions of the types its signature names.
  types?: DocumentedItem[];
}) =>
  [
    fenced("masm", declaration(item, exported)),
    [location ? `\`${location}\`` : "", source ? `[source](${source})` : ""]
      .filter(Boolean)
      .join(" · "),
    item.doc ? docToMarkdown(item.doc) : "",
    types.length > 0
      ? fenced("masm", types.map((type) => declaration(type)).join("\n"))
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

// A module's hover: its path, its doc, its procedures.
export const moduleMarkdown = ({
  path,
  doc,
  procedures,
  source,
}: {
  path: string;
  doc: string;
  procedures: number;
  source?: string;
}) =>
  [
    [
      `\`${path}\``,
      `${procedures} procedure${procedures === 1 ? "" : "s"}`,
      source ? `[source](${source})` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    doc ? docToMarkdown(doc) : "",
  ]
    .filter(Boolean)
    .join("\n\n");
