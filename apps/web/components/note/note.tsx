import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import ConsumeNoteButton from "@/components/note/consume-note-button";
import NoteInformation from "@/components/note/note-information";
import SwapOrderButtons from "@/components/note/swap-order-buttons";
import VerifyNoteScriptDialog from "@/components/note/verify-note-script-dialog";
import CreateTransactionDialog from "@/components/transactions/create-transaction-dialog";
import useAccounts from "@/hooks/use-accounts";
import useNotes from "@/hooks/use-notes";
import type { Script } from "@/lib/types/script";
import { offersPlainConsume } from "@/lib/utils/note";
import { swapOrder } from "@/lib/utils/swap-order";

const Note = ({
  id,
  serverNoteScript,
}: {
  id: string;
  serverNoteScript: Script | null;
}) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const { accounts, isAuthorized } = useAccounts();
  const { inputNotes } = useNotes();
  const inputNote = inputNotes.find((inputNote) => inputNote.id === id);
  if (!inputNote) {
    return null;
  }
  const targetAccount = accounts.find(({ consumableNoteIds }) =>
    consumableNoteIds.includes(inputNote.id),
  );
  const order = swapOrder(inputNote);
  const showConsumeNoteButton =
    offersPlainConsume(inputNote) &&
    targetAccount &&
    isAuthorized(targetAccount);
  return (
    <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
      <Tabs
        value={searchParams.get("tab") ?? "information"}
        onValueChange={(value) =>
          navigate(
            value === "information"
              ? pathname
              : `${pathname}?${new URLSearchParams({ tab: value })}`,
          )
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="information">Information</TabsTrigger>
          </TabsList>
          {showConsumeNoteButton && targetAccount && (
            <ConsumeNoteButton
              inputNote={inputNote}
              targetAccount={targetAccount}
            />
          )}
          {order && <SwapOrderButtons inputNote={inputNote} order={order} />}
        </div>
        <TabsContent value="information">
          <NoteInformation
            inputNote={inputNote}
            serverNoteScript={serverNoteScript}
          />
        </TabsContent>
      </Tabs>
      <CreateTransactionDialog />
      <VerifyNoteScriptDialog />
    </div>
  );
};

export default Note;
