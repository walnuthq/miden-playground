import NextStepButton from "@/components/tutorials/next-step-button";
import { ExternalLink } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import useAccounts from "@/hooks/use-accounts";
import useTransactions from "@/hooks/use-transactions";
import type { Account } from "@/lib/types/account";
import type { Transaction, TransactionNote } from "@/lib/types/transaction";
import type { TutorialStep } from "@/lib/types/tutorial";
import { noteTargetId } from "@/lib/utils/note-target";

const Step3Content = ({
  note,
  transaction,
  walletB,
}: {
  note?: TransactionNote;
  transaction?: Transaction;
  walletB?: Account;
}) => (
  <>
    <p>
      Your send transaction has been submitted. You can inspect it by{" "}
      <TutorialLink href={`/transactions/${transaction?.id}`}>
        opening it
      </TutorialLink>{" "}
      on the transactions page.
    </p>
    <p>
      Notice how your MDN tokens have been placed in an output note created by
      the Transaction. Click the{" "}
      <TutorialLink href={`/notes/${note?.id}`}>note ID</TutorialLink> to
      inspect the Note holding your tokens.
    </p>
    <p>
      This output note is a <strong>P2ID (Pay-to-ID)</strong> note, meaning it
      can only be consumed by the Account whose ID was written into its{" "}
      <ExternalLink href="https://docs.miden.xyz/reference/protocol/note#storage">
        note storage
      </ExternalLink>{" "}
      when the send transaction was created. You can read this standard note
      script by clicking the{" "}
      <TutorialLink href="/scripts/p2id">script shortcut</TutorialLink>. Its{" "}
      <em>"Explorer"</em> tab holds the <strong>Miden Assembly (MASM)</strong>{" "}
      code the network runs: it is heavily commented and provides insights into
      the underlying Miden architecture.
    </p>
    <p>
      When you're done, click the target account ID in the{" "}
      <em>"Decoded Note Storage"</em> section to navigate to{" "}
      <TutorialLink href={`/accounts/${walletB?.identifier}`}>
        Wallet B
      </TutorialLink>
      .
    </p>
  </>
);

const Step3: TutorialStep = {
  title: "Inspect the transaction and its output note.",
  Content: () => {
    const { wallets } = useAccounts();
    const walletA = wallets.find(({ name }) => name === "Wallet A");
    const walletB = wallets.find(({ name }) => name === "Wallet B");
    const { transactions } = useTransactions();
    // The send: Wallet A's transaction whose output note pays Wallet B.
    const transaction = transactions.find(({ accountId, outputNotes }) => {
      const [outputNote] = outputNotes;
      return (
        accountId === walletA?.id &&
        !!outputNote &&
        noteTargetId(outputNote) === walletB?.id
      );
    });
    const note = transaction?.outputNotes[0];
    return (
      <Step3Content transaction={transaction} note={note} walletB={walletB} />
    );
  },
  NextStepButton,
};

export default Step3;
