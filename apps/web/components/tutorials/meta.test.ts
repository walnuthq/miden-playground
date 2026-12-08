import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { networks } from "../../lib/types/network.ts";
import { nextTutorialMeta, tutorialMetas, tutorialMovedChain } from "./meta.ts";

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

  test("as shipped: none is skipped, and 12 leads to 13", () => {
    assert.equal(nextTutorialMeta(4)?.number, 5);
    assert.equal(nextTutorialMeta(11)?.id, "contract-verification");
    assert.equal(nextTutorialMeta(12)?.id, "upgrade-a-contract");
    assert.equal(nextTutorialMeta(13), undefined);
  });

  test("the tutorials are numbered in order, as it assumes", () => {
    assert.deepEqual(
      tutorialMetas.map(({ number }) => number),
      tutorialMetas.map((_, index) => index + 1),
    );
  });
});

// A tutorial that moved to another chain in a release, for someone inside it
// on the old one.
describe("tutorialMovedChain", () => {
  test("a tutorial open on another chain than its own has moved", () => {
    assert.equal(tutorialMovedChain("create-and-fund-wallet", "mtst"), true);
  });

  test("not on the chain it names", () => {
    assert.equal(tutorialMovedChain("create-and-fund-wallet", "mmck"), false);
    assert.equal(tutorialMovedChain("private-transfers", "mtst"), false);
  });

  test("not without a tutorial", () => {
    assert.equal(tutorialMovedChain("", "mm"), false);
  });
});
