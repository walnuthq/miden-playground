// Regenerates lib/masm/library.json (the public procedures, constants and
// types of `miden::core`, `miden::protocol` and `miden::standards`, with their
// doc comments, for the editor's completions and hover docs) from the
// libraries' sources, at the tags of scripts/masm-versions.ts. Run it after
// bumping the SDK or api-compile's assembler (docs/claude/upgrading-miden.md).
//
//   node scripts/sync-masm-library.ts                          # rewrites the file
//   node scripts/sync-masm-library.ts --check                  # exits with 1 on drift
//   node scripts/sync-masm-library.ts --vm-ref v0.37.0         # another miden-vm ref
//   node scripts/sync-masm-library.ts --protocol-ref v0.20.0   # another protocol ref
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  checkLibrary,
  extractLibrary,
  libraryCounts,
  MASM_LIBRARIES,
  MIDEN_PROTOCOL_REPO,
} from "../lib/masm/library.ts";
import { MIDEN_VM_REPO } from "../lib/masm/vocabulary.ts";
import {
  MIDEN_ASSEMBLY_VERSION,
  MIDEN_PROTOCOL_VERSION,
} from "./masm-versions.ts";

const LIBRARY = join(import.meta.dirname, "../lib/masm/library.json");

// Requests in flight at a time.
const CONCURRENCY = 8;

const { values } = parseArgs({
  options: {
    check: { type: "boolean" },
    "vm-ref": { type: "string" },
    "protocol-ref": { type: "string" },
  },
});

const refs: Record<string, string> = {
  [MIDEN_VM_REPO]: values["vm-ref"] ?? `v${MIDEN_ASSEMBLY_VERSION}`,
  [MIDEN_PROTOCOL_REPO]: values["protocol-ref"] ?? `v${MIDEN_PROTOCOL_VERSION}`,
};

let inFlight = 0;
const waiting: (() => void)[] = [];
const limited = async <T>(task: () => Promise<T>) => {
  if (inFlight >= CONCURRENCY) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  inFlight += 1;
  try {
    return await task();
  } finally {
    inFlight -= 1;
    waiting.shift()?.();
  }
};

// A file's text, `undefined` on a 404 (the sync then tries the module's other
// location, or reports it missing). A renamed repository 404s too: the
// problem names the path.
const extracted = await extractLibrary((library, path) =>
  limited(async () => {
    const url = `https://raw.githubusercontent.com/${library.repository}/${refs[library.repository]}/${path}`;
    const response = await fetch(url);
    if (response.status === 404) {
      return undefined;
    }
    if (!response.ok) {
      throw new Error(`GET ${url} answered ${response.status}`);
    }
    return response.text();
  }),
);
checkLibrary(extracted);

const sourceLabel = Object.entries(refs)
  .map(([repository, ref]) => `${repository} ${ref}`)
  .join(", ");

const content = `${JSON.stringify(
  {
    generatedBy: "pnpm masm:sync (scripts/sync-masm-library.ts)",
    sources: Object.fromEntries(
      MASM_LIBRARIES.filter(({ internal }) => !internal).map(
        ({ namespace, repository }) => [
          namespace,
          `https://github.com/${repository}/tree/${refs[repository]}`,
        ],
      ),
    ),
    modules: extracted.modules,
  },
  null,
  2,
)}\n`;

if (values.check) {
  const current = await readFile(LIBRARY, "utf-8").catch(() => "");
  if (current !== content) {
    console.error(
      `lib/masm/library.json is out of date with ${sourceLabel}: run \`pnpm masm:sync\` in apps/web.`,
    );
    process.exit(1);
  }
  console.log(`lib/masm/library.json matches ${sourceLabel}.`);
} else {
  await writeFile(LIBRARY, content);
  const counts = Object.entries(libraryCounts(extracted.modules))
    .map(
      ([namespace, { procedures, constants, types }]) =>
        `${namespace} ${procedures} procedures, ${constants} constants, ${types} types`,
    )
    .join("; ");
  console.log(
    `Wrote lib/masm/library.json from ${sourceLabel}: ${extracted.modules.length} modules; ${counts}.`,
  );
}
