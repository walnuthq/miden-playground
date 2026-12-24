import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";

const webDir = path.resolve(import.meta.dirname, "..");
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");

// Runs `playwright test` with `args`, for the specs about a run itself. One that
// runs tests needs an `--output` of its own: a run empties its folder first, and
// the default one is that of the run the calling test is part of.
export const playwrightTest = (
  args: string[],
  { env, timeout }: { env: NodeJS.ProcessEnv; timeout?: number },
) =>
  promisify(execFile)(process.execPath, [cli, "test", ...args], {
    cwd: webDir,
    env,
    timeout,
    maxBuffer: 64 * 1024 * 1024,
  });
