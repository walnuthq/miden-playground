// The VM cycles an executed transaction took (`transactionCycles` in
// lib/simulation/run.ts reads them from the SDK's `TransactionMeasurements`).
export type TransactionCycles = {
  total: number;
  prologue: number;
  notesProcessing: number;
  // Each consumed note's script, in execution order.
  notes: { noteId: string; cycles: number }[];
  txScript: number;
  epilogue: number;
  auth: number;
};

const cyclesFormat = new Intl.NumberFormat("en-US");

// A cycle count with thousands separators: "12,345".
export const formatCycles = (cycles: number) => cyclesFormat.format(cycles);

export type CycleRow = {
  label: string;
  cycles: number;
  // A part of the row above it: a note of the notes' phase, the
  // authentication of the epilogue.
  nested?: boolean;
  noteId?: string;
};

// The phases the total is the sum of, in execution order, each followed by
// what the SDK reports of its parts: every note's script when there's more
// than one (one note is the whole of its phase, minus the kernel's own few
// cycles), and the authentication procedure, which runs in the epilogue. The
// rows a transaction didn't spend a cycle on are left out.
export const cycleRows = (cycles: TransactionCycles): CycleRow[] =>
  [
    { label: "Prologue", cycles: cycles.prologue },
    { label: "Input notes", cycles: cycles.notesProcessing },
    ...(cycles.notes.length > 1
      ? cycles.notes.map(({ noteId, cycles }) => ({
          label: noteId,
          cycles,
          nested: true,
          noteId,
        }))
      : []),
    { label: "Transaction script", cycles: cycles.txScript },
    { label: "Epilogue", cycles: cycles.epilogue },
    { label: "of which authentication", cycles: cycles.auth, nested: true },
  ].filter(({ cycles }) => cycles > 0);
