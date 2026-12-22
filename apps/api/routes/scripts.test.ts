import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import app from "../index.ts";
import type { AppEnv } from "../lib/app.ts";
import { openBindings } from "../test/bindings.ts";

const bindings = openBindings();

type Answer = {
  package: {
    id: string;
    status: string;
    masp: string;
    commitment: string;
    dependencies: { id: string }[];
  };
  packages: { id: string; status: string; masp: string }[];
  roots: { id: string; forkedId: string | null }[];
};

const send = async (method: string, path: string, body?: unknown) => {
  const response = await app.fetch(
    new Request(`http://api.test${path}`, {
      method,
      headers: { Authorization: `Bearer ${"ab".repeat(32)}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
    // Without a client address, nothing is rate-limited.
    bindings() as unknown as AppEnv["Bindings"],
    { waitUntil: () => {}, passThroughOnException: () => {}, props: {} },
  );
  const text = await response.text();
  return {
    status: response.status,
    text,
    json: () => JSON.parse(text) as Answer,
  };
};

// api-compile, which isn't running: a source that says "broken" doesn't build,
// and any other's package holds "masp <n>", n counting the builds.
let builds = 0;
const built = (n: number) => Buffer.from(`masp ${n}`).toString("base64");

beforeEach(() => {
  builds = 0;
  mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const output = { stdout: "", stderr: "", diagnostics: [] };
    if (String(init.body).includes("broken")) {
      return Response.json({ built: false, ...output, stderr: "no" });
    }
    builds++;
    return Response.json({
      built: true,
      ...output,
      masp: built(builds),
      commitment: `0xc${builds}`,
      manifest: { exports: [], dependencies: [] },
      files: {},
      builtWith: "",
      readOnly: {},
      callsForeign: {},
      parameters: {},
    });
  });
});

const create = async (name: string) => {
  const { json } = await send("POST", "/scripts", {
    name,
    type: "account-component",
    example: "none",
  });
  return json().package.id;
};

const compile = (
  id: string,
  source: string,
  dependencies: string[] = [],
  name = "counter",
) =>
  send("PATCH", `/scripts/${id}`, {
    files: { [`${name}.masm`]: source },
    dependencies,
  });

const read = async (id: string) =>
  (await send("GET", `/scripts/${id}`)).json().package;

test("a draft has no package, and a compiled script answers its own", async () => {
  const id = await create("counter");
  assert.equal((await read(id)).masp, "");
  assert.equal((await compile(id, "one")).json().package.masp, built(1));
  const { status, masp, commitment } = await read(id);
  assert.deepEqual(
    { status, masp, commitment },
    { status: "compiled", masp: built(1), commitment: "0xc1" },
  );
});

test("a failed compile leaves neither the last package nor its commitment", async (t) => {
  t.mock.method(console, "error", () => {});
  const id = await create("counter");
  await compile(id, "one");
  assert.equal((await compile(id, "broken")).json().package.status, "error");
  const { status, masp, commitment } = await read(id);
  assert.deepEqual(
    { status, masp, commitment },
    { status: "error", masp: "", commitment: `0x${"0".repeat(64)}` },
  );
});

test("a fork answers and keeps the packages of its copies", async () => {
  const library = await create("library");
  await compile(library, "one", [], "library");
  const id = await create("counter");
  await compile(id, "two", [library]);
  const fork = (await send("POST", `/scripts/${id}/fork`)).json();
  assert.notEqual(fork.package.id, id);
  assert.deepEqual(fork.packages.map(({ masp }) => masp).toSorted(), [
    built(1),
    built(2),
  ]);
  // The copy is its own: the original can go.
  await send("DELETE", `/scripts/${id}`);
  await send("DELETE", `/scripts/${library}`);
  const copy = await read(fork.package.id);
  assert.equal(copy.masp, built(2));
  assert.equal((await read(copy.dependencies[0]?.id ?? "")).masp, built(1));
});

test("a script too large to store is refused with a message", async (t) => {
  t.mock.method(console, "error", () => {});
  const id = await create("counter");
  // Each character takes 6 bytes in JSON: 2,040,000, which the body limit takes.
  const { status, text } = await compile(id, "\u0001".repeat(340_000));
  assert.equal(status, 413);
  assert.equal(text, "Error: This script is too large to be stored.");
  assert.equal((await read(id)).status, "draft");
});

test("an id is read whatever its case", async () => {
  const id = await create("counter");
  const upper = id.toUpperCase();
  assert.equal((await read(upper)).id, id);
  assert.equal((await compile(upper, "one", [])).status, 200);
  const dependent = await create("counter");
  await compile(dependent, "two", [upper]);
  assert.equal((await read(dependent)).dependencies[0]?.id, id);
  const { roots } = (
    await send("POST", "/scripts/fork", { ids: [upper] })
  ).json();
  assert.equal(roots.length, 1);
  assert.notEqual(roots[0]?.forkedId, null);
  assert.equal((await send("DELETE", `/scripts/${upper}`)).status, 200);
  assert.equal((await send("GET", `/scripts/${id}`)).status, 404);
});
