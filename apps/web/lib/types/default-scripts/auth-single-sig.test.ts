// The API's "Rotatable Single Sig" template (the Create script dialog's
// Authentication Component example) is the built-in Single Sig plus one
// procedure: an account upgraded from one to the other keeps its `auth_tx`
// and its two storage slots (spec/post-quantum-wallet-tutorial.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { masm } from "./auth-single-sig.ts";
import { authSingleSigStorage } from "./storage-schemas.ts";

const templates = new URL("../../../../api/templates/", import.meta.url);

// By URL, not a static import: the API's modules aren't in the web app's
// TypeScript project.
const { default: schema } = (await import(
  new URL("auth-single-sig-rotatable.schema.ts", templates).href
)) as { default: { storage: unknown } };

const template = readFileSync(
  new URL("auth-single-sig-rotatable.masm", templates),
  "utf8",
);

// The built-in's code, without its two-line header comment.
const builtInCode = masm.slice(masm.indexOf("use miden::standards::auth"));

describe("the Rotatable Single Sig template", () => {
  test("holds the built-in Single Sig's code unchanged", () => {
    assert.ok(builtInCode.includes("pub proc auth_tx(auth_args: word)"));
    assert.ok(template.includes(builtInCode));
  });

  test("adds one account procedure, set_public_key, after it", () => {
    const added = template.slice(
      template.indexOf(builtInCode) + builtInCode.length,
    );
    assert.deepEqual(
      [...added.matchAll(/^@(\w+)\npub proc (\w+)/gm)].map(
        ([, attribute, name]) => `${attribute} ${name}`,
      ),
      ["account_procedure set_public_key"],
    );
  });

  test("its schema is the built-in's: the same slots, described alike", () => {
    assert.deepEqual(schema.storage, authSingleSigStorage);
  });
});
