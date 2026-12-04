import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  checkVocabulary,
  extractInstructionDocs,
  extractInstructions,
  extractKeywords,
  extractTypes,
  extractVocabulary,
  instructionOf,
  undocumentedInstructions,
} from "./vocabulary.ts";

// Excerpts of miden-vm v0.35.0's assembler sources, in their shapes.
const instructions = `
static PRIMITIVE_SPECS: &[PrimitiveSpec] = &[
    PrimitiveSpec {
        spelling: "adv.insert_hdword",
        build: || Instruction::SysEvent(SystemEventNode::InsertHdword),
    },
    PrimitiveSpec {
        spelling: "add",
        build: || Instruction::Add,
    },
];
static COMPACT_SUFFIX_SPECS: &[CompactSuffixSpec] = &[
    CompactSuffixSpec {
        prefix: &["dup"],
        kind: CompactSuffixKind::Stack(&STACK_DUP_SPEC),
    },
    CompactSuffixSpec {
        prefix: &["adv", "push_mapvaln"],
        kind: CompactSuffixKind::AdvPushMapvaln,
    },
];
fn starts_with_segments(&self, prefix: &[&str]) -> bool {}
static EXTENDED_INSTRUCTION_SPECS: &[ExtendedInstructionSpec] = &[
    ExtendedInstructionSpec {
        keyword: "exec",
        kind: ExtendedInstructionKind::Invocation(Instruction::Exec),
    },
];
`;

const parser = `
        if self.at_keyword("begin") {
        } else if self.at_prefixed_keyword("pub", "proc") {
        } else if self.at_prefixed_keyword("extern", "package") {
        self.expect_keyword("end", BlockOwner::Begin.missing_end_message())
        if !self.peek_contextual_keyword_after_non_comment_trivia("as") {
    fn at_keyword(&self, keyword: &str) -> bool {
        self.at_keyword(terminator)

#[cfg(test)]
mod tests {
    fn parses() { parse("proc foo nop end"); self.at_keyword("sample"); }
}
`;

const fragments = `
        if (self.at_keyword("word") || self.at_keyword("event")) {}
        let ptr = self.expect_keyword("ptr", "expected \`ptr\`")?;
        match token.text() {
            "felt" => Ok(Type::Felt),
            "i128" => Ok(Type::I128),
        }

/// Maps a bare type name to the builtin AST type it denotes, if any.
fn builtin_type_for_name(name: &str) -> Option<Type> {
    Some(match name {
        "word" => Type::Array(Arc::new(ast::types::ArrayType::new(Type::Felt, 4))),
        "u32" => Type::U32,
        "felt" => Type::Felt,
        _ => return None,
    })
}

fn parse_numeric_token() {
    "after" => 1,
}
`;

// Excerpts of miden-vm v0.36.6's instruction reference, in its shapes.
const instructionReference = `
### Comparison Operations

| Instruction          | Stack Input   | Stack Output     | Cycles       | Notes |
| -------------------- | ------------- | ---------------- | ------------ | ----- |
| \`lte\` <br /> \`lte.b\` | \`[b, a, ...]\` | \`[c, ...]\`       | 18 <br /> 19 | $$c = 1$$ |
| \`eqw\`                | \`[A, B, ...]\` | \`[c, A, B, ...]\` | 15           | Compares <br /> words. |

#### Advice Provider Events (3 cycles)

| Instruction             | Stack Input       | Stack Output      | Notes |
| ----------------------- | ----------------- | ----------------- | ----- |
| \`adv.push_mapval\`       | \`[K, ... ]\`       | \`[K, ... ]\`       | Pushes \`advice_map[K]\`. |
| \`adv.insert_hdword\`   | \`[A, B, ... ]\`    | \`[A, B, ... ]\`    | \`K ← hash(A \\|\\| B)\`. |

## Events

| Instruction        | Stack Input       | Stack Output      | Cycles | Notes |
| ------------------ | ----------------- | ----------------- | ------ | ----- |
| \`emit.<event_id>\`  | \`[...]\`           | \`[...]\`           | 3      | With an immediate. |
| \`emit\`             | \`[event_id, ...]\` | \`[event_id, ...]\` | 1      | From the stack. |
| \`dup.n\`            | \`[ ..., a, ... ]\` | \`[a, ..., a, ... ]\` | 1-3 | Copies. |
| \`dup.n\`            | \`[]\` | \`[]\` | 9 | A second row. |
| \`unknown\`          | \`[]\`              | \`[]\`              | 1      | Not an instruction. |
`;

describe("extractInstructionDocs", () => {
  const vocabulary = [
    "adv.insert_hdword",
    "adv.push_mapval",
    "dup",
    "emit",
    "eqw",
    "lte",
    "swap",
  ];

  test("rows of 4 to 6 columns, spellings and cycles per form", () => {
    assert.deepEqual(extractInstructionDocs(instructionReference, vocabulary), {
      "adv.insert_hdword": {
        forms: [{ spelling: "adv.insert_hdword", cycles: "3" }],
        input: "[A, B, ... ]",
        output: "[A, B, ... ]",
        note: "`K ← hash(A || B)`.",
      },
      "adv.push_mapval": {
        forms: [{ spelling: "adv.push_mapval", cycles: "3" }],
        input: "[K, ... ]",
        output: "[K, ... ]",
        note: "Pushes `advice_map[K]`.",
      },
      dup: {
        forms: [{ spelling: "dup.n", cycles: "1-3" }],
        input: "[ ..., a, ... ]",
        output: "[a, ..., a, ... ]",
        note: "Copies.",
      },
      emit: {
        forms: [{ spelling: "emit", cycles: "1" }],
        input: "[event_id, ...]",
        output: "[event_id, ...]",
        note: "From the stack.",
      },
      eqw: {
        forms: [{ spelling: "eqw", cycles: "15" }],
        input: "[A, B, ...]",
        output: "[c, A, B, ...]",
        note: "Compares words.",
      },
      lte: {
        forms: [
          { spelling: "lte", cycles: "18" },
          { spelling: "lte.b", cycles: "19" },
        ],
        input: "[b, a, ...]",
        output: "[c, ...]",
        note: "$$c = 1$$",
      },
    });
  });

  test("the instruction of a spelling", () => {
    assert.equal(instructionOf("lte.b", vocabulary), "lte");
    assert.equal(instructionOf("emit.<event_id>", vocabulary), "emit");
    assert.equal(
      instructionOf("adv.push_mapval", vocabulary),
      "adv.push_mapval",
    );
    assert.equal(instructionOf("unknown", vocabulary), undefined);
  });

  test("the instructions without a row", () => {
    assert.deepEqual(
      undocumentedInstructions({
        instructions: vocabulary,
        instructionDocs: extractInstructionDocs(
          instructionReference,
          vocabulary,
        ),
      }),
      ["swap"],
    );
  });
});

describe("extractInstructions", () => {
  test("spellings, compact prefixes (dotted when split) and keywords", () => {
    assert.deepEqual(extractInstructions(instructions), [
      "add",
      "adv.insert_hdword",
      "adv.push_mapvaln",
      "dup",
      "exec",
    ]);
  });
});

describe("extractKeywords", () => {
  test("literal keyword calls, outside the test module", () => {
    assert.deepEqual(extractKeywords(parser), [
      "as",
      "begin",
      "end",
      "extern",
      "package",
      "proc",
      "pub",
    ]);
  });
});

describe("extractTypes", () => {
  test("the builtin type names only", () => {
    assert.deepEqual(extractTypes(fragments), ["felt", "u32", "word"]);
  });
});

describe("extractVocabulary", () => {
  test("keywords exclude types and instructions", () => {
    assert.deepEqual(
      extractVocabulary({
        instructions,
        parser,
        fragments,
        instructionReference,
      }).keywords,
      [
        "as",
        "begin",
        "end",
        "event",
        "extern",
        "package",
        "proc",
        "ptr",
        "pub",
      ],
    );
  });
});

describe("vocabulary.json", () => {
  test("is complete", () => {
    const vocabulary = JSON.parse(
      readFileSync(new URL("./vocabulary.json", import.meta.url), "utf-8"),
    );
    assert.doesNotThrow(() => checkVocabulary(vocabulary));
  });

  test("an incomplete extraction is rejected", () => {
    assert.throws(
      () =>
        checkVocabulary(
          extractVocabulary({
            instructions,
            parser,
            fragments,
            instructionReference,
          }),
        ),
      /looks incomplete/,
    );
  });
});
