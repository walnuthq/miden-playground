import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzedExports } from "./package-exports.ts";
import type {
  Manifest,
  ManifestExport,
  ProcedureAttribute,
  ProcedureExport,
} from "./types.ts";

const DEPOSIT = "::bank_account::deposit";
const INITIALIZE = "::bank_account::initialize";

const ACCOUNT_PROCEDURE: ProcedureAttribute = { Marker: "account_procedure" };

const procedure = (path: string, abi = 3): { Procedure: ProcedureExport } => ({
  Procedure: {
    path,
    digest: "0x00",
    signature: { abi, params: [], results: [] },
    attributes: { attrs: abi === 3 ? [ACCOUNT_PROCEDURE] : [] },
  },
});

const signature = { abi: 3, params: ["Felt"], results: ["Felt"] };

const paths = (manifestExports: ManifestExport[]) =>
  analyzedExports(
    { exports: manifestExports, dependencies: [] },
    { readOnly: {} },
  ).map(({ Procedure: { path } }) => path);

const manifest: Manifest = {
  exports: [procedure(DEPOSIT), procedure(INITIALIZE), procedure("init", 0)],
  dependencies: [],
};

const parameters = [
  { name: "depositor", type: "AccountId" },
  { name: "deposit_asset", type: "Asset" },
];

describe("analyzedExports", () => {
  it("stores the analysis with each Component Model export", () => {
    const exports = analyzedExports(manifest, {
      readOnly: { [DEPOSIT]: false, [INITIALIZE]: null },
      callsForeign: { [DEPOSIT]: false },
      parameters: { [DEPOSIT]: parameters, [INITIALIZE]: [] },
    });
    assert.deepEqual(
      exports.map(({ Procedure: { path } }) => path),
      [DEPOSIT, INITIALIZE],
    );
    const [deposit, initialize] = exports.map(({ Procedure }) => Procedure);
    assert.equal(deposit?.readOnly, false);
    assert.equal(deposit?.callsForeign, false);
    assert.deepEqual(deposit?.parameters, parameters);
    assert.equal(initialize?.readOnly, null);
    assert.equal(initialize?.callsForeign, undefined);
    assert.deepEqual(initialize?.parameters, []);
  });

  it("leaves out the names api-compile didn't report", () => {
    // An older api-compile, or an export without names.
    for (const parametersByPath of [undefined, {}]) {
      const [deposit] = analyzedExports(manifest, {
        readOnly: {},
        parameters: parametersByPath,
      });
      assert.equal(deposit && "parameters" in deposit.Procedure, false);
    }
  });

  it("keeps a procedure that declares no signature, as untyped", () => {
    // `pub proc add`, its stack effect in a comment: a null signature in the
    // manifest.
    const ADD = "::counter::add";
    const [add] = analyzedExports(
      {
        exports: [
          {
            Procedure: {
              path: ADD,
              digest: "0x00",
              signature: null,
              attributes: { attrs: [ACCOUNT_PROCEDURE] },
            },
          },
        ],
        dependencies: [],
      },
      { readOnly: { [ADD]: false }, callsForeign: { [ADD]: false } },
    );
    assert.deepEqual(add?.Procedure.signature, {
      abi: 3,
      params: [],
      results: [],
    });
    assert.equal(add?.Procedure.untyped, true);
    assert.equal(add?.Procedure.readOnly, false);
    // A procedure with a signature isn't marked.
    const [deposit] = analyzedExports(manifest, { readOnly: {} });
    assert.equal(deposit && "untyped" in deposit.Procedure, false);
  });

  it("leaves out a type the source exports", () => {
    // `pub type Pair = struct { first: felt, second: felt }`, as api-compile
    // answers it.
    const exports = analyzedExports(
      {
        exports: [
          {
            Type: {
              path: "::probe::Pair",
              ty: { Struct: { name: "Pair", size: 8, fields: [] } },
            },
          },
          procedure(DEPOSIT),
        ],
        dependencies: [],
      },
      { readOnly: {} },
    );
    assert.deepEqual(
      exports.map(({ Procedure: { path } }) => path),
      [DEPOSIT],
    );
  });

  it("keeps the procedures an account has, by attribute", () => {
    // As api-compile prints them (miden-assembly 0.36.5): a marked
    // procedure gets abi 3 when it declares a signature, an unmarked one 0,
    // and one that declares none a null signature.
    const exportOf = (
      path: string,
      procedureSignature: ProcedureExport["signature"],
      attrs: ProcedureAttribute[],
    ) => ({
      Procedure: {
        path,
        digest: "0x00",
        signature: procedureSignature,
        attributes: { attrs },
      },
    });
    assert.deepEqual(
      paths([
        // `@account_procedure pub proc a(x: felt) -> felt`
        exportOf("::c::a", signature, [ACCOUNT_PROCEDURE]),
        // `@account_procedure pub proc b`
        exportOf("::c::b", null, [ACCOUNT_PROCEDURE]),
        // `pub proc c(x: felt) -> felt`: a helper no account has.
        exportOf("::c::c", { ...signature, abi: 0 }, []),
        // `pub proc d`: another one.
        exportOf("::c::d", null, []),
        // `@auth_script pub proc auth`
        exportOf("::c::auth", null, [{ Marker: "auth_script" }]),
        // The attribute in its other forms.
        exportOf("::c::e", null, [
          { List: { name: "account_procedure", items: [] } },
        ]),
        exportOf("::c::f", null, [
          { KeyValue: { name: "account_procedure", items: {} } },
        ]),
        // Another attribute doesn't make an account procedure.
        exportOf("::c::g", signature, [{ Marker: "inline" }]),
      ]),
      ["::c::a", "::c::b", "::c::auth", "::c::e", "::c::f"],
    );
  });

  it("keeps a script's entry without a signature", () => {
    for (const marker of ["note_script", "transaction_script"]) {
      const [entry] = analyzedExports(
        {
          exports: [
            {
              Procedure: {
                path: "::script::main",
                digest: "0x00",
                signature: null,
                attributes: { attrs: [{ Marker: marker }] },
              },
            },
            {
              Procedure: {
                path: "::script::helper",
                digest: "0x00",
                signature: null,
                attributes: { attrs: [] },
              },
            },
          ],
          dependencies: [],
        },
        { readOnly: {} },
      );
      assert.equal(entry?.Procedure.path, "::script::main");
      assert.equal(entry?.Procedure.untyped, true);
    }
  });

  it("falls back on the calling convention without attributes", () => {
    // A manifest an api-compile older than the attributes printed.
    const unmarked = (
      path: string,
      procedureSignature: ProcedureExport["signature"],
    ) => ({
      Procedure: { path, digest: "0x00", signature: procedureSignature },
    });
    assert.deepEqual(
      paths([
        unmarked("::c::a", signature),
        unmarked("::c::c", { ...signature, abi: 0 }),
        unmarked("::c::d", null),
      ]),
      ["::c::a"],
    );
  });
});
