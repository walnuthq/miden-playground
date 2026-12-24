import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { expect } from "@playwright/test";
import { test } from "./mock-chain-start";
import { playwrightTest } from "./playwright-cli";

// A run whose Playground doesn't answer ends before its first test
// (./global-setup.ts), rather than after every test timed out and was retried.

// What a run of one spec against `baseURL` prints when it fails.
const failedRun = (baseURL: string) =>
  playwrightTest(
    [
      "e2e/delete-script.spec.ts",
      "--reporter=line",
      `--output=${test.info().outputPath("run")}`,
    ],
    { env: { ...process.env, PLAYWRIGHT_BASE_URL: baseURL }, timeout: 40_000 },
  ).then(
    () => "",
    ({ stdout, stderr }: { stdout: string; stderr: string }) => stdout + stderr,
  );

const servers: Record<string, RequestListener> = {
  // Accepts connections and never answers, as a hung dev server does.
  "doesn't answer": () => {},
  "answers with a server error": (_request, response) => {
    response.writeHead(503).end();
  },
};

for (const [what, listener] of Object.entries(servers)) {
  test(`a run stops at once when the Playground ${what}`, async () => {
    const server = createServer(listener);
    await new Promise<void>((resolve) =>
      server.listen(0, "localhost", resolve),
    );
    const { port } = server.address() as AddressInfo;
    try {
      const url = `http://localhost:${port}`;
      const printed = await failedRun(url);
      expect(printed).toContain(`The Playground doesn't answer at ${url}`);
      expect(printed).not.toContain("delete-script.spec.ts");
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
}
