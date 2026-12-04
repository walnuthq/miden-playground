import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseMasmModule } from "./module.ts";

describe("parseMasmModule", () => {
  test("a doc above attributes above a proc", () => {
    const { items } = parseMasmModule(`
#! Returns the ID of the active account.
#!
#! Inputs:  []
#! Outputs: [account_id_suffix, account_id_prefix]
@account_procedure
@locals(4)
pub proc get_id() -> AccountId
    # pad the stack
    padw
end
`);
    assert.deepEqual(items, [
      {
        kind: "proc",
        name: "get_id",
        public: true,
        signature: "() -> AccountId",
        attributes: ["@account_procedure", "@locals(4)"],
        doc: "Returns the ID of the active account.\n\nInputs:  []\nOutputs: [account_id_suffix, account_id_prefix]",
        line: 8,
      },
    ]);
  });

  test("a signature over several lines", () => {
    const { items } = parseMasmModule(`
pub proc verify(
    layer_ptr: ptr<word>,
    query: FriQuery,
) -> (i1, word)
    nop
end

pub proc split(a: felt)
    -> felt
    nop
end
`);
    assert.deepEqual(
      items.map(({ name, signature, line }) => ({ name, signature, line })),
      [
        {
          name: "verify",
          signature: "(layer_ptr: ptr<word>, query: FriQuery) -> (i1, word)",
          line: 2,
        },
        { name: "split", signature: "(a: felt) -> felt", line: 9 },
      ],
    );
  });

  test("a type over several lines, constants and an enum", () => {
    const { items } = parseMasmModule(`
#! A storage slot's ID.
pub type StorageSlotId = struct {
    suffix: felt,
    prefix: felt,
}
pub const MAX_ASSETS = 256 # the most a note carries
const ERR = "a # in a string"
pub enum NoteType : u8 { PRIVATE = 0, PUBLIC = 1 }
`);
    assert.deepEqual(
      items.map(({ kind, name, public: exported, signature, doc }) => ({
        kind,
        name,
        exported,
        signature,
        doc,
      })),
      [
        {
          kind: "type",
          name: "StorageSlotId",
          exported: true,
          signature: "= struct { suffix: felt, prefix: felt }",
          doc: "A storage slot's ID.",
        },
        {
          kind: "const",
          name: "MAX_ASSETS",
          exported: true,
          signature: "= 256",
          doc: "",
        },
        {
          kind: "const",
          name: "ERR",
          exported: false,
          signature: '= "a # in a string"',
          doc: "",
        },
        {
          kind: "enum",
          name: "NoteType",
          exported: true,
          signature: ": u8 { PRIVATE = 0, PUBLIC = 1 }",
          doc: "",
        },
      ],
    );
  });

  test("a module doc, then an item's", () => {
    const module = parseMasmModule(`# ACCOUNT ID
# ==========

#! This is the top-level module of the miden::core namespace.
#! It has two lines.

#! Truncates the stack.
pub proc truncate_stack
    nop
end
`);
    assert.equal(
      module.doc,
      "This is the top-level module of the miden::core namespace.\nIt has two lines.",
    );
    assert.equal(module.items[0]?.doc, "Truncates the stack.");
    assert.equal(module.items[0]?.signature, "");
  });

  test("a doc right above the first item is the item's, not the module's", () => {
    const module = parseMasmModule(`#! Gets the ID.
pub proc get_id
    nop
end
`);
    assert.equal(module.doc, "");
    assert.equal(module.items[0]?.doc, "Gets the ID.");
  });

  test("no module doc after the first statement", () => {
    const module = parseMasmModule(`use miden::core::word

#! Not the module's.

pub proc f
    nop
end
`);
    assert.equal(module.doc, "");
    assert.equal(module.items[0]?.doc, "");
  });

  test("a blank line drops a doc and attributes", () => {
    const { items } = parseMasmModule(`
#! Orphaned.
@locals(1)

pub proc f
    nop
end
`);
    assert.equal(items[0]?.doc, "");
    assert.deepEqual(items[0]?.attributes, []);
  });

  test("a plain comment keeps the doc, code clears it", () => {
    const { items } = parseMasmModule(`
#! Kept.
# a note to maintainers
pub proc kept
    nop
end
#! Dropped.
push.1
pub proc dropped
    nop
end
`);
    assert.deepEqual(
      items.map(({ doc }) => doc),
      ["Kept.", ""],
    );
  });

  test("an attribute with a trailing comment", () => {
    const { items } = parseMasmModule(`
@locals(4) # four words of scratch space
proc helper
    nop
end
`);
    assert.deepEqual(items[0]?.attributes, ["@locals(4)"]);
    assert.equal(items[0]?.public, false);
  });

  test("a quoted name", () => {
    const { items } = parseMasmModule(`
pub proc "get count"()
    nop
end
`);
    assert.equal(items[0]?.name, '"get count"');
    assert.equal(items[0]?.signature, "()");
  });

  test("mod and pub mod", () => {
    const { modules } = parseMasmModule(`
pub mod account_id
mod note_internal
pub mod active_account
`);
    assert.deepEqual(modules, [
      { name: "account_id", public: true },
      { name: "note_internal", public: false },
      { name: "active_account", public: true },
    ]);
  });

  test("pub use on one line and over several, with as", () => {
    const { reexports, unparsed } = parseMasmModule(`
pub use {eq, eqz as is_zero} from miden::protocol_utils::account_id
pub use {
    get_id,
    GET_NONCE as NONCE,
}
    from self::account
pub use {shape_suffix}
    from ::miden::protocol_utils::account_id
`);
    assert.deepEqual(unparsed, []);
    assert.deepEqual(reexports, [
      {
        name: "eq",
        alias: "eq",
        from: "miden::protocol_utils::account_id",
        line: 2,
      },
      {
        name: "eqz",
        alias: "is_zero",
        from: "miden::protocol_utils::account_id",
        line: 2,
      },
      { name: "get_id", alias: "get_id", from: "self::account", line: 3 },
      { name: "GET_NONCE", alias: "NONCE", from: "self::account", line: 3 },
      {
        name: "shape_suffix",
        alias: "shape_suffix",
        from: "miden::protocol_utils::account_id",
        line: 8,
      },
    ]);
  });

  test("use in its three forms", () => {
    const { imports, unparsed } = parseMasmModule(`
use miden::core::word
use miden::standards::wallets::basic as basic_wallet
use {
    StorageSlotId,
    AccountId as Id,
} from miden::protocol::types
use counter_account
`);
    assert.deepEqual(unparsed, []);
    assert.deepEqual(imports, [
      { kind: "module", path: "miden::core::word", alias: "word", line: 2 },
      {
        kind: "module",
        path: "miden::standards::wallets::basic",
        alias: "basic_wallet",
        line: 3,
      },
      {
        kind: "item",
        path: "miden::protocol::types",
        name: "StorageSlotId",
        alias: "StorageSlotId",
        line: 4,
      },
      {
        kind: "item",
        path: "miden::protocol::types",
        name: "AccountId",
        alias: "Id",
        line: 4,
      },
      {
        kind: "module",
        path: "counter_account",
        alias: "counter_account",
        line: 8,
      },
    ]);
  });

  test("a use it doesn't know is reported", () => {
    const { imports, reexports, unparsed } = parseMasmModule(`
pub use miden::core::word::eq
use {a b} from miden::core::word
`);
    assert.deepEqual(imports, []);
    assert.deepEqual(reexports, []);
    assert.deepEqual(unparsed, [
      { text: "miden::core::word::eq", line: 2 },
      { text: "{a b} from miden::core::word", line: 3 },
    ]);
  });
});
