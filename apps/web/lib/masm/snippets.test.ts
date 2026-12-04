import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  expandSnippet,
  MASM_SNIPPETS,
  snippetsCheckSource,
} from "./snippets.ts";

describe("snippets", () => {
  test("the set decision 5 names", () => {
    assert.deepEqual(
      MASM_SNIPPETS.map(({ filterText }) => filterText),
      ["proc", "const", "if.true", "while.true", "repeat"],
    );
  });

  test("expand with their defaults", () => {
    assert.equal(
      expandSnippet("repeat.${1:4}\n    ${0:nop}\nend"),
      "repeat.4\n    nop\nend",
    );
    assert.equal(expandSnippet("#! Inputs:  [${2}]$0"), "#! Inputs:  []");
    for (const { body } of MASM_SNIPPETS) {
      assert.doesNotMatch(expandSnippet(body), /\$/);
    }
  });

  // `pnpm masm:verify` in apps/api compiles this source.
  test("one account component holds them all", () => {
    assert.equal(
      snippetsCheckSource(),
      `#! Describes what the procedure does.
#!
#! Inputs:  []
#! Outputs: []
pub proc name()
    nop
end

const MY_SLOT = word("my_component::my_slot")

@account_procedure
pub proc check_snippets()
    push.1
    if.true
        nop
    else
        nop
    end
    push.1
    while.true
        nop
    end
    push.1
    repeat.4
        nop
    end
end
`,
    );
  });
});
