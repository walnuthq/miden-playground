import { AccountId as WasmAccountId } from "@miden-sdk/miden-sdk";
import { useSyncState } from "@miden-sdk/react";
import { Plus } from "lucide-react";
import NextStepButton from "@/components/tutorials/next-step-button";
import { ButtonName, InlineCode } from "@/components/tutorials/prose";
import useNoteScript from "@/components/tutorials/timelock-p2id-note/use-note-script";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useAccounts from "@/hooks/use-accounts";
import useNotes from "@/hooks/use-notes";
import type { TutorialStep } from "@/lib/types/tutorial";
import {
  accountIdFromPrefixSuffix,
  getIdentifierPart,
} from "@/lib/utils/account";

// A committed public note from the connected wallet, running the user's script
// (a note takes its `scriptId` from the script whose entry point is its script
// root) and targeted at the Test Wallet: the first two storage items are the
// target account's id, prefix then suffix. That is the layout of the
// tutorial's own note script, not of a standard note: read by hand here, not
// with `noteTargetId`, which decodes P2ID and P2IDE notes (suffix first).
const useCompleted = () => {
  const { connectedWallet, wallets } = useAccounts();
  const { inputNotes } = useNotes();
  const script = useNoteScript();
  const testWallet = wallets.find(({ name }) => name === "Test Wallet");
  const note = inputNotes.find(
    ({ senderId, scriptId, storage, state, type }) =>
      !!script &&
      scriptId === script.id &&
      senderId === connectedWallet?.id &&
      accountIdFromPrefixSuffix(storage[0] ?? "", storage[1] ?? "") ===
        testWallet?.id &&
      state === "committed" &&
      type === "public",
  );
  return !!note;
};

// The edited note has no typed storage form: a note script loses its
// template's schema on any edit (decision 3 of spec/remove-rust.md), so the
// storage items are entered as raw felts, in the order the script reads them.
const Step4Content = ({
  accountIdPrefix,
  accountIdSuffix,
  address,
  syncHeight,
}: {
  accountIdPrefix: string;
  accountIdSuffix: string;
  address: string;
  syncHeight: number;
}) => (
  <>
    <p>
      Now that your note script is compiled, let's create the Note by executing
      a Transaction. Your wallet signs this Transaction, so make sure it's
      connected to the Playground before continuing.
    </p>
    <p>
      From the <TutorialLink href="/notes">notes page</TutorialLink>, click the{" "}
      <ButtonName icon={Plus}>Add note</ButtonName> button and select the{" "}
      <em>"Create note"</em> option.
    </p>
    <p>
      A <em>"Create Note"</em> dialog shows up to help you configure the note
      creation transaction. Set the recipient account to the{" "}
      <strong>Test Wallet</strong> that was created for you, select your script
      and leave the note type set to <strong>Public</strong>.
    </p>
    <p>
      The Note is created by your wallet, so it must carry some of your assets:
      click the <em>"Add note assets"</em> button, select <strong>USDCX</strong>{" "}
      as the asset and enter an amount of <strong>1 at most</strong>. USDCx is
      also the asset used to pay transaction fees on testnet, so you need to
      keep enough of it in your wallet to cover them.
    </p>
    <p>
      The final step is to fill in the note storage of your custom note. The
      storage items have no names in your script, only addresses, so the dialog
      can't tell what each one is: you enter them as raw Felts, in the order of
      their addresses. Click the <em>"Add note storage"</em> button three times
      to add three storage items.
    </p>
    <p>
      The first two storage items are the target Account ID, its prefix then its
      suffix: use the{" "}
      <TutorialLink href={`/accounts/${address}`}>Test Wallet</TutorialLink>'s
      Account ID prefix <strong>{accountIdPrefix}</strong> and suffix{" "}
      <strong>{accountIdSuffix}</strong>. Your script checks the consuming
      account against these two items, not against the recipient account you
      selected, which only tells the Test Wallet that the Note is meant for it.
    </p>
    <p>
      The third storage item is the timelock height, at{" "}
      <strong>
        <InlineCode>TIMELOCK_HEIGHT_PTR</InlineCode>
      </strong>
      : you can set it to any future block height, for example{" "}
      <strong>{syncHeight}</strong>.
    </p>
    <p>
      Before creating it, you can click the <em>"Preview consumption"</em>{" "}
      button to see what the Note will do: the Playground runs it locally, as if
      the Test Wallet consumed it now. The timelock height is still in the
      future, so the preview fails on your assertion, which is what the timelock
      is for. It doesn't stop you from creating the Note, and nothing is
      submitted.
    </p>
    <p>
      Once you're done, click the <em>"Create"</em> button and confirm the
      Transaction in your wallet.
    </p>
  </>
);

const Step4: TutorialStep = {
  title: "Create the timelocked note.",
  Content: () => {
    const { wallets } = useAccounts();
    const { syncHeight } = useSyncState();
    const completed = useCompleted();
    const testWallet = wallets.find(({ name }) => name === "Test Wallet");
    const accountId = testWallet
      ? WasmAccountId.fromHex(testWallet.id)
      : undefined;
    return (
      <>
        <Step4Content
          address={getIdentifierPart(testWallet?.address ?? "")}
          accountIdPrefix={accountId?.prefix().toString() ?? ""}
          accountIdSuffix={accountId?.suffix().toString() ?? ""}
          syncHeight={syncHeight + 43200}
        />
        <TutorialStepAlert
          completed={completed}
          title="Action required: Create the Note."
          titleWhenCompleted="You created the timelocked P2ID note."
          description={
            <p>
              Create a Note from your script with the <em>"Create Note"</em>{" "}
              dialog, then confirm the Transaction in your wallet.
            </p>
          }
        />
      </>
    );
  },
  NextStepButton: () => {
    const completed = useCompleted();
    return <NextStepButton disabled={!completed} />;
  },
};

export default Step4;
