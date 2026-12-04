import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { importInsertion } from "./auto-import.ts";

describe("importInsertion", () => {
  test("after the last use", () => {
    assert.deepEqual(
      importInsertion(
        "# A counter.\n\nuse miden::protocol::active_account\nuse miden::core::sys\n\nconst X = 1\n",
        "miden::protocol::tx",
      ),
      { lineNumber: 5, column: 1, text: "use miden::protocol::tx\n" },
    );
  });

  test("after a use over several lines", () => {
    assert.deepEqual(
      importInsertion(
        "use {\n    AccountId,\n} from miden::protocol::types\npub proc f()\nend",
        "miden::protocol::tx",
      ),
      { lineNumber: 4, column: 1, text: "use miden::protocol::tx\n" },
    );
    assert.deepEqual(
      importInsertion(
        "pub use {eq}\n    from miden::protocol::account_id\nproc f\nend",
        "miden::core::word",
      ),
      { lineNumber: 3, column: 1, text: "use miden::core::word\n" },
    );
  });

  test("a use on the file's last line", () => {
    assert.deepEqual(
      importInsertion("use miden::core::sys", "miden::core::word"),
      {
        lineNumber: 1,
        column: 21,
        text: "\nuse miden::core::word",
      },
    );
  });

  test("without a use: below the leading comments, above a doc", () => {
    assert.deepEqual(
      importInsertion(
        "# A note.\n# Two lines.\n\n#! Main.\n@note_script\npub proc main()\nend\n",
        "miden::protocol::active_note",
      ),
      {
        lineNumber: 4,
        column: 1,
        text: "use miden::protocol::active_note\n\n",
      },
    );
    assert.deepEqual(importInsertion("# only a comment", "miden::core::sys"), {
      lineNumber: 1,
      column: 17,
      text: "\nuse miden::core::sys\n",
    });
  });
});
