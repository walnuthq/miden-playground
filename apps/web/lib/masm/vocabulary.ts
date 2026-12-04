// Extracts the Miden Assembly vocabulary from the assembler's own sources in
// 0xMiden/miden-vm, for the MASM tab's highlighting (`language.ts`). Run by
// `scripts/sync-masm-vocabulary.ts`, which writes `vocabulary.json`.
//
// The assembler is the source of truth: the VS Code extension's TextMate
// grammar has no instructions (VS Code colors MASM with miden-lsp's semantic
// tokens), and tree-sitter-masm, which miden-lsp is moving away from (for
// `miden-assembly-syntax-cst`), lags behind the assembly syntax.

export const MIDEN_VM_REPO = "0xMiden/miden-vm";

// Paths in miden-vm of the files the vocabulary comes from.
export const MIDEN_VM_SOURCES = {
  // The instruction tables: `spelling: "…"`, `prefix: &["…"]` (instructions
  // with an immediate, e.g. `dup.3`) and `keyword: "…"` (`push`, `exec`, …).
  instructions: "crates/assembly-syntax/src/parser/cst/instructions.rs",
  // The CST parser's `at_keyword("…")` / `expect_keyword("…")` calls: forms
  // and blocks (`proc`, `begin`, `if`, `end`, …).
  parser: "crates/assembly-syntax-cst/src/parser.rs",
  // Type keywords (`ptr`, `struct`, …) and builtin types (`builtin_type_for_name`).
  fragments: "crates/assembly-syntax/src/parser/cst/fragments.rs",
  // The instruction reference's tables: stack input, stack output, cycles and
  // a note per instruction, for the editor's hovers and completions.
  instructionReference: "docs/src/user_docs/assembly/instruction_reference.md",
} as const;

// One row of the instruction reference.
export type InstructionDoc = {
  // The spellings the row documents (`lte`, `lte.b`), each with its cycles.
  forms: { spelling: string; cycles: string }[];
  input: string;
  output: string;
  // May hold LaTeX (`$…$`): the hover shows it only when it has none.
  note: string;
};

export type MasmVocabulary = {
  keywords: string[];
  types: string[];
  instructions: string[];
  // By instruction of `instructions`; the ones without a row have none.
  instructionDocs: Record<string, InstructionDoc>;
};

// The test module's strings (sample programs) aren't vocabulary.
const withoutTests = (source: string) =>
  source.split(/^#\[cfg\(test\)\]/m)[0] ?? "";

const sorted = (words: Iterable<string>) => [...new Set(words)].sort();

const captures = (source: string, pattern: RegExp) =>
  [...source.matchAll(pattern)].flatMap((match) =>
    match.slice(1).filter((capture) => capture !== undefined),
  );

export const extractInstructions = (instructions: string) => {
  const source = withoutTests(instructions);
  return sorted([
    ...captures(source, /\bspelling: "([\w.]+)"/g),
    ...captures(source, /\bkeyword: "(\w+)"/g),
    // `&["adv", "push_mapvaln"]` is `adv.push_mapvaln`.
    ...captures(source, /\bprefix: &\[("[^\]]+)\]/g).map((prefix) =>
      captures(prefix, /"(\w+)"/g).join("."),
    ),
  ]);
};

export const extractKeywords = (...sources: string[]) =>
  sorted(
    sources.flatMap((source) =>
      captures(
        withoutTests(source),
        /\b(?:at_keyword|expect_keyword|peek_contextual_keyword_after_non_comment_trivia)\("(\w+)"|\bat_prefixed_keyword\("(\w+)",\s*"(\w+)"\)/g,
      ),
    ),
  );

export const extractTypes = (fragments: string) => {
  const body = withoutTests(fragments).match(
    /fn builtin_type_for_name\b[\s\S]*?\n\}/,
  )?.[0];
  return sorted(captures(body ?? "", /"(\w+)" =>/g));
};

// The instruction of `instructions` a spelling documents: itself, or the
// spelling without its immediates (`lte.b` is `lte`, `emit.<event_id>` is
// `emit`, `mem_loadw_be.a` is `mem_loadw_be`).
export const instructionOf = (spelling: string, instructions: string[]) => {
  let candidate = spelling;
  while (!instructions.includes(candidate)) {
    const dot = candidate.lastIndexOf(".");
    if (dot === -1) {
      return undefined;
    }
    candidate = candidate.slice(0, dot);
  }
  return candidate;
};

// A table row's cells: split on `|` but not `\|`.
const cells = (row: string) =>
  row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));

const BREAK = /\s*<br\s*\/?>\s*/g;
const unquote = (text: string) => text.replaceAll("`", "").trim();

// The instruction reference's tables (instruction, stack input, stack output,
// cycles, notes; 4 to 6 columns by section), by instruction of
// `instructions`. A row's first cell can hold several spellings separated by
// `<br />`, and its cycles cell as many values. Tables without a cycles
// column take theirs from the section heading (`… (3 cycles)`). The first
// row of an instruction wins, unless a later one spells it exactly.
export const extractInstructionDocs = (
  reference: string,
  instructions: string[],
) => {
  const docs: Record<string, InstructionDoc> = {};
  const exact = new Set<string>();
  const lines = reference.split("\n");
  let headingCycles = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    const heading = line.match(/^#+\s/);
    if (heading) {
      headingCycles = line.match(/\((\d+(?:-\d+)?) cycles?\)/)?.[1] ?? "";
      continue;
    }
    if (!line.startsWith("|") || !/^\|\s*-/.test(lines[index + 1] ?? "")) {
      continue;
    }
    const header = cells(line).map((cell) => cell.toLowerCase());
    const column = (name: string) => header.indexOf(name);
    const [instruction, input, output, cycles, notes] = [
      "instruction",
      "stack input",
      "stack output",
      "cycles",
      "notes",
    ].map(column) as [number, number, number, number, number];
    if (instruction === -1 || input === -1 || output === -1) {
      continue;
    }
    index += 2;
    for (; index < lines.length && lines[index]?.startsWith("|"); index += 1) {
      const row = cells(lines[index] as string);
      const spellings = (row[instruction] ?? "")
        .split(BREAK)
        .map(unquote)
        .filter(Boolean);
      const cycleValues = (cycles === -1 ? headingCycles : (row[cycles] ?? ""))
        .split(BREAK)
        .map(unquote);
      const forms = spellings.map((spelling, position) => ({
        spelling,
        cycles:
          cycleValues.length === spellings.length
            ? (cycleValues[position] ?? "")
            : cycleValues.join(" / "),
      }));
      const doc: InstructionDoc = {
        forms,
        input: unquote(row[input] ?? ""),
        output: unquote(row[output] ?? ""),
        note: notes === -1 ? "" : (row[notes] ?? "").replace(BREAK, " "),
      };
      for (const { spelling } of forms) {
        const name = instructionOf(spelling, instructions);
        // A row that spells the instruction itself (`emit`) beats an earlier
        // one with an immediate (`emit.<event_id>`).
        if (name && (!docs[name] || (spelling === name && !exact.has(name)))) {
          docs[name] = doc;
          if (spelling === name) {
            exact.add(name);
          }
        }
      }
    }
    index -= 1;
  }
  return Object.fromEntries(
    Object.entries(docs).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
};

export const extractVocabulary = (sources: {
  [key in keyof typeof MIDEN_VM_SOURCES]: string;
}): MasmVocabulary => {
  const types = extractTypes(sources.fragments);
  const instructions = extractInstructions(sources.instructions);
  const keywords = extractKeywords(sources.parser, sources.fragments).filter(
    // `word` is also a type, `adv_map` stays a keyword.
    (keyword) => !types.includes(keyword) && !instructions.includes(keyword),
  );
  const instructionDocs = extractInstructionDocs(
    sources.instructionReference,
    instructions,
  );
  return { keywords, types, instructions, instructionDocs };
};

// The instructions the reference has no row for.
export const undocumentedInstructions = ({
  instructions,
  instructionDocs,
}: Pick<MasmVocabulary, "instructions" | "instructionDocs">) =>
  instructions.filter((instruction) => !instructionDocs[instruction]);

// Fails on an upstream refactor that the patterns above no longer match,
// rather than shipping a vocabulary with holes.
export const checkVocabulary = ({
  keywords,
  types,
  instructions,
  instructionDocs,
}: MasmVocabulary) => {
  const documented = Object.keys(instructionDocs ?? {});
  const missing = [
    ...["begin", "end", "proc", "pub", "use", "if", "while", "repeat"].filter(
      (keyword) => !keywords.includes(keyword),
    ),
    ...["felt", "u32", "word"].filter((type) => !types.includes(type)),
    ...["push", "exec", "call", "add", "dup", "swap", "mem_load"].filter(
      (instruction) => !instructions.includes(instruction),
    ),
    ...["dup", "swap", "movup", "mem_load", "add", "assert"]
      .filter((instruction) => !documented.includes(instruction))
      .map((instruction) => `the doc of ${instruction}`),
  ];
  if (
    missing.length > 0 ||
    instructions.length < 100 ||
    documented.length < 100
  ) {
    throw new Error(
      `The MASM vocabulary looks incomplete (${instructions.length} instructions, ${documented.length} documented; missing ${missing.join(", ") || "nothing"}): did the miden-vm sources change shape?`,
    );
  }
};
