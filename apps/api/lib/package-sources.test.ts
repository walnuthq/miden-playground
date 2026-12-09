import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { HttpError } from "./errors.ts";
import { resolvePackageSources } from "./package-sources.ts";

const manifest = ({
  name,
  kind = "note",
  dependencies = [],
}: {
  name?: string;
  kind?: string;
  dependencies?: string[];
}) =>
  [
    name === undefined ? "[package]" : `[package]\nname = "${name}"`,
    `[lib]\nkind = "${kind}"`,
    `[dependencies]\nmiden-core = "*"\nmiden-protocol = "*"\nmiden-standards = "*"`,
    ...dependencies.map(
      (dependency) => `${dependency} = { path = "../${dependency}" }`,
    ),
  ].join("\n");

const source = (
  midenProjectToml: string,
  masm = "@note_script\npub proc main()\n    nop\nend\n",
) => ({ midenProjectToml, masm });

describe("resolvePackageSources", () => {
  test("orders dependencies first and resolves their names", () => {
    const result = resolvePackageSources({
      "note-a": source(
        manifest({ name: "note-a", dependencies: ["account-b"] }),
      ),
      "account-b": source(manifest({ name: "account-b", kind: "account" })),
    });
    assert.deepEqual(
      result.map(({ name }) => name),
      ["account-b", "note-a"],
    );
    assert.deepEqual(result[1]?.dependencies, ["account-b"]);
    assert.equal(result[0]?.type, "account-component");
  });
  test("an account component with an @auth_script procedure is an authentication component", () => {
    // What the API's own manifest says of one (lib/toml.ts): the kind the
    // assembler knows, so an exported script comes back with its type.
    const auth =
      "# never @auth_script in a comment\n    @auth_script\npub proc auth(auth_args: word)\n    dropw\nend\n";
    const [exported, commented, declared] = resolvePackageSources({
      exported: source(
        manifest({ name: "exported", kind: "account-component" }),
        auth,
      ),
      commented: source(
        manifest({ name: "commented", kind: "account-component" }),
        "# @auth_script\n@account_procedure\npub proc get()\n    nop\nend\n",
      ),
      declared: source(
        manifest({ name: "declared", kind: "authentication-component" }),
        auth,
      ),
    });
    assert.equal(exported?.type, "authentication-component");
    assert.equal(commented?.type, "account-component");
    assert.equal(declared?.type, "authentication-component");
  });
  test("ignores the built-in libraries", () => {
    const [pkg] = resolvePackageSources({
      "note-a": source(manifest({ name: "note-a" })),
    });
    assert.deepEqual(pkg?.dependencies, []);
  });
  test("tx-script resolves to transaction-script", () => {
    const [pkg] = resolvePackageSources({
      s: source(manifest({ name: "tx-s", kind: "tx-script" })),
    });
    assert.equal(pkg?.type, "transaction-script");
  });
  test("invalid TOML throws", () => {
    assert.throws(
      () => resolvePackageSources({ a: source("= not toml [") }),
      /invalid miden-project.toml/,
    );
  });
  test("missing name throws", () => {
    assert.throws(
      () => resolvePackageSources({ a: source(manifest({})) }),
      /has no \[package\] name/,
    );
  });
  test("unknown kind throws", () => {
    assert.throws(
      () =>
        resolvePackageSources({
          a: source(manifest({ name: "pkg-a", kind: "nope" })),
        }),
      /has no valid \[lib\] kind/,
    );
  });
  test("empty source throws", () => {
    assert.throws(
      () =>
        resolvePackageSources({ a: source(manifest({ name: "pkg-a" }), "") }),
      /MASM source is missing or empty/,
    );
  });
  test("keeps the source", () => {
    const [pkg] = resolvePackageSources({
      a: source(manifest({ name: "pkg-a" }), "SOURCE"),
    });
    assert.equal(pkg?.masm, "SOURCE");
  });
  test("duplicate names throw", () => {
    assert.throws(
      () =>
        resolvePackageSources({
          a: source(manifest({ name: "same" })),
          b: source(manifest({ name: "same" })),
        }),
      /are both named/,
    );
  });
  test("missing path dependency throws", () => {
    assert.throws(
      () =>
        resolvePackageSources({
          a: source(manifest({ name: "pkg-a", dependencies: ["ghost"] })),
        }),
      /isn't in the imported folder/,
    );
  });
  test("a cycle returns both packages", () => {
    const result = resolvePackageSources({
      a: source(manifest({ name: "pkg-a", dependencies: ["b"] })),
      b: source(manifest({ name: "pkg-b", dependencies: ["a"] })),
    });
    assert.deepEqual(result.map(({ name }) => name).sort(), ["pkg-a", "pkg-b"]);
  });
  test("rejects an invalid package name with a 400", () => {
    const run = () =>
      resolvePackageSources({
        evil: source(manifest({ name: "../evil" })),
      });
    assert.throws(run, /isn't a valid package name/);
    assert.throws(
      run,
      (error) => error instanceof HttpError && error.status === 400,
    );
  });
});
