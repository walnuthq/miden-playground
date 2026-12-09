// Checks that every script the web app's "Create script" dialog can create
// compiles: each type with no example, and each example. Examples that call
// another script compile once the user adds it as a dependency (tutorial 11
// teaches it for the counter note): the check does the same. The code the
// tutorials have users add to a template (their "Add to my script" buttons,
// lib/utils/tutorial-code.ts in the web app) is compiled too, so an SDK bump
// that breaks a snippet fails here; an edit whose step relies on the typed
// forms must keep the template's schema, and one whose step has the user
// enter raw values must lose it.
//
// The home page's examples (examples/index.ts) are launched the same way
// (POST /scripts/examples/:id): every package must compile, and one created
// with a schema must keep it.
//
// A template with a hand-written schema (templates/*.schema.ts) must agree
// with it: its slot names are the ones the source declares (the stale rule of
// lib/package-metadata.ts, run on the template as shipped), and the package
// created from it still has its schema once compiled.
//
// It goes through a running API (`pnpm dev`, which reaches whatever
// API_COMPILE_URL it's configured with), exactly like the dialog then the
// Compile button: POST /scripts, PATCH /scripts/:id with the script's code and
// dependencies, then DELETE /scripts/:id. Run it after editing a template, and
// after bumping the Miden SDK or the api-compile image.
//
//   node scripts/check-templates.ts
//
// API_URL defaults to the local API (http://localhost:3001). Exits with 1 when
// a template or an example doesn't compile, printing the assembler's
// diagnostics, or disagrees with its schema.
import {
  creatableScriptTypes,
  type ScriptExample,
  type ScriptType,
  scriptExamples,
} from "../../web/lib/types/script.ts";
import {
  applyCodeEdits,
  type CodeEdit,
  increaseIncrementEdits,
  resetCountEdits,
  runTag,
  timelockEdits,
} from "../../web/lib/utils/tutorial-code.ts";
import { exampleIds } from "../examples/ids.ts";
import { exampleSchemas } from "../examples/schemas.ts";
import { sourceFilePath } from "../lib/source-file.ts";
import { declaredSlotNames } from "../lib/storage-slot-names.ts";
import { templateSchemas } from "../lib/template-schemas.ts";
import type { PackageMetadata } from "../lib/types.ts";

const API_URL = process.env.API_URL ?? "http://localhost:3001";

// Each type the dialog offers, then each example.
const scripts: { type: ScriptType; example: ScriptExample | "none" }[] = [
  ...creatableScriptTypes.map((type) => ({ type, example: "none" as const })),
  ...Object.entries(scriptExamples).map(([example, { type }]) => ({
    type,
    example: example as ScriptExample,
  })),
];

// The examples that need one of the user's scripts as a dependency, and the
// example that script is created from.
const userDependencies: Partial<Record<ScriptExample, ScriptExample>> = {
  "counter-note": "counter-account",
  "counter-script": "counter-account",
};

// The tutorials' edits, applied to the template their script is created from.
// `keepsSchema`: the next steps use the typed forms, so the edited package
// must keep the template's schema (the stale rule of lib/package-metadata.ts).
// `losesNoteSchema`: the next steps tell the user which raw note storage
// values to enter, so the edited note must have no typed form.
const tutorialEdits: {
  label: string;
  example: ScriptExample;
  edits: CodeEdit[];
  keepsSchema?: boolean;
  losesNoteSchema?: boolean;
}[] = [
  {
    // Tutorial 7 deploys the edited counter with the typed storage form.
    label: "tutorial 7: the counter's increment value",
    example: "counter-account",
    edits: increaseIncrementEdits,
    keepsSchema: true,
  },
  {
    // Tutorial 8 creates the edited note from raw storage items.
    label: "tutorial 8: the P2ID note's timelock",
    example: "p2id-note",
    edits: timelockEdits,
    losesNoteSchema: true,
  },
  {
    // Tutorial 12 deploys the edited counter with the typed storage form,
    // and reads its count from the slot by name. Any run's number will do.
    label: "tutorial 12: the counter's reset_count",
    example: "counter-account",
    edits: resetCountEdits(runTag("check")),
    keepsSchema: true,
  },
];

type CreatedPackage = {
  id: string;
  name: string;
  files: Record<string, string>;
  dependencies: { id: string }[];
};

type CompiledPackage = {
  status: "draft" | "compiled" | "error";
  metadata: PackageMetadata | null;
  // The assembler's rendering of the build's diagnostics.
  stderr: string;
};

// This run's owner token: the API lets only a script's owner compile and
// delete it (lib/owner.ts).
const OWNER_TOKEN = crypto.randomUUID() + crypto.randomUUID();

// How many times a rate-limited request is sent again.
const RATE_LIMIT_RETRIES = 3;

// The API limits creates and compiles per minute (lib/rate-limit.ts), and the
// check makes more than a minute's worth: a 429 waits out its `Retry-After`
// and tries again.
const request = async <T>(
  path: string,
  init: RequestInit,
  retries = RATE_LIMIT_RETRIES,
): Promise<T> => {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OWNER_TOKEN}`,
    },
  });
  if (response.status === 429 && retries > 0) {
    const seconds = Number(response.headers.get("Retry-After")) || 60;
    console.info(`      rate limited: waiting ${seconds} s`);
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    return request(path, init, retries - 1);
  }
  if (!response.ok) {
    throw new Error(
      `${init.method} ${path}: ${response.status} ${await response.text()}`,
    );
  }
  return response.json() as Promise<T>;
};

const createScript = async (
  type: ScriptType,
  example: ScriptExample | "none",
  name = `check-${example === "none" ? type : example}`,
) => {
  const { package: created } = await request<{ package: CreatedPackage }>(
    "/scripts",
    { method: "POST", body: JSON.stringify({ name, type, example }) },
  );
  return { ...created, name };
};

const source = ({ name, files }: CreatedPackage) =>
  files[sourceFilePath(name)] ?? "";

const compileScript = async (
  script: CreatedPackage,
  dependencies: string[],
  code = source(script),
) => {
  const { package: compiled } = await request<{ package: CompiledPackage }>(
    `/scripts/${script.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        files: { [sourceFilePath(script.name)]: code },
        dependencies,
      }),
    },
  );
  return compiled;
};

// Why a template disagrees with its schema, or null when it agrees: the
// slot names it declares are the schema's, and its compiled package kept the
// schemas the template has.
const schemaMismatch = (
  example: ScriptExample | "none",
  code: string,
  metadata: PackageMetadata | null,
) => {
  const schema = example === "none" ? undefined : templateSchemas[example];
  if (!schema) {
    return null;
  }
  if (schema.storage) {
    const declared = declaredSlotNames(code);
    const expected = schema.storage.slots.map(({ name }) => name).sort();
    if (declared?.join("\n") !== [...new Set(expected)].join("\n")) {
      return `the template declares the slots ${JSON.stringify(declared)}, its schema ${JSON.stringify(expected)}`;
    }
    if (!metadata?.storage) {
      return "its package lost its storage schema on compile";
    }
  }
  if (schema.noteStorage && !metadata?.noteStorage) {
    return "its package lost its note storage schema on compile";
  }
  return null;
};

const failures: string[] = [];
for (const { type, example } of scripts) {
  const label = `${type} (example: ${example})`;
  const created: CreatedPackage[] = [];
  try {
    const dependencies: string[] = [];
    const dependencyExample =
      example === "none" ? undefined : userDependencies[example];
    if (dependencyExample) {
      // Named like the example: the code imports it by that name (tutorial 11
      // has users name it so).
      const dependency = await createScript(
        scriptExamples[dependencyExample].type,
        dependencyExample,
        dependencyExample,
      );
      created.push(dependency);
      const { status, stderr } = await compileScript(
        dependency,
        dependency.dependencies.map(({ id }) => id),
      );
      if (status !== "compiled") {
        throw new Error(`dependency ${dependencyExample}: ${stderr}`);
      }
      dependencies.push(dependency.id);
    }
    const script = await createScript(type, example);
    created.push(script);
    const { status, stderr, metadata } = await compileScript(script, [
      ...script.dependencies.map(({ id }) => id),
      ...dependencies,
    ]);
    const mismatch = schemaMismatch(example, source(script), metadata);
    if (status !== "compiled") {
      failures.push(label);
      console.error(`FAIL  ${label}\n${stderr}\n`);
    } else if (mismatch) {
      failures.push(label);
      console.error(`FAIL  ${label}: ${mismatch}\n`);
    } else {
      console.info(`ok    ${label}`);
    }
  } finally {
    // The script first: a dependency can't be deleted while it's used.
    for (const { id } of created.reverse()) {
      await request(`/scripts/${id}`, { method: "DELETE" });
    }
  }
}

for (const {
  label,
  example,
  edits,
  keepsSchema,
  losesNoteSchema,
} of tutorialEdits) {
  const script = await createScript(scriptExamples[example].type, example);
  try {
    const edited = applyCodeEdits(source(script), edits);
    if (edited === null) {
      failures.push(label);
      console.error(
        `FAIL  ${label}: the edits don't apply to the ${example} template\n`,
      );
      continue;
    }
    const { status, stderr, metadata } = await compileScript(
      script,
      script.dependencies.map(({ id }) => id),
      edited,
    );
    const mismatch = keepsSchema
      ? schemaMismatch(example, edited, metadata)
      : losesNoteSchema && metadata?.noteStorage
        ? "the edited note kept its note storage schema"
        : null;
    if (status !== "compiled") {
      failures.push(label);
      console.error(`FAIL  ${label}\n${stderr}\n`);
    } else if (mismatch) {
      failures.push(label);
      console.error(`FAIL  ${label}: ${mismatch}\n`);
    } else {
      console.info(`ok    ${label}`);
    }
  } finally {
    await request(`/scripts/${script.id}`, { method: "DELETE" });
  }
}

for (const exampleId of exampleIds) {
  const label = `example ${exampleId}`;
  const { packages } = await request<{
    packages: (CompiledPackage & { id: string; name: string })[];
  }>(`/scripts/examples/${exampleId}`, { method: "POST" });
  try {
    const failed = packages.find(({ status }) => status !== "compiled");
    // The example's account component is named after the example, and has a
    // storage schema; every package keeps the schemas it was created with
    // (examples/schemas.ts).
    const account = packages.find(({ name }) => name === exampleId);
    const lostSchema = packages.find(({ name, metadata }) => {
      const schema = exampleSchemas[exampleId][name];
      return (
        (schema?.storage && !metadata?.storage) ||
        (schema?.noteStorage && !metadata?.noteStorage)
      );
    });
    if (failed) {
      failures.push(label);
      console.error(`FAIL  ${label}: ${failed.name}\n${failed.stderr}\n`);
    } else if (!account?.metadata?.storage) {
      failures.push(label);
      console.error(
        `FAIL  ${label}: its account component has no storage schema once compiled\n`,
      );
    } else if (lostSchema) {
      failures.push(label);
      console.error(
        `FAIL  ${label}: ${lostSchema.name} lost its schema once compiled\n`,
      );
    } else {
      console.info(`ok    ${label}`);
    }
  } finally {
    // Dependents first: a dependency can't be deleted while it's used.
    for (const { id } of packages.reverse()) {
      await request(`/scripts/${id}`, { method: "DELETE" });
    }
  }
}

const total = scripts.length + tutorialEdits.length + exampleIds.length;
if (failures.length > 0) {
  console.error(`${failures.length}/${total} templates fail.`);
  process.exit(1);
}
console.info(
  `All ${total} templates and examples compile and agree with their schemas.`,
);
