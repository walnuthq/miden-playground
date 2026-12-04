import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { findCodeRange } from "./code-range.ts";

const counter = readFileSync(
  new URL("../../../api/templates/counter-account.masm", import.meta.url),
  "utf8",
);

describe("findCodeRange", () => {
  test("finds an indented block quoted unindented", () => {
    const source = "proc foo\n    add.1\n    dupw\nend\n";
    assert.deepEqual(findCodeRange(source, "add.1\ndupw"), {
      startLineNumber: 2,
      startColumn: 5,
      endLineNumber: 3,
      endColumn: 9,
    });
  });

  test("takes the first occurrence and ignores blank lines around", () => {
    const source = "a\nb\na\nb\n";
    assert.equal(findCodeRange(source, "\na\nb\n")?.startLineNumber, 1);
  });

  test("skips the comments and blank lines the quote leaves out", () => {
    const source = "add.1\n# => [count]\n\n    dupw\n";
    assert.deepEqual(findCodeRange(source, "add.1\ndupw"), {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 4,
      endColumn: 9,
    });
    // A quote with the comment matches it.
    assert.equal(
      findCodeRange(source, "add.1\n# => [count]")?.endLineNumber,
      2,
    );
    // Code in between isn't skipped.
    assert.equal(findCodeRange("add.1\ndrop\ndupw", "add.1\ndupw"), null);
  });

  test("returns null when the block isn't there", () => {
    assert.equal(findCodeRange("add.5\ndupw", "add.1\ndupw"), null);
    assert.equal(findCodeRange("anything", "\n\n"), null);
  });

  test("finds tutorial 7's quote in the counter template", () => {
    const range = findCodeRange(
      counter,
      `add.1
dupw
push.COUNT_KEY push.COUNT_MAP_SLOT[0..2]
exec.native_account::set_map_item
dropw`,
    );
    assert.ok(range);
    assert.match(
      counter.split("\n")[range.startLineNumber - 1] ?? "",
      /^\s*add\.1$/,
    );
  });
});
