import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import ProceduresTableRow, {
  canInvokeProcedure,
} from "@/components/account/procedures-table-row";
import type { Account } from "@/lib/types/account";
import type { Script } from "@/lib/types/script";

const ProceduresTable = ({
  account,
  script,
  missingRoots,
}: {
  account: Account;
  script: Script;
  // The roots the account's code lacks: an older build runs there.
  missingRoots: string[];
}) => {
  // The second column holds a procedure's Invoke button and result, or says
  // that the account's code lacks it: on an authentication component too,
  // which has no Invoke.
  const showResultColumn = script.procedureExports.some(
    (procedureExport) =>
      canInvokeProcedure({ account, script, procedureExport }) ||
      missingRoots.includes(procedureExport.digest),
  );
  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-45">Name</TableHead>
            {showResultColumn && <TableHead>Result</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {script.procedureExports.map((procedureExport) => (
            <ProceduresTableRow
              key={procedureExport.path}
              account={account}
              script={script}
              procedureExport={procedureExport}
              showResultColumn={showResultColumn}
              missing={missingRoots.includes(procedureExport.digest)}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

export default ProceduresTable;
