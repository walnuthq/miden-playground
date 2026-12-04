import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { completionContext, pathAt, tokenAt } from "./context.ts";

describe("completionContext", () => {
  test("a module path after use", () => {
    assert.deepEqual(completionContext("use "), {
      kind: "modulePath",
      parent: [],
      partial: "",
    });
    assert.deepEqual(completionContext("use miden::"), {
      kind: "modulePath",
      parent: ["miden"],
      partial: "",
    });
    assert.deepEqual(completionContext("pub use miden::protocol::act"), {
      kind: "modulePath",
      parent: ["miden", "protocol"],
      partial: "act",
    });
    assert.deepEqual(completionContext("use ::miden::co"), {
      kind: "modulePath",
      parent: ["miden"],
      partial: "co",
    });
  });

  test("a module path after from", () => {
    assert.deepEqual(
      completionContext("use {StorageSlotId} from miden::protocol::"),
      {
        kind: "modulePath",
        parent: ["miden", "protocol"],
        partial: "",
      },
    );
  });

  test("names in use { … } with a from later on the line", () => {
    assert.deepEqual(
      completionContext("use {AccountId, Sto", "} from miden::protocol::types"),
      { kind: "useItems", path: "miden::protocol::types", partial: "Sto" },
    );
    assert.deepEqual(completionContext("use {", ""), { kind: "none" });
  });

  test("after exec., call. and procref.", () => {
    for (const instruction of ["exec", "call", "procref"]) {
      assert.deepEqual(completionContext(`    ${instruction}.`), {
        kind: "invocation",
        partial: "",
      });
    }
    assert.deepEqual(completionContext("exec.act"), {
      kind: "invocation",
      partial: "act",
    });
  });

  test("after exec.alias::", () => {
    assert.deepEqual(completionContext("    exec.active_account::"), {
      kind: "member",
      alias: "active_account",
      partial: "",
    });
    assert.deepEqual(completionContext("    call.counter_account::get_"), {
      kind: "member",
      alias: "counter_account",
      partial: "get_",
    });
  });

  test("after other instructions on the line", () => {
    assert.deepEqual(completionContext("    push.1 exec.foo::"), {
      kind: "member",
      alias: "foo",
      partial: "",
    });
    assert.deepEqual(completionContext("exec.a::b drop exec."), {
      kind: "invocation",
      partial: "",
    });
  });

  test("an absolute path", () => {
    assert.deepEqual(completionContext("exec.::"), {
      kind: "absolute",
      parent: [],
      partial: "",
    });
    assert.deepEqual(
      completionContext("exec.::miden::protocol::active_account::get"),
      {
        kind: "absolute",
        parent: ["miden", "protocol", "active_account"],
        partial: "get",
      },
    );
  });

  test("a quoted name in the path", () => {
    assert.deepEqual(completionContext('exec.::"miden:counter"::'), {
      kind: "absolute",
      parent: ['"miden:counter"'],
      partial: "",
    });
  });

  test("constants after push.", () => {
    assert.deepEqual(completionContext("    push."), {
      kind: "constant",
      partial: "",
    });
    assert.deepEqual(completionContext("    push.COUNT"), {
      kind: "constant",
      partial: "COUNT",
    });
    assert.deepEqual(completionContext("    push.1"), { kind: "none" });
  });

  test("attributes after @ at a line's start", () => {
    assert.deepEqual(completionContext("@"), {
      kind: "attribute",
      partial: "@",
    });
    assert.deepEqual(completionContext("@acc"), {
      kind: "attribute",
      partial: "@acc",
    });
    assert.deepEqual(completionContext("    push.1 @"), { kind: "none" });
  });

  test("instructions where an instruction goes", () => {
    assert.deepEqual(completionContext("    dro"), {
      kind: "instruction",
      partial: "dro",
    });
    assert.deepEqual(completionContext("    push.1 swap mo"), {
      kind: "instruction",
      partial: "mo",
    });
    assert.deepEqual(completionContext("        adv.push_"), {
      kind: "instruction",
      partial: "adv.push_",
    });
    assert.deepEqual(completionContext("    if.tr"), {
      kind: "instruction",
      partial: "if.tr",
    });
    // Declarations, constants, values and paths aren't instructions.
    assert.deepEqual(completionContext("pub pro"), { kind: "none" });
    assert.deepEqual(completionContext("    pub proc fo"), { kind: "none" });
    assert.deepEqual(completionContext("    assert.err=ER"), { kind: "none" });
    assert.deepEqual(completionContext("    push.COUNT_KEY dro"), {
      kind: "instruction",
      partial: "dro",
    });
  });

  test("declarations at an unindented line's start", () => {
    assert.deepEqual(completionContext("pro"), {
      kind: "declaration",
      partial: "pro",
    });
    assert.deepEqual(completionContext("c"), {
      kind: "declaration",
      partial: "c",
    });
    assert.deepEqual(completionContext("pub pro"), { kind: "none" });
    assert.deepEqual(completionContext("MAX"), { kind: "none" });
  });

  test("nothing in comments, strings, syscalls, or elsewhere", () => {
    assert.deepEqual(completionContext("# exec."), { kind: "none" });
    assert.deepEqual(completionContext("    drop # use exec.foo::"), {
      kind: "none",
    });
    assert.deepEqual(completionContext('    assert.err="exec.'), {
      kind: "none",
    });
    assert.deepEqual(completionContext("    syscall."), { kind: "none" });
    assert.deepEqual(completionContext("    exec.a::b::"), { kind: "none" });
    assert.deepEqual(completionContext("    exec.foo:"), { kind: "none" });
  });
});

describe("pathAt", () => {
  const line = "    exec.basic_wallet::move_note_assets_to_account";

  test("each segment of an invocation", () => {
    assert.deepEqual(pathAt(line, 12), {
      segments: ["basic_wallet", "move_note_assets_to_account"],
      index: 0,
      absolute: false,
      context: "invocation",
      startColumn: 10,
      endColumn: 22,
    });
    assert.equal(pathAt(line, 30)?.index, 1);
    assert.equal(pathAt(line, 30)?.startColumn, 24);
    // At the end of the line.
    assert.equal(pathAt(line, line.length + 1)?.index, 1);
  });

  test("a use line's segments", () => {
    const use = "use miden::protocol::active_account as account";
    assert.deepEqual(pathAt(use, 6), {
      segments: ["miden", "protocol", "active_account"],
      index: 0,
      absolute: false,
      context: "use",
      startColumn: 5,
      endColumn: 10,
    });
    assert.equal(pathAt(use, 25)?.index, 2);
    assert.equal(pathAt(use, 2), undefined);
    assert.equal(pathAt(use, 43), undefined);
  });

  test("a name in use { … } from", () => {
    const use =
      "use {AccountId, StorageSlotId as Slot} from miden::protocol::types";
    assert.deepEqual(pathAt(use, 20), {
      segments: ["StorageSlotId"],
      index: 0,
      absolute: false,
      context: "useItem",
      from: "miden::protocol::types",
      startColumn: 17,
      endColumn: 30,
    });
    assert.equal(pathAt(use, 55)?.context, "use");
  });

  test("an absolute path", () => {
    const absolute = "exec.::miden::protocol::active_account::get_id";
    const at = pathAt(absolute, 45);
    assert.deepEqual(at?.segments, [
      "miden",
      "protocol",
      "active_account",
      "get_id",
    ]);
    assert.equal(at?.index, 3);
    assert.equal(at?.absolute, true);
  });

  test("a bare name, a quoted one", () => {
    assert.equal(pathAt("    push.MAX_COUNT", 12)?.context, "other");
    assert.deepEqual(pathAt('    exec."get count"', 14)?.segments, [
      '"get count"',
    ]);
  });

  test("nothing in a comment, a string or on a number", () => {
    assert.equal(pathAt("    drop # exec.foo::bar", 22), undefined);
    assert.equal(pathAt('    assert.err="exec.foo"', 22), undefined);
    assert.equal(pathAt("    push.42", 11), undefined);
  });
});

describe("tokenAt", () => {
  test("an instruction with its immediates", () => {
    assert.deepEqual(tokenAt("    dup.3 swap", 6), {
      text: "dup.3",
      startColumn: 5,
      endColumn: 10,
    });
    assert.equal(tokenAt("    adv.push_mapval", 14)?.text, "adv.push_mapval");
    assert.equal(tokenAt("    u32assert.err=ERR_X", 8)?.text, "u32assert.err");
    assert.equal(tokenAt("    swap", 9)?.text, "swap");
  });

  test("not a path's segment, a comment or a string", () => {
    assert.equal(tokenAt("    exec.foo::bar", 15), undefined);
    assert.equal(tokenAt("    exec.foo::bar", 12), undefined);
    assert.equal(tokenAt("    drop # swap", 13), undefined);
    assert.equal(tokenAt('    assert.err="swap it"', 18), undefined);
  });
});
