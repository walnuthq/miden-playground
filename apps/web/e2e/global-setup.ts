import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FullConfig } from "@playwright/test";
import { QUICK_RUN } from "./quick";

// How long a server has to answer: a deployment does in well under a second,
// and so does a dev server that isn't hung.
const ANSWER_TIMEOUT = 10_000;

// Whether `url` answers, with anything but a server error: testnet's node
// refuses a plain request, but it's up.
const answers = async (url: string) => {
  try {
    const { status } = await fetch(url, {
      signal: AbortSignal.timeout(ANSWER_TIMEOUT),
    });
    return status < 500;
  } catch {
    return false;
  }
};

// Ends the run when the Playground doesn't answer: every test would time out,
// then do so again on its retry. Only warns about testnet's node, as some tests
// don't need it, and leaves it out of a quick run, where none does.
const checkServers = async (baseURL: string) => {
  const [appAnswers, testnetAnswers] = await Promise.all([
    answers(baseURL),
    QUICK_RUN ? null : answers("https://rpc.testnet.miden.io/"),
  ]);
  if (!appAnswers) {
    throw new Error(
      `The Playground doesn't answer at ${baseURL}: start it, or restart it if it's hung.`,
    );
  }
  if (testnetAnswers === false) {
    console.warn(
      "Testnet's node doesn't answer: the tests that need it will fail. `pnpm test:e2e:quick` runs the others.",
    );
  }
};

// Warns when the Bread Wallet installed for e2e tests (see ./bread.ts) isn't
// the version pinned in .bread-wallet/version, or when a newer release is out.
// Never fails the run: tests use whatever is installed.
const breadWalletDir = path.resolve(
  import.meta.dirname,
  "../../../.bread-wallet",
);

const readVersion = async (file: string, json = false) => {
  try {
    const content = await readFile(path.join(breadWalletDir, file), "utf8");
    return json
      ? (JSON.parse(content) as { version: string }).version
      : content.trim();
  } catch {
    return null;
  }
};

const latestVersion = async () => {
  try {
    const response = await fetch(
      "https://api.github.com/repos/0xMiden/wallet/releases/latest",
      { signal: AbortSignal.timeout(5_000) },
    );
    const { tag_name: tag } = (await response.json()) as { tag_name: string };
    return tag.replace(/^v/, "");
  } catch {
    return null;
  }
};

export default async function globalSetup(config: FullConfig) {
  // The same for every project.
  await checkServers(config.projects[0]!.use.baseURL!);
  // A custom extension is the caller's business.
  if (process.env.BREAD_EXTENSION_DIR) {
    return;
  }
  const [installed, pinned, latest] = await Promise.all([
    readVersion("extension/manifest.json", true),
    readVersion("version"),
    latestVersion(),
  ]);
  if (!installed) {
    console.warn(
      "Bread Wallet isn't installed: Bread specs will be skipped. Run `pnpm bread-wallet`.",
    );
  } else if (installed !== pinned) {
    console.warn(
      `Bread Wallet ${installed} is installed but ${pinned} is pinned: run \`pnpm bread-wallet\`.`,
    );
  }
  if (latest && pinned && latest !== pinned) {
    console.warn(
      `Bread Wallet ${latest} is out (pinned: ${pinned}): run \`pnpm bread-wallet latest\` to upgrade.`,
    );
  }
}
