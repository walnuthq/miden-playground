// Checks that every name the editor offers from the MASM libraries
// (apps/web/lib/masm/library.json, `pnpm masm:sync` in apps/web) assembles
// with the api-compile the API reaches: the extraction never offers a module,
// procedure, constant or type the assembler refuses. Run it after
// `pnpm masm:sync`, on each SDK or api-compile bump
// (docs/claude/masm-highlighting.md).
//
// Per library, one account component that imports every public module
// (`use <path> as mN`) and `procref`s every procedure (`procref.mN::name
// dropw`), and imports every constant and type by name under a unique alias
// (`use {NAME as cN} from <path>`): the assembler checks imports even when
// they're unused. Compiled through a running API like check-templates.ts does
// (POST /scripts, PATCH /scripts/:id, DELETE /scripts/:id).
//
// The editor's snippets too (apps/web/lib/masm/snippets.ts): one more account
// component holds each, as inserted with its defaults.
//
//   node scripts/check-masm-library.ts
//
// API_URL defaults to the local API (http://localhost:3001). Exits with 1 when
// a library's component doesn't compile, printing the assembler's
// diagnostics. Not in CI: it needs api-compile.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { snippetsCheckSource } from "../../web/lib/masm/snippets.ts";
import { sourceFilePath } from "../lib/source-file.ts";

const API_URL = process.env.API_URL ?? "http://localhost:3001";

type LibraryModule = {
  path: string;
  items: { kind: "proc" | "const" | "type" | "enum"; name: string }[];
};

const library = JSON.parse(
  readFileSync(
    join(import.meta.dirname, "../../web/lib/masm/library.json"),
    "utf-8",
  ),
) as { sources: Record<string, string>; modules: LibraryModule[] };

type CreatedPackage = {
  id: string;
  dependencies: { id: string }[];
};

type CompiledPackage = {
  status: "draft" | "compiled" | "error";
  // The assembler's rendering of the build's diagnostics.
  stderr: string;
};

// This run's owner token: the API lets only a script's owner compile and
// delete it (lib/owner.ts).
const OWNER_TOKEN = crypto.randomUUID() + crypto.randomUUID();

const request = async <T>(path: string, init: RequestInit): Promise<T> => {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OWNER_TOKEN}`,
    },
  });
  if (!response.ok) {
    throw new Error(
      `${init.method} ${path}: ${response.status} ${await response.text()}`,
    );
  }
  return response.json() as Promise<T>;
};

// The account component that names everything `modules` declares.
const componentSource = (modules: LibraryModule[]) => {
  const imports: string[] = [];
  const procrefs: string[] = [];
  modules.forEach(({ path, items }, index) => {
    imports.push(`use ${path} as m${index}`);
    items.forEach(({ kind, name }, itemIndex) => {
      if (kind === "proc") {
        procrefs.push(`    procref.m${index}::${name} dropw`);
      } else {
        const prefix = kind === "const" ? "c" : "t";
        imports.push(
          `use {${name} as ${prefix}${index}_${itemIndex}} from ${path}`,
        );
      }
    });
  });
  return `${imports.join("\n")}

@account_procedure
pub proc check()
${procrefs.join("\n")}
end
`;
};

const counts = (modules: LibraryModule[]) => {
  const items = modules.flatMap(({ items }) => items);
  const of = (...kinds: string[]) =>
    items.filter(({ kind }) => kinds.includes(kind)).length;
  return `${modules.length} modules, ${of("proc")} procedures, ${of("const")} constants, ${of("type", "enum")} types`;
};

// Compiles one account component through the API; its diagnostics, or
// `undefined` when it builds.
const compile = async (name: string, source: string) => {
  const { package: created } = await request<{ package: CreatedPackage }>(
    "/scripts",
    {
      method: "POST",
      body: JSON.stringify({
        name,
        type: "account-component",
        example: "none",
      }),
    },
  );
  try {
    const { package: compiled } = await request<{ package: CompiledPackage }>(
      `/scripts/${created.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          files: { [sourceFilePath(name)]: source },
          dependencies: created.dependencies.map(({ id }) => id),
        }),
      },
    );
    return compiled.status === "compiled" ? undefined : compiled.stderr;
  } finally {
    await request(`/scripts/${created.id}`, { method: "DELETE" });
  }
};

const failures: string[] = [];
for (const namespace of Object.keys(library.sources)) {
  const modules = library.modules.filter(
    ({ path }) => path === namespace || path.startsWith(`${namespace}::`),
  );
  const label = `${namespace} (${counts(modules)})`;
  const stderr = await compile(
    `masm-verify-${namespace.split("::").at(-1)}`,
    componentSource(modules),
  );
  if (stderr === undefined) {
    console.info(`ok    ${label}`);
  } else {
    failures.push(namespace);
    console.error(`FAIL  ${label}\n${stderr}\n`);
  }
}

const snippetsError = await compile(
  "masm-verify-snippets",
  snippetsCheckSource(),
);
if (snippetsError === undefined) {
  console.info("ok    the editor's snippets");
} else {
  failures.push("snippets");
  console.error(`FAIL  the editor's snippets\n${snippetsError}\n`);
}

if (failures.length > 0) {
  console.error(
    `${failures.join(", ")} don't assemble: library.json or the snippets offer what api-compile refuses.`,
  );
  process.exit(1);
}
console.info(
  "Every module, procedure, constant and type of library.json, and every snippet, assembles.",
);
