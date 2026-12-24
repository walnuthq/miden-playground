import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { expect } from "@playwright/test";
import { test } from "./mock-chain-start";

// A run whose Playground doesn't answer ends before its first test
// (./global-setup.ts), rather than after every test timed out and was retried.

const webDir = path.resolve(import.meta.dirname, "..");
const playwrightCli = createRequire(import.meta.url).resolve(
  "@playwright/test/cli",
);

// What a run of one spec against `baseURL` prints when it fails. It has an
// output folder of its own: a run empties its folder first, and the default one
// is that of the run this test is part of.
const failedRun = async (baseURL: string, output: string) => {
  const run = promisify(execFile)(
    process.execPath,
    [
      playwrightCli,
      "test",
      "e2e/delete-script.spec.ts",
      "--reporter=line",
      `--output=${output}`,
    ],
    {
      cwd: webDir,
      env: { ...process.env, PLAYWRIGHT_BASE_URL: baseURL },
      timeout: 40_000,
    },
  );
  return run.then(
    () => "",
    ({ stdout, stderr }: { stdout: string; stderr: string }) => stdout + stderr,
  );
};

test("a run stops at once when the Playground doesn't answer", async () => {
  // Accepts connections and never answers, as a hung dev server does.
  const hung = createServer(() => {});
  await new Promise<void>((resolve) => hung.listen(0, "localhost", resolve));
  const { port } = hung.address() as AddressInfo;
  try {
    const url = `http://localhost:${port}`;
    const printed = await failedRun(url, test.info().outputPath("hung"));
    expect(printed).toContain(`The Playground doesn't answer at ${url}`);
    expect(printed).not.toContain("delete-script.spec.ts");
  } finally {
    hung.closeAllConnections();
    hung.close();
  }
});
