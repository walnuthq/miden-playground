import type { ExecutedTransaction as WasmExecutedTransactionType } from "@miden-sdk/miden-sdk";
import { useMemo } from "react";
import NoteId from "@/components/lib/note-id";
import { transactionCycles } from "@/lib/simulation/run";
import { cycleRows, formatCycles } from "@/lib/utils/cycles";

// What an executed transaction cost to run: the VM cycles in total, then per
// phase, as the SDK measured them (`ExecutedTransaction.measurements()`).
const TransactionCycles = ({
  executedTransaction,
  noAuth,
}: {
  executedTransaction: WasmExecutedTransactionType;
  // Whether it ran on the simulated account, whose No Auth stands in for the
  // authentication of the account the script is written for.
  noAuth?: boolean;
}) => {
  const cycles = useMemo(
    () => transactionCycles(executedTransaction),
    [executedTransaction],
  );
  return (
    <>
      <h5 className="font-semibold">Cycles:</h5>
      <p>
        <strong>{formatCycles(cycles.total)}</strong> VM cycles in total.
      </p>
      {noAuth && (
        <p className="text-muted-foreground text-sm">
          The simulated account has no authentication: an account that checks a
          signature spends far more cycles on it.
        </p>
      )}
      <dl className="grid grid-cols-[minmax(0,auto)_auto] justify-start gap-x-6 gap-y-1">
        {cycleRows(cycles).map(({ label, cycles, nested, noteId }) => (
          <div key={noteId ?? label} className="contents">
            <dt
              className={
                nested ? "text-muted-foreground min-w-0 pl-4" : "min-w-0"
              }
            >
              {noteId ? <NoteId noteId={noteId} /> : label}
            </dt>
            <dd className="text-right tabular-nums">{formatCycles(cycles)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
};

export default TransactionCycles;
