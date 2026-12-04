import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import {
  checkLibrary,
  extractLibrary,
  type LibraryModule,
  type MasmLibrary,
  parseManifest,
  type ReadSource,
} from "./library.ts";
import { parseMasmModule } from "./module.ts";

const manifest = (namespace: string, path: string) => `[package]
name = "x"
version = "0.17.2"

[lib]
namespace = "${namespace}"
path      = "${path}"

[dependencies]
`;

const libraries: MasmLibrary[] = [
  {
    namespace: "test::lib",
    repository: "org/lib",
    manifest: "lib/miden-project.toml",
    root: "lib/src/mod.masm",
    internal: false,
  },
  {
    namespace: "test::utils",
    repository: "org/lib",
    manifest: "utils/miden-project.toml",
    root: "utils/mod.masm",
    internal: true,
  },
];

// A three-module public library (a private module among them) and an
// internal one, with a chained re-export through both.
const files: Record<string, string> = {
  "lib/miden-project.toml": manifest("test::lib", "src/mod.masm"),
  "lib/src/mod.masm": `#! The test library.

pub mod account
pub mod wallets
mod internal
`,
  "lib/src/account.masm": `use test::lib::internal

#! Gets the ID.
#!
#! Inputs:  []
#! Outputs: [id]
pub proc get_id() -> felt
    exec.internal::helper
end

# Re-exported from the internal library.
pub use {eq, eqz as is_zero} from test::utils::id

proc private_helper
    nop
end

pub const MAX = 4
`,
  // `<name>/mod.masm`, not `<name>.masm`.
  "lib/src/wallets/mod.masm": `pub mod basic
pub use {receive} from self::basic
`,
  "lib/src/wallets/basic.masm": `#! Receives an asset.
@account_procedure
pub proc receive(asset: word)
    nop
end
`,
  "lib/src/internal.masm": `#! A helper.
pub proc helper
    nop
end
`,
  "utils/miden-project.toml": manifest("test::utils", "mod.masm"),
  "utils/mod.masm": `pub mod id
pub mod chain
`,
  // A re-export of a re-export.
  "utils/id.masm": `pub use {eq} from test::utils::chain
#! Whether it's zero.
pub proc eqz
    nop
end
`,
  "utils/chain.masm": `#! Whether two IDs are equal.
pub proc eq(a: felt, b: felt) -> i1
    nop
end
`,
};

const reader =
  (tree: Record<string, string>): ReadSource =>
  async (_library, path) =>
    tree[path];

describe("parseManifest", () => {
  test("reads [lib]", () => {
    assert.deepEqual(parseManifest(manifest("miden::core", "mod.masm")), {
      namespace: "miden::core",
      path: "mod.masm",
    });
    assert.deepEqual(parseManifest("[package]\nname = 'x'\n"), {
      namespace: undefined,
      path: undefined,
    });
  });
});

describe("extractLibrary", () => {
  test("public modules of public libraries, with re-exports resolved", async () => {
    const { modules, problems } = await extractLibrary(
      reader(files),
      libraries,
    );
    assert.deepEqual(problems, []);
    assert.deepEqual(modules, [
      {
        path: "test::lib",
        file: "lib/src/mod.masm",
        doc: "The test library.",
        items: [],
      },
      {
        path: "test::lib::account",
        file: "lib/src/account.masm",
        doc: "",
        items: [
          {
            kind: "proc",
            name: "get_id",
            signature: "() -> felt",
            attributes: [],
            doc: "Gets the ID.\n\nInputs:  []\nOutputs: [id]",
            line: 7,
          },
          {
            kind: "proc",
            name: "eq",
            signature: "(a: felt, b: felt) -> i1",
            attributes: [],
            doc: "Whether two IDs are equal.",
            file: "utils/chain.masm",
            line: 2,
          },
          {
            kind: "proc",
            name: "is_zero",
            signature: "",
            attributes: [],
            doc: "Whether it's zero.",
            file: "utils/id.masm",
            line: 3,
          },
          {
            kind: "const",
            name: "MAX",
            signature: "= 4",
            attributes: [],
            doc: "",
            line: 18,
          },
        ],
      },
      {
        path: "test::lib::wallets",
        file: "lib/src/wallets/mod.masm",
        doc: "",
        items: [
          {
            kind: "proc",
            name: "receive",
            signature: "(asset: word)",
            attributes: ["@account_procedure"],
            doc: "Receives an asset.",
            file: "lib/src/wallets/basic.masm",
            line: 3,
          },
        ],
      },
      {
        path: "test::lib::wallets::basic",
        file: "lib/src/wallets/basic.masm",
        doc: "",
        items: [
          {
            kind: "proc",
            name: "receive",
            signature: "(asset: word)",
            attributes: ["@account_procedure"],
            doc: "Receives an asset.",
            line: 3,
          },
        ],
      },
    ]);
  });

  test("reports what it can't follow", async () => {
    const { problems } = await extractLibrary(
      reader({
        ...files,
        "utils/miden-project.toml": manifest("test::other", "src/mod.masm"),
        "lib/src/mod.masm": `pub mod account
pub mod missing
pub use {nope} from self::account
pub use test::lib::account::get_id
`,
      }),
      libraries,
    );
    assert.deepEqual(problems.toSorted(), [
      "org/lib: lib/src/mod.masm:3: `pub use` of nope from self::account doesn't resolve",
      "org/lib: lib/src/mod.masm:4: unparsed `use`: test::lib::account::get_id",
      "org/lib: module test::lib::missing not found at lib/src/missing.masm or lib/src/missing/mod.masm",
      "org/lib: utils/miden-project.toml has its root at src/mod.masm, not utils/mod.masm",
      "org/lib: utils/miden-project.toml names the namespace test::other, not test::utils",
    ]);
  });
});

describe("checkLibrary", () => {
  const procedures = (count: number): LibraryModule => ({
    path: "test::lib::account",
    file: "lib/src/account.masm",
    doc: "",
    items: Array.from({ length: count }, (_, index) => ({
      kind: "proc" as const,
      name: `p${index}`,
      signature: "",
      attributes: [],
      doc: index === 0 ? "Documented." : "",
      line: index + 1,
    })),
  });

  test("passes a complete library", () => {
    checkLibrary({ modules: [procedures(100)], problems: [] }, libraries, [
      "test::lib::account::p0",
    ]);
  });

  test("fails on problems, few procedures, a missing or undocumented item", () => {
    assert.throws(
      () =>
        checkLibrary(
          { modules: [procedures(99)], problems: ["a file is missing"] },
          libraries,
          [
            "test::lib::account::p0",
            "test::lib::account::p1",
            "test::lib::x::y",
          ],
        ),
      (error: Error) =>
        [
          "a file is missing",
          "test::lib has 99 procedures, fewer than 100",
          "test::lib::account::p1 is missing, or has no doc comment",
          "test::lib::x::y is missing, or has no doc comment",
        ].every((line) => error.message.includes(line)) &&
        !error.message.includes("test::utils has"),
    );
  });
});

// The playground's own MASM against the shipped library.json: catches a
// version pin left behind after an SDK bump (a renamed module or procedure).
describe("library.json", () => {
  const library = JSON.parse(
    readFileSync(join(import.meta.dirname, "library.json"), "utf-8"),
  ) as { modules: LibraryModule[] };
  const byPath = new Map(
    library.modules.map((module) => [module.path, module]),
  );
  const templates = join(import.meta.dirname, "../../../api/templates");
  const sources = readdirSync(templates)
    .filter((file) => file.endsWith(".masm"))
    .map((file) => ({
      file,
      source: readFileSync(join(templates, file), "utf-8"),
    }));

  test("reads the templates", () => {
    assert.ok(sources.length >= 10);
  });

  for (const { file, source } of sources) {
    test(`${file} imports and calls what the libraries have`, () => {
      const { imports, unparsed } = parseMasmModule(source);
      assert.deepEqual(unparsed, []);
      const libraryImports = imports.filter(({ path }) =>
        path.startsWith("miden::"),
      );
      for (const entry of libraryImports) {
        const module = byPath.get(entry.path);
        assert.ok(module, `${file}:${entry.line}: no module ${entry.path}`);
        if (entry.kind === "item") {
          assert.ok(
            module.items.some(({ name }) => name === entry.name),
            `${file}:${entry.line}: ${entry.path} has no ${entry.name}`,
          );
        }
      }
      const aliases = new Map(
        libraryImports.flatMap((entry) =>
          entry.kind === "module" ? [[entry.alias, entry.path] as const] : [],
        ),
      );
      for (const [, alias, name] of source.matchAll(
        /\b(?:exec|call|procref)\.([\w$]+)::("[^"]+"|[\w$]+)/g,
      )) {
        const path = aliases.get(alias as string);
        if (path) {
          assert.ok(
            byPath
              .get(path)
              ?.items.some(
                (item) => item.kind === "proc" && item.name === name,
              ),
            `${file}: ${path} has no procedure ${name}`,
          );
        }
      }
    });
  }

  test("the templates call into the libraries", () => {
    assert.ok(
      sources.some(({ source }) => /exec\.active_account::/.test(source)),
    );
  });
});
