import useAccounts from "@/hooks/use-accounts";
import useTransactions from "@/hooks/use-transactions";
import { noteTargetId } from "@/lib/utils/note-target";

// The tutorial's accounts, found by the names its setup gives them
// (components/tutorials/use-tutorial-setup.ts), and the send the user
// submits: Wallet A's transaction whose first output note pays Wallet B.
const useTransfer = () => {
  const { faucets, wallets } = useAccounts();
  const { transactions } = useTransactions();
  const faucet = faucets.find(({ name }) => name === "MDN Faucet");
  const walletA = wallets.find(({ name }) => name === "Wallet A");
  const walletB = wallets.find(({ name }) => name === "Wallet B");
  const send = transactions.find(({ accountId, outputNotes }) => {
    const [outputNote] = outputNotes;
    return (
      accountId === walletA?.id &&
      !!outputNote &&
      noteTargetId(outputNote) === walletB?.id
    );
  });
  return { faucet, walletA, walletB, send };
};

export default useTransfer;
