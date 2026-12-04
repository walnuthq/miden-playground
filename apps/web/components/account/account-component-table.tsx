import { Badge } from "@workspace/ui/components/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@workspace/ui/components/table";
import { useIsMobile } from "@workspace/ui/hooks/use-mobile";
import type { ReactNode } from "react";
import { Link } from "react-router";
import ProceduresTable from "@/components/account/procedures-table";
import StorageSlotsTable from "@/components/account/storage-slots-table";
import type { AccountCodeStatus } from "@/hooks/use-account-code-status";
import type { Account } from "@/lib/types/account";
import type { Script } from "@/lib/types/script";
import {
  componentStorageSlots,
  componentTitle,
} from "@/lib/utils/account-components";

// A row holding a nested table. On a phone the label goes above the table
// rather than beside it, which leaves the nested table the whole width. Its
// cell's `max-w-0` keeps the nested table from widening this one: the nested
// table scrolls horizontally inside its own container instead, so its last
// column (the procedures' Invoke buttons) isn't pushed off-screen.
const NestedTableRow = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => {
  const isMobile = useIsMobile();
  return isMobile ? (
    <>
      <TableRow className="border-b-0 hover:bg-transparent">
        <TableCell colSpan={2} className="pb-0">
          {label}
        </TableCell>
      </TableRow>
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={2} className="max-w-0">
          {children}
        </TableCell>
      </TableRow>
    </>
  ) : (
    <TableRow>
      <TableCell>{label}</TableCell>
      <TableCell className="w-full max-w-0">{children}</TableCell>
    </TableRow>
  );
};

// One of an account's components: its script, the account's slots that
// belong to it, and its procedures.
const AccountComponentTable = ({
  account,
  script,
  codeStatus,
  fromRegistry,
}: {
  account: Account;
  script: Script;
  codeStatus: AccountCodeStatus;
  // A package the registry verified for the account's code, not one of the
  // workspace's scripts.
  fromRegistry: boolean;
}) => {
  const storageSlots = componentStorageSlots(script, account.storage);
  const stale = codeStatus.staleComponents.includes(script.id);
  return (
    <div className="rounded-md border">
      <Table>
        <TableBody>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell className="whitespace-normal">
              <div className="flex flex-wrap items-center gap-2">
                {componentTitle(script)}
                {stale && <Badge variant="destructive">Out of date</Badge>}
                {fromRegistry && (
                  <Badge variant="secondary">Verified build</Badge>
                )}
              </div>
              {fromRegistry && (
                <p className="mt-1 text-xs text-muted-foreground">
                  The build this account runs, as verified on the registry.
                </p>
              )}
              {stale && (
                <p className="mt-1 text-xs text-muted-foreground">
                  The account runs an older build of this script.{" "}
                  {codeStatus.upgradable
                    ? "Upgrade it from the Code commitment row of the Information tab."
                    : "Deploy a new account to run this build."}
                </p>
              )}
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Script</TableCell>
            <TableCell>
              <Link
                className="text-primary font-medium underline underline-offset-4"
                to={`/scripts/${script.id}`}
              >
                {script.name}
              </Link>
            </TableCell>
          </TableRow>
          {storageSlots.length > 0 && (
            <NestedTableRow label="Storage Slots">
              <StorageSlotsTable
                storage={account.storage}
                storageSlots={storageSlots}
              />
            </NestedTableRow>
          )}
          {script.procedureExports.length > 0 && (
            <NestedTableRow label="Procedures">
              <ProceduresTable
                account={account}
                script={script}
                missingRoots={codeStatus.missingRoots}
              />
            </NestedTableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
};

export default AccountComponentTable;
