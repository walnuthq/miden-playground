import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProcedureAttribute, Signature } from "@/lib/types/script";
import { hasAttribute, isInterfaceProcedure } from "./procedure-attributes.ts";

const signature = (abi: number): Signature => ({
  abi,
  params: ["Felt"],
  results: ["Felt"],
});

const marked = (attrs: ProcedureAttribute[], abi: number | null = 3) => ({
  signature: abi === null ? null : signature(abi),
  attributes: { attrs },
});

describe("isInterfaceProcedure", () => {
  it("keeps the procedures an account has, by attribute", () => {
    // As api-compile prints them (miden-assembly 0.36.5).
    const accountProcedure = { Marker: "account_procedure" };
    // `@account_procedure pub proc a(x: felt) -> felt`
    assert.equal(isInterfaceProcedure(marked([accountProcedure])), true);
    // `@account_procedure pub proc b`
    assert.equal(isInterfaceProcedure(marked([accountProcedure], null)), true);
    // `pub proc c(x: felt) -> felt`: a helper no account has.
    assert.equal(isInterfaceProcedure(marked([], 0)), false);
    // `pub proc d`
    assert.equal(isInterfaceProcedure(marked([], null)), false);
    // `@auth_script pub proc auth`
    assert.equal(
      isInterfaceProcedure(marked([{ Marker: "auth_script" }], null)),
      true,
    );
    assert.equal(isInterfaceProcedure(marked([{ Marker: "inline" }])), false);
  });

  it("keeps a script's entry without a signature", () => {
    for (const Marker of ["note_script", "transaction_script"]) {
      assert.equal(isInterfaceProcedure(marked([{ Marker }], null)), true);
    }
  });

  it("falls back on the calling convention without attributes", () => {
    assert.equal(isInterfaceProcedure({ signature: signature(3) }), true);
    assert.equal(isInterfaceProcedure({ signature: signature(0) }), false);
    assert.equal(isInterfaceProcedure({ signature: null }), false);
  });
});

describe("hasAttribute", () => {
  it("matches the name in every form", () => {
    for (const attribute of [
      { Marker: "note_script" },
      { List: { name: "note_script", items: [] } },
      { KeyValue: { name: "note_script", items: {} } },
    ]) {
      assert.equal(hasAttribute(marked([attribute]), ["note_script"]), true);
    }
    assert.equal(hasAttribute({}, ["note_script"]), false);
  });
});
