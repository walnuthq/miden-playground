import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { networks } from "../../lib/types/network.ts";
import { nextTutorialMeta, tutorialMetas } from "./meta.ts";

describe("tutorialMetas", () => {
  test("every tutorial names the chain it runs on", () => {
    for (const { id, networkId } of tutorialMetas) {
      assert.ok(Object.hasOwn(networks, networkId), id);
    }
  });
});

describe("nextTutorialMeta", () => {
  const metas = tutorialMetas.slice(0, 4).map((meta, index) => ({
    ...meta,
    unavailable: index === 2 ? "Temporarily unavailable." : undefined,
  }));

  test("the tutorial that follows", () => {
    assert.equal(nextTutorialMeta(1, metas)?.number, 2);
  });

  test("skips a tutorial that is unavailable", () => {
    assert.equal(nextTutorialMeta(2, metas)?.number, 4);
  });

  test("none after the last one", () => {
    assert.equal(nextTutorialMeta(4, metas), undefined);
  });

  test("as shipped: none is skipped, and 14 leads to 15", () => {
    assert.equal(nextTutorialMeta(4)?.number, 5);
    assert.equal(nextTutorialMeta(11)?.id, "contract-verification");
    assert.equal(nextTutorialMeta(12)?.id, "upgrade-a-contract");
    assert.equal(nextTutorialMeta(13)?.id, "post-quantum-wallet");
    assert.equal(nextTutorialMeta(14)?.id, "swap-assets");
    assert.equal(nextTutorialMeta(15), undefined);
  });

  test("tutorial 15 runs on the MockChain, needs no wallet, has 8 steps", () => {
    const meta = tutorialMetas.find(({ id }) => id === "swap-assets");
    assert.equal(meta?.number, 15);
    assert.equal(meta?.networkId, "mmck");
    assert.equal(meta?.requiresWallet, false);
    assert.equal(meta?.category, "advanced");
    assert.equal(meta?.stepCount, 8);
  });

  test("tutorial 14 runs on the MockChain and needs no wallet", () => {
    const meta = tutorialMetas.find(({ id }) => id === "post-quantum-wallet");
    assert.equal(meta?.networkId, "mmck");
    assert.equal(meta?.requiresWallet, false);
  });

  test("the tutorials are numbered in order, as it assumes", () => {
    assert.deepEqual(
      tutorialMetas.map(({ number }) => number),
      tutorialMetas.map((_, index) => index + 1),
    );
  });
});
