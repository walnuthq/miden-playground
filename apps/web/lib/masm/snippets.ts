// The editor's MASM snippets: completion items of kind Snippet at a line's
// start (`intelligence.ts`). Each body must assemble: `snippetsCheckSource`
// wraps them all in one account component, which `pnpm masm:verify` in
// apps/api compiles (scripts/check-masm-library.ts), so a syntax change
// upstream fails there instead of rotting here. Plain node imports this
// module: relative imports only.

export type MasmSnippet = {
  label: string;
  // What the completion list filters on: what users start typing.
  filterText: string;
  // A declaration starts an unindented line; a block goes where an
  // instruction does (an indented line).
  position: "declaration" | "block";
  description: string;
  // Monaco's snippet syntax: `${1:default}` placeholders, `$0` the final
  // cursor.
  body: string;
};

export const MASM_SNIPPETS: MasmSnippet[] = [
  {
    label: "pub proc … end",
    filterText: "proc",
    position: "declaration",
    description:
      "A public procedure with its doc comment's skeleton: what it does, the stack it takes and the one it leaves.",
    body: [
      "#! ${1:Describes what the procedure does.}",
      "#!",
      "#! Inputs:  [${2}]",
      "#! Outputs: [${3}]",
      "pub proc ${4:name}()",
      "    ${0:nop}",
      "end",
    ].join("\n"),
  },
  {
    label: 'const … = word("…")',
    filterText: "const",
    position: "declaration",
    description:
      "A storage slot's name: `push.NAME[0..2]` puts its slot ID on the stack, for `active_account::get_item` and the like.",
    body: 'const ${1:MY_SLOT} = word("${2:my_component::my_slot}")',
  },
  {
    label: "if.true … else … end",
    filterText: "if.true",
    position: "block",
    description:
      "Pops the top of the stack (0 or 1) and runs the first branch on 1, the second on 0.",
    body: ["if.true", "    ${1:nop}", "else", "    ${0:nop}", "end"].join("\n"),
  },
  {
    label: "while.true … end",
    filterText: "while.true",
    position: "block",
    description:
      "Pops the top of the stack (0 or 1) and runs the body while it's 1: the body must leave the next condition on top.",
    body: ["while.true", "    ${0:nop}", "end"].join("\n"),
  },
  {
    label: "repeat.n … end",
    filterText: "repeat",
    position: "block",
    description:
      "Runs the body a fixed number of times, unrolled at compile time.",
    body: ["repeat.${1:4}", "    ${0:nop}", "end"].join("\n"),
  },
];

// A snippet as inserted with its defaults: placeholders get their default
// text, `$0` and empty ones nothing.
export const expandSnippet = (body: string) =>
  body
    .replace(/\$\{\d+:([^}]*)\}/g, "$1")
    .replace(/\$\{\d+\}/g, "")
    .replace(/\$\d+/g, "");

const indent = (text: string) =>
  text
    .split("\n")
    .map((line) => (line ? `    ${line}` : line))
    .join("\n");

// One account component with every snippet, as inserted: the declarations
// at the top level, the blocks in a procedure's body (each after a `push.1`,
// for the condition the compiler doesn't check).
export const snippetsCheckSource = (snippets = MASM_SNIPPETS) =>
  [
    ...snippets
      .filter(({ position }) => position === "declaration")
      .map(({ body }) => expandSnippet(body)),
    [
      "@account_procedure",
      "pub proc check_snippets()",
      ...snippets
        .filter(({ position }) => position === "block")
        .map(({ body }) => indent(`push.1\n${expandSnippet(body)}`)),
      "end",
    ].join("\n"),
  ].join("\n\n") + "\n";
