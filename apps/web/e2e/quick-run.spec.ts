import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";
import { expect } from "@playwright/test";
import { test } from "./mock-chain-start";

// The quick run (./quick.ts) against the full one, as Playwright lists them.

type Suite = {
  suites?: Suite[];
  specs?: {
    title: string;
    file: string;
    line: number;
    tests: { projectName: string }[];
  }[];
};

type Listed = { name: string; file: string; line: number };

const webDir = path.resolve(import.meta.dirname, "..");
const playwrightCli = createRequire(import.meta.url).resolve(
  "@playwright/test/cli",
);

const listTests = async (quick: boolean): Promise<Listed[]> => {
  // Without the variables of the run this test is part of: its own selection,
  // and the file its JSON report goes to.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => name !== "E2E_QUICK" && !name.startsWith("PLAYWRIGHT_JSON"),
    ),
  );
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [playwrightCli, "test", "--list", "--reporter=json"],
    {
      cwd: webDir,
      env: quick ? { ...env, E2E_QUICK: "1" } : env,
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const listed: Listed[] = [];
  const collect = ({ suites = [], specs = [] }: Suite) => {
    suites.forEach(collect);
    for (const { title, file, line, tests } of specs) {
      for (const { projectName } of tests) {
        listed.push({
          name: `[${projectName}] ${file}:${line} ${title}`,
          file,
          line,
        });
      }
    }
  };
  collect(JSON.parse(stdout) as Suite);
  return listed;
};

// The module a test's `test` comes from, read in its spec's source rather than
// asked of quick.ts, which this checks: the name called on the test's line, and
// the import that name has.
const startOf = async ({ name, file, line }: Listed) => {
  const source = await readFile(path.join(import.meta.dirname, file), "utf8");
  const called = source.split("\n")[line - 1]?.match(/^\s*(\w+)[.(]/)?.[1];
  for (const [, names = "", from = ""] of source.matchAll(
    /import \{([^}]*)\} from "([^"]+)";/g,
  )) {
    for (const imported of names.split(",")) {
      const [original, local = original] = imported.trim().split(" as ");
      if (original === "test" && local === called) {
        return path.basename(from);
      }
    }
  }
  throw new Error(`Can't tell where the \`test\` of ${name} comes from`);
};

test("the quick run is every test that starts on the MockChain, and no other", async () => {
  // One after the other: together on a cold cache of compiled specs, each
  // process can drop a source map the other relies on, and the line it then
  // gives for a test is the compiled file's.
  const full = await listTests(false);
  const quick = await listTests(true);
  const starts = new Set<string>();
  const onMockChain: string[] = [];
  for (const listed of full) {
    const start = await startOf(listed);
    starts.add(start);
    if (start === "mock-chain-start") {
      onMockChain.push(listed.name);
    }
  }
  // The full run has all three kinds.
  expect([...starts].sort()).toEqual([
    "base-test",
    "bread",
    "mock-chain-start",
  ]);
  expect(quick.map(({ name }) => name).sort()).toEqual(onMockChain.sort());
});
