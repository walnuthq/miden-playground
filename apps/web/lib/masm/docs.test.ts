import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import {
  declaration,
  docToMarkdown,
  escapeMarkdown,
  type InstructionDocumentation,
  instructionMarkdown,
  itemMarkdown,
  moduleMarkdown,
  signatureTypes,
} from "./docs.ts";
import type { LibraryModule } from "./library.ts";

const library = JSON.parse(
  readFileSync(join(import.meta.dirname, "library.json"), "utf-8"),
) as { modules: LibraryModule[] };

const doc = (path: string, name: string) =>
  library.modules
    .find((module) => module.path === path)
    ?.items.find((item) => item.name === name)?.doc ?? "";

describe("docToMarkdown", () => {
  test("converts every doc of library.json", () => {
    let count = 0;
    for (const module of library.modules) {
      for (const text of [module.doc, ...module.items.map(({ doc }) => doc)]) {
        assert.equal(typeof docToMarkdown(text), "string");
        count += 1;
      }
    }
    assert.ok(count > 1000);
  });

  test("a protocol procedure: stack lines, lists, headers", () => {
    assert.equal(
      docToMarkdown(doc("miden::protocol::active_account", "get_map_item")),
      `Gets a map item from the active account storage.

\`\`\`
Inputs:  [slot_id_suffix, slot_id_prefix, KEY]
Outputs: [VALUE]
\`\`\`

**Where:**

- slot\\_id\\_\\{suffix, prefix\\} are the suffix and prefix felts of the slot identifier, which are the first two felts of the hashed slot name.
  - the slot must point to the root of the storage map.
- KEY is the key of the item to get.
- VALUE is the value of the item.

**Panics if:**

- a slot with the provided slot ID does not exist in account storage.
- the slot item at index is not a map.

**Invocation:** exec`,
    );
  });

  test("a core procedure with a stack transition", () => {
    assert.equal(
      docToMarkdown(doc("miden::core::math::u64", "wrapping_add")),
      `Performs addition of two unsigned 64 bit integers discarding the overflow. The input values are assumed to be represented using 32 bit limbs, but this is not checked.

**Stack transition looks as follows:**

\`\`\`
[b_lo, b_hi, a_lo, a_hi, ...] -> [c_lo, c_hi, ...], where c = (a + b) % 2^64
\`\`\`

This takes 6 cycles.`,
    );
  });

  test("operand stack, advice stack and advice map", () => {
    assert.equal(
      docToMarkdown(
        doc(
          "miden::core::crypto::dsa::falcon512_poseidon2",
          "move_sig_from_map_to_adv_stack",
        ),
      ),
      `Moves the signature from the advice map to the advice stack, where the signature is stored in the hashmap at key \`hash(MSG || PK)\`, where \`hash()\` is the Poseidon2 hash. The signature is expected to be stored in reverse order, so that it gets pushed on the advice stack in the correct order.

\`\`\`
Inputs:
  Operand stack: [PK, MSG, ...]
  Advice stack:  []
  Advice map: hash(MSG || PK) -> SIGNATURE
Outputs:
  Operand stack: [PK, MSG, ...]
  Advice stack:  [SIGNATURE]
\`\`\``,
    );
  });

  test("a header continued on indented lines, an indented block", () => {
    assert.equal(
      docToMarkdown(`Packs it.

Cycles: 198 + 6 * pairs
   where \`pairs\` is the count

Costs
  Leaf empty: 67 cycles
  Leaf single: 162 cycles`),
      `Packs it.

**Cycles:** 198 + 6 \\* pairs where \`pairs\` is the count

Costs

\`\`\`
  Leaf empty: 67 cycles
  Leaf single: 162 cycles
\`\`\``,
    );
  });

  test("empty and odd docs", () => {
    assert.equal(docToMarkdown(""), "");
    assert.equal(docToMarkdown("\n\n"), "");
    assert.equal(docToMarkdown("Inputs:"), "```\nInputs:\n```");
    assert.equal(docToMarkdown("1. first"), "1\\. first");
  });
});

describe("escapeMarkdown", () => {
  test("escapes outside balanced code spans", () => {
    assert.equal(escapeMarkdown("a_b `c_d` <e>"), "a\\_b `c_d` \\<e\\>");
    assert.equal(escapeMarkdown("a `b"), "a \\`b");
  });
});

describe("hovers", () => {
  const item = {
    kind: "proc" as const,
    name: "get_map_item",
    signature: "(slot_id: StorageSlotId, key: StorageMapKey) -> word",
    attributes: [],
    doc: "Gets a map item.\n\nInvocation: exec",
  };

  test("the types a signature names", () => {
    assert.deepEqual(signatureTypes(item.signature), [
      "StorageSlotId",
      "StorageMapKey",
    ]);
    assert.deepEqual(
      signatureTypes("(a: types::Address, b: word) -> (i1, types::FriQuery)"),
      ["Address", "FriQuery"],
    );
  });

  test("declarations", () => {
    assert.equal(
      declaration({ ...item, attributes: ["@account_procedure"] }),
      "@account_procedure\npub proc get_map_item(slot_id: StorageSlotId, key: StorageMapKey) -> word",
    );
    assert.equal(
      declaration(
        {
          kind: "const",
          name: "MAX",
          signature: "= 4",
          attributes: [],
          doc: "",
        },
        false,
      ),
      "const MAX = 4",
    );
  });

  test("an item's hover", () => {
    assert.equal(
      itemMarkdown({
        item,
        location: "miden::protocol::active_account",
        source:
          "https://github.com/0xMiden/protocol/blob/v0.19.0/crates/miden-protocol/asm/protocol/src/active_account.masm#L271",
        types: [
          {
            kind: "type",
            name: "StorageSlotId",
            signature: "= struct { suffix: felt, prefix: felt }",
            attributes: [],
            doc: "",
          },
        ],
      }),
      `\`\`\`masm
pub proc get_map_item(slot_id: StorageSlotId, key: StorageMapKey) -> word
\`\`\`

\`miden::protocol::active_account\` · [source](https://github.com/0xMiden/protocol/blob/v0.19.0/crates/miden-protocol/asm/protocol/src/active_account.masm#L271)

Gets a map item.

**Invocation:** exec

\`\`\`masm
pub type StorageSlotId = struct { suffix: felt, prefix: felt }
\`\`\``,
    );
  });

  test("a module's hover", () => {
    assert.equal(
      moduleMarkdown({ path: "miden::core", doc: "The core.", procedures: 1 }),
      "`miden::core` · 1 procedure\n\nThe core.",
    );
  });
});

describe("instructionMarkdown", () => {
  const vocabulary = JSON.parse(
    readFileSync(join(import.meta.dirname, "vocabulary.json"), "utf-8"),
  ) as { instructionDocs: Record<string, InstructionDocumentation> };

  test("every instruction of vocabulary.json, without LaTeX", () => {
    for (const doc of Object.values(vocabulary.instructionDocs)) {
      assert.ok(!instructionMarkdown(doc).includes("$"));
    }
  });

  test("spellings, stack effect, cycles per form, note", () => {
    assert.equal(
      instructionMarkdown({
        forms: [
          { spelling: "mem_load", cycles: "1" },
          { spelling: "mem_load.a", cycles: "2" },
        ],
        input: "[a, ... ]",
        output: "[v, ... ]",
        note: "`v ← mem[a]`.",
      }),
      "`mem_load` · `mem_load.a`\n\n```\n[a, ... ] → [v, ... ]\n```\n\n**Cycles:** 1 (`mem_load`) · 2 (`mem_load.a`)\n\n`v ← mem[a]`.",
    );
  });

  test("one cycles value; a note with LaTeX hidden", () => {
    assert.equal(
      instructionMarkdown({
        forms: [{ spelling: "assert", cycles: "1" }],
        input: "[a, ...]",
        output: "[...]",
        note: "Removes $a$ if $a = 1$.",
      }),
      "`assert`\n\n```\n[a, ...] → [...]\n```\n\n**Cycles:** 1",
    );
  });
});
