import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BrowserContext, Route } from "@playwright/test";

// The CDN the script editor (Monaco) is loaded from. Its URLs carry a version,
// so what one answers never changes.
export const CDN_HOST = /^https:\/\/cdn\.jsdelivr\.net\//;

// Marks an answer read from the run's copy.
export const SAVED_HEADER = "x-e2e-saved";

type CdnFile = { headers: Record<string, string>; body: string };

// Headers of the body as it was sent, compressed: it's saved decoded.
const TRANSFER_HEADERS = ["content-encoding", "content-length"];

// A stalled download is tried again on a new request, within the 60 s a test
// waits for the editor.
const download = (route: Route) =>
  route
    .fetch({ timeout: 10_000 })
    .catch(() => route.fetch({ timeout: 40_000 }));

const readSaved = (file: string) =>
  readFile(file, "utf8").then(
    (text) => JSON.parse(text) as CdnFile,
    () => null,
  );

// Renamed into place: another test never reads half a file.
const save = async (file: string, content: CdnFile) => {
  const partial = `${file}.${randomUUID()}`;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(partial, JSON.stringify(content));
  await rename(partial, file);
};

const fulfillFromCopy = async (route: Route, dir: string) => {
  const url = route.request().url();
  const file = path.join(dir, createHash("sha256").update(url).digest("hex"));
  const saved = await readSaved(file);
  if (saved) {
    await route.fulfill({
      headers: { ...saved.headers, [SAVED_HEADER]: "true" },
      body: Buffer.from(saved.body, "base64"),
    });
    return;
  }
  const response = await download(route);
  if (response.ok()) {
    const headers = Object.fromEntries(
      Object.entries(response.headers()).filter(
        ([name]) => !TRANSFER_HEADERS.includes(name),
      ),
    );
    const body = (await response.body()).toString("base64");
    // Not saved, the file still serves this test: the next one downloads it.
    await save(file, { headers, body }).catch((error: unknown) =>
      console.warn(`[cdn cache] ${url} wasn't saved:`, error),
    );
  }
  await route.fulfill({ response });
};

// Each test has an empty browser cache, so each one that opens the editor would
// download it again: over 1,000 requests a run, and a failed test when one
// stalls. Here a file that a test downloaded is saved in the run's output
// folder, and serves the tests after it. Tests that ask for it before it's
// saved each download it.
export const cacheCdn = (context: BrowserContext, outputDir: string) =>
  context.route(CDN_HOST, (route) =>
    // No answer from the CDN, or the test ended meanwhile.
    fulfillFromCopy(route, path.join(outputDir, "cdn")).catch(() =>
      route.abort().catch(() => {}),
    ),
  );
