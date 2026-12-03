import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cycleRows, formatCycles, type TransactionCycles } from "./cycles.ts";

// Measured on the Simulate tab (SDK 0.19.0): a procedure of the counter on
// the simulated account, no note.
const procedure: TransactionCycles = {
  total: 8997,
  prologue: 4248,
  notesProcessing: 35,
  notes: [],
  txScript: 1531,
  epilogue: 3183,
  auth: 1891,
};

describe("formatCycles", () => {
  test("separates thousands", () => {
    assert.equal(formatCycles(80533), "80,533");
    assert.equal(formatCycles(1048576), "1,048,576");
  });

  test("leaves small counts alone", () => {
    assert.equal(formatCycles(0), "0");
    assert.equal(formatCycles(41), "41");
  });
});

describe("cycleRows", () => {
  test("lists the phases in order, the authentication under the epilogue", () => {
    assert.deepEqual(cycleRows(procedure), [
      { label: "Prologue", cycles: 4248 },
      { label: "Input notes", cycles: 35 },
      { label: "Transaction script", cycles: 1531 },
      { label: "Epilogue", cycles: 3183 },
      { label: "of which authentication", cycles: 1891, nested: true },
    ]);
  });

  test("leaves out the phases that took no cycle", () => {
    const rows = cycleRows({ ...procedure, txScript: 0, auth: 0 });
    assert.deepEqual(
      rows.map(({ label }) => label),
      ["Prologue", "Input notes", "Epilogue"],
    );
  });

  test("names no note when there's one", () => {
    const rows = cycleRows({
      ...procedure,
      notesProcessing: 2173,
      notes: [{ noteId: "0x01", cycles: 2131 }],
    });
    assert.equal(
      rows.some(({ noteId }) => noteId),
      false,
    );
  });

  test("lists each note under the notes' phase when there are several", () => {
    const rows = cycleRows({
      ...procedure,
      notesProcessing: 4400,
      notes: [
        { noteId: "0x01", cycles: 2131 },
        { noteId: "0x02", cycles: 2200 },
      ],
    });
    assert.deepEqual(rows.slice(1, 4), [
      { label: "Input notes", cycles: 4400 },
      { label: "0x01", cycles: 2131, nested: true, noteId: "0x01" },
      { label: "0x02", cycles: 2200, nested: true, noteId: "0x02" },
    ]);
  });
});
