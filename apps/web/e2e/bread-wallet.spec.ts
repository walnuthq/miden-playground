import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect } from "@playwright/test";
import { dropCachedWorker } from "./bread-wallet";
import { test } from "./mock-chain-start";

// A wallet kept from one Bread version to the next (the Mainnet QA wallet, a
// BREAD_PROFILE_DIR). A stub stands in for Bread: only Chromium is tested.
test("a kept profile runs the extension's installed version, not the one it cached", async ({
  playwright,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), "extension-update-"));
  const extensionDir = path.join(root, "extension");
  const userDataDir = path.join(root, "profile");

  // In the same folder, as `pnpm bread-wallet` does.
  const install = async (version: string) => {
    await rm(extensionDir, { recursive: true, force: true });
    await mkdir(extensionDir);
    await writeFile(
      path.join(extensionDir, "manifest.json"),
      JSON.stringify({
        manifest_version: 3,
        name: "Stub",
        version,
        background: { service_worker: "background.js" },
      }),
    );
    await writeFile(
      path.join(extensionDir, "background.js"),
      `self.version = ${JSON.stringify(version)};`,
    );
  };
  const runningVersion = async () => {
    const context = await playwright.chromium.launchPersistentContext(
      userDataDir,
      {
        channel: "chromium",
        headless: true,
        args: [
          `--disable-extensions-except=${extensionDir}`,
          `--load-extension=${extensionDir}`,
        ],
      },
    );
    try {
      const worker =
        context.serviceWorkers()[0] ??
        (await context.waitForEvent("serviceworker"));
      return await worker.evaluate(
        () => (self as unknown as { version: string }).version,
      );
    } finally {
      await context.close();
    }
  };

  try {
    await install("1.0.0");
    expect(await runningVersion()).toBe("1.0.0");
    await install("2.0.0");
    await dropCachedWorker(userDataDir);
    expect(await runningVersion()).toBe("2.0.0");
    // Dropped before every launch, so mostly without an update.
    await dropCachedWorker(userDataDir);
    expect(await runningVersion()).toBe("2.0.0");
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});
