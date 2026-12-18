import AccountAddress from "@/components/lib/account-address";
import FungibleAssetsTable from "@/components/lib/fungible-assets-table";
import DecodedNoteStorageTable from "@/components/note/decoded-note-storage-table";
import NoteInformationTable from "@/components/note/note-information-table";
import NoteStorageTable from "@/components/note/note-storage-table";
import SwapOrderInformation from "@/components/note/swap-order-information";
import useScripts from "@/hooks/use-scripts";
import type { InputNote } from "@/lib/types/note";
import type { Script } from "@/lib/types/script";
import { noteTargetId } from "@/lib/utils/note-target";
import { swapOrder } from "@/lib/utils/swap-order";

const NoteInformation = ({
  inputNote,
  serverNoteScript,
}: {
  inputNote: InputNote;
  serverNoteScript: Script | null;
}) => {
  const { scripts } = useScripts();
  const script =
    scripts.find(({ id }) => id === inputNote.scriptId) ?? serverNoteScript;
  // A P2ID or P2IDE note's target: "" for any other note.
  const targetId = noteTargetId(inputNote);
  const payment =
    inputNote.standard?.kind === "pswap" ? undefined : inputNote.standard;
  const order = swapOrder(inputNote);
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
          Note Information
        </h4>
        <NoteInformationTable inputNote={inputNote} script={script} />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center">
          <div>
            <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
              Note Assets
            </h4>
            {inputNote.fungibleAssets.length === 0 && (
              <p className="text-muted-foreground text-sm">
                This note has no assets.
              </p>
            )}
          </div>
        </div>
        {inputNote.fungibleAssets.length > 0 && (
          <FungibleAssetsTable fungibleAssets={inputNote.fungibleAssets} />
        )}
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center">
          <div>
            <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
              Raw Note Storage
            </h4>
            {inputNote.fungibleAssets.length === 0 && (
              <p className="text-muted-foreground text-sm">
                This note has no storage.
              </p>
            )}
          </div>
        </div>
        {inputNote.storage.length > 0 && (
          <NoteStorageTable storage={inputNote.storage} />
        )}
      </div>
      {/* TODO: better decoded note storage using inputNote.scriptId */}
      {targetId !== "" && (
        <div className="flex flex-col gap-2">
          <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
            Decoded Note Storage
          </h4>
          <DecodedNoteStorageTable
            storage={[
              {
                key: "Target Account ID",
                value: <AccountAddress id={targetId} />,
              },
              ...(payment?.reclaimHeight === undefined
                ? []
                : [{ key: "Reclaim Height", value: payment.reclaimHeight }]),
              ...(payment?.timelockHeight === undefined
                ? []
                : [{ key: "Timelock Height", value: payment.timelockHeight }]),
            ]}
          />
        </div>
      )}
      {order && <SwapOrderInformation inputNote={inputNote} order={order} />}
    </div>
  );
};

export default NoteInformation;
