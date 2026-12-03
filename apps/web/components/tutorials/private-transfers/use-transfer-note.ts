import useGlobalContext from "@/components/global-context/hook";
import useAccounts from "@/hooks/use-accounts";
import useNotes from "@/hooks/use-notes";
import { P2ID_NOTE_CODE } from "@/lib/constants";
import { noteTargetId } from "@/lib/utils/note-target";

// The private P2ID note sent by the Bread Wallet to the Para Wallet during this
// tutorial. Starting the tutorial resets the client store, which then fetches
// the Para Wallet's private notes again from the note transport layer, so notes
// from a previous run are told apart by their inclusion block.
const useTransferNote = () => {
  const { tutorialStartBlockNum } = useGlobalContext();
  const { wallets } = useAccounts();
  const { inputNotes } = useNotes();
  const breadWallet = wallets.find(({ name }) => name === "Bread Wallet");
  const paraWallet = wallets.find(({ name }) => name === "Para Wallet");
  return inputNotes.find(
    (inputNote) =>
      !!breadWallet &&
      !!paraWallet &&
      inputNote.senderId === breadWallet.id &&
      inputNote.scriptRoot === P2ID_NOTE_CODE &&
      noteTargetId(inputNote) === paraWallet.id &&
      inputNote.type === "private" &&
      inputNote.blockNum > tutorialStartBlockNum,
  );
};

export default useTransferNote;
