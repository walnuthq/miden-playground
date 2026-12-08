import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { networks } from "../../lib/types/network.ts";
import { nextTutorialMeta, tutorialMetas } from "./meta.ts";

describe("tutorialMetas", () => {
  test("every tutorial names the chain it runs on", () => {
    for (const { id, networkId } of tutorialMetas) {
      assert.ok(Object.hasOwn(networks, networkId ?? ""), id);
    }
  });

  test("the tutorials that run on the MockChain", () => {
    assert.deepEqual(
      tutorialMetas
        .filter(({ networkId }) => networkId === "mmck")
        .map(({ number }) => number),
      [7],
    );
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
