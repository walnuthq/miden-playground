import assert from "node:assert/strict";
import { test } from "node:test";
import { openBindings } from "../test/bindings.ts";
import { deleteMasp, putMasp, readMasp } from "./masp-store.ts";
import { UpstreamError } from "./upstream.ts";

const bindings = openBindings();

const ID = "11111111-1111-4111-8111-111111111111";

test("a compiled package is stored as bytes and read back as base64", async () => {
  const { MASPS } = bindings();
  await putMasp(MASPS, ID, "TUFTUAD//g==");
  const object = await MASPS.get(`${ID}.masp`);
  assert.deepEqual(
    [...new Uint8Array((await object?.arrayBuffer()) ?? new ArrayBuffer())],
    [0x4d, 0x41, 0x53, 0x50, 0x00, 0xff, 0xfe],
  );
  assert.equal(await readMasp(MASPS, ID), "TUFTUAD//g==");
});

test("a package without an object reads as an empty string", async () => {
  assert.equal(await readMasp(bindings().MASPS, ID), "");
});

test("a new artifact replaces the old one, and a deleted one is gone", async () => {
  const { MASPS } = bindings();
  await putMasp(MASPS, ID, "b2xk");
  await putMasp(MASPS, ID, "bmV3");
  assert.equal(await readMasp(MASPS, ID), "bmV3");
  await deleteMasp(MASPS, ID);
  assert.equal(await readMasp(MASPS, ID), "");
});

test("a bucket that fails is an upstream error, without R2's message", async (t) => {
  t.mock.method(console, "error", () => {});
  const fail = async () => {
    throw new Error("put: Unspecified error (0) at account 1234");
  };
  const failing = { put: fail, get: fail } as unknown as R2Bucket;
  for (const work of [
    () => putMasp(failing, ID, "bmV3"),
    () => readMasp(failing, ID),
  ]) {
    await assert.rejects(work, (error) => {
      assert.ok(error instanceof UpstreamError);
      assert.equal(error.status, 502);
      assert.doesNotMatch(error.message, /1234/);
      return true;
    });
  }
});
