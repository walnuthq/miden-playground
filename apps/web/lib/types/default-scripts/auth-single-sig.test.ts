// The API's "Rotatable Single Sig" template (the Create script dialog's
// Authentication Component example) is the built-in Single Sig plus one
// procedure: an account upgraded from one to the other keeps its `auth_tx`
// and its two storage slots (spec/post-quantum-wallet-tutorial.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { SET_PUBLIC_KEY_PROCEDURE_ROOT } from "../../utils/account-upgrades.ts";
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

// The roots as the SDK's assembler gives them (its Node binding, on a mock
// client: no node, no API). api-compile gives the same for the package
// created from the template (spec/post-quantum-wallet-tutorial.md, PR B): a
// root changes with the code, so this fails when the template, its imports or
// the assembler moves it.
const templateRoots = async () => {
  const { AccountComponent, MockWasmWebClient } =
    await import("@miden-sdk/miden-sdk");
  const client = await MockWasmWebClient.createClient();
  const builder = await client.createCodeBuilder();
  return AccountComponent.compile(
    builder.compileAccountComponentCode(template),
    [],
  )
    .getProcedures()
    .map(({ digest }) => digest.toHex());
};

describe("the Rotatable Single Sig template's roots", () => {
  test("are the built-in's auth_tx and the known set_public_key", async () => {
    assert.deepEqual(await templateRoots(), [
      "0xef78e050e8a0086115519fc1440ef6f26d94b63292a4d55f0aa1cd3451777565",
      SET_PUBLIC_KEY_PROCEDURE_ROOT,
    ]);
    assert.equal(
      SET_PUBLIC_KEY_PROCEDURE_ROOT,
      "0xc9d1e9af5b13cbfb242e1330037ac5d3986e8436ca218b88262ec7199b859ea6",
    );
  });
});
