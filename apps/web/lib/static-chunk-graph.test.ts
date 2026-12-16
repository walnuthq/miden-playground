import assert from "node:assert/strict";
import { test } from "node:test";
import { staticChunkGraph } from "./static-chunk-graph.ts";

test("an external package a chunk imports isn't part of its graph", () => {
  const chunks = [
    {
      fileName: "assets/root-layout.js",
      imports: ["assets/sdk.js", "@emotion/is-prop-valid"],
    },
    { fileName: "assets/sdk.js", imports: ["assets/wasm.js"] },
    { fileName: "assets/wasm.js", imports: ["assets/sdk.js"] },
    { fileName: "assets/unrelated.js", imports: [] },
  ];
  assert.deepEqual(
    [...staticChunkGraph(chunks, ["assets/root-layout.js"])],
    ["assets/root-layout.js", "assets/sdk.js", "assets/wasm.js"],
  );
});
