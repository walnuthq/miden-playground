import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BrowserContext, Route } from "@playwright/test";

// The CDN the script editor (Monaco) is loaded from. Its URLs carry a version,
// so what one answers never changes.
export const CDN_HOST = /^https:\/\/cdn\.jsdelivr\.net\//;

type Saved = { headers: Record<string, string>; body: string };

// Headers of the body as it was sent, compressed: it's saved decoded.
const TRANSFER_HEADERS = ["content-encoding", "content-length"];

const answer = async (route: Route, dir: string) => {
  const url = route.request().url();
  const file = path.join(dir, createHash("sha256").update(url).digest("hex"));
  let saved = await readFile(file, "utf8").then(
    (text) => JSON.parse(text) as Saved,
    () => null,
  );
  if (!saved) {
    const response = await route.fetch();
    if (!response.ok()) {
      await route.fulfill({ response });
      return;
    }
    saved = {
      headers: Object.fromEntries(
        Object.entries(response.headers()).filter(
          ([name]) => !TRANSFER_HEADERS.includes(name),
        ),
      ),
      body: (await response.body()).toString("base64"),
    };
    // Renamed into place: another worker never reads half a file.
    const partial = `${file}.${process.pid}`;
    await mkdir(dir, { recursive: true });
    await writeFile(partial, JSON.stringify(saved));
    await rename(partial, file);
  }
  await route.fulfill({
    headers: saved.headers,
    body: Buffer.from(saved.body, "base64"),
  });
};

// Each test has an empty browser cache, so each one that opens the editor would
// download it again: over 1,000 requests a run, and a failed test when one
// stalls. Here the first request for a file reaches the CDN, and its answer,
// saved in the run's output folder, serves the others.
export const cacheCdn = (context: BrowserContext, outputDir: string) =>
  context.route(CDN_HOST, (route) =>
    // No answer from the CDN, or the test ended meanwhile.
    answer(route, path.join(outputDir, "cdn")).catch(() =>
      route.abort().catch(() => {}),
    ),
  );
