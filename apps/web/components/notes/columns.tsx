import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { CircleCheckBig, MoreVertical } from "lucide-react";
import { Link } from "react-router";
import { toast } from "sonner";
import AccountAddress from "@/components/lib/account-address";
import useAccounts from "@/hooks/use-accounts";
import useConsumeNotes from "@/hooks/use-consume-notes";
import useNoteScript from "@/hooks/use-note-script";
import type { DataTableFeatures } from "@/lib/table";
import { type InputNote, noteStates } from "@/lib/types/note";
import { formatId } from "@/lib/utils";
import { executionError } from "@/lib/utils/execution-error";
import { noteConsumed } from "@/lib/utils/note";
import { swapOrder } from "@/lib/utils/swap-order";
import { accountAddress } from "@/lib/web-client";

const InputNoteSenderCell = ({ inputNote }: { inputNote: InputNote }) => {
  const { accounts } = useAccounts();
  const sender = accounts.find(({ id }) => id === inputNote.senderId);
  const senderAddress = accountAddress(inputNote.senderId);
  return (
    <AccountAddress
      account={{ name: sender?.name ?? "", address: senderAddress }}
      withName={!!sender}
      withLink={!!sender}
    />
  );
};

const InputNoteScriptCell = ({ inputNote }: { inputNote: InputNote }) => {
  const script = useNoteScript(inputNote);
  return script ? (
    <Link
      className="text-primary font-medium underline underline-offset-4 flex items-center gap-2"
      to={`/scripts/${script.id}`}
      // The row links to the note: follow this link instead.
      onClick={(event) => event.stopPropagation()}
    >
      {script.name}
      <CircleCheckBig color="var(--color-green-500)" className="size-4" />
    </Link>
  ) : (
    <span className="text-muted-foreground">Unknown</span>
  );
};

const InputNoteActionsCell = ({ inputNote }: { inputNote: InputNote }) => {
  const { accounts, isAuthorized } = useAccounts();
  const { consumeNote } = useConsumeNotes();
  const targetAccount = accounts.find(({ consumableNoteIds }) =>
    consumableNoteIds.includes(inputNote.id),
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className="size-8 p-0" />}
      >
        <span className="sr-only">Open menu</span>
        <MoreVertical className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-auto" align="end">
        {/* An order never goes through a plain consume. */}
        {!noteConsumed(inputNote) &&
          !swapOrder(inputNote) &&
          targetAccount &&
          isAuthorized(targetAccount) && (
            <DropdownMenuItem
              onClick={async () => {
                try {
                  await consumeNote({ account: targetAccount, inputNote });
                } catch (error) {
                  console.error(error);
                  toast.error("Transaction failed.", {
                    description: executionError(error).message,
                  });
                }
              }}
            >
              Consume note
            </DropdownMenuItem>
          )}
        <DropdownMenuItem disabled onClick={() => {}}>
          Export note
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

// Columns the table hides on phones (`mobileColumnClassName`).
export const mobileHiddenColumns = ["type", "script", "tag", "senderId"];

export const columns: ColumnDef<DataTableFeatures, InputNote>[] = [
  {
    accessorKey: "id",
    header: "ID",
    cell: ({ row }) => formatId(row.original.id),
  },
  {
    accessorKey: "type",
    header: "Storage mode",
    cell: ({ row }) => (
      <Badge
        variant={row.original.type === "public" ? "default" : "destructive"}
        className="capitalize"
      >
        {row.original.type}
      </Badge>
    ),
  },
  {
    accessorKey: "state",
    header: "State",
    cell: ({ row }) => noteStates[row.original.state],
  },
  {
    id: "script",
    header: "Script",
    cell: ({ row }) => <InputNoteScriptCell inputNote={row.original} />,
  },
  {
    accessorKey: "tag",
    header: "Tag",
  },
  {
    accessorKey: "senderId",
    header: "Sender",
    cell: ({ row }) => <InputNoteSenderCell inputNote={row.original} />,
  },
  {
    id: "actions",
    cell: ({ row }) => <InputNoteActionsCell inputNote={row.original} />,
  },
];
