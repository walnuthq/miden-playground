import { useMiden } from "@miden-sdk/react";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import CopyButton from "@/components/lib/copy-button";
import NextStepButton from "@/components/tutorials/next-step-button";
import { BulletList, ButtonName } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import SignerKeyAlert from "@/components/tutorials/wallet-backup-using-miden-guardian/signer-key-alert";
import useAccounts from "@/hooks/use-accounts";
import useMultisig from "@/hooks/use-multisig";
import useNetwork from "@/hooks/use-network";
import { GUARDIAN_WALLET_CODE } from "@/lib/constants";
import type { TutorialStep } from "@/lib/types/tutorial";

const useCompleted = () => {
  const { multisigs } = useAccounts();
  const [multisig] = multisigs;
  const nonce = multisig?.nonce ?? 0;
  return nonce > 0;
};

// The signer key of the guardian wallet step 5 deleted from the Playground:
// the client store still holds the account, and the keystore its key
// (a soft loss, so a reader who didn't save the key isn't stranded).
const useLostSignerKey = () => {
  const { client } = useMiden();
  const { networkId } = useNetwork();
  const { readSignerKeyHex } = useMultisig();
  const [signerKey, setSignerKey] = useState("");
  useEffect(() => {
    if (!client) {
      return;
    }
    let cancelled = false;
    const read = async () => {
      const accounts = await client.getAccounts();
      const multisig = accounts.find(
        (account) => account.codeCommitment().toHex() === GUARDIAN_WALLET_CODE,
      );
      if (!multisig) {
        return;
      }
      const key = await readSignerKeyHex(multisig.id().toString());
      if (!cancelled && key) {
        setSignerKey(key);
      }
    };
    read().catch(() => {});
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- read again on a network change only.
  }, [client, networkId]);
  return signerKey;
};

const Step6: TutorialStep = {
  title: "Restore your guardian wallet.",
  Content: () => {
    const completed = useCompleted();
    const signerKey = useLostSignerKey();
    return (
      <>
        <SignerKeyAlert />
        <p>
          Oh no! You lost your phone and your guardian wallet's state is gone
          forever… or is it?
        </p>
        <p>
          Luckily, Miden Guardian holds a backup of its latest state: all you
          need is the <strong>signer key</strong> you saved in step 2. Miden
          Guardian finds the guardian wallet that key controls, and the key
          proves to it that you're allowed to fetch its state.
        </p>
        <p>
          On the <TutorialLink href="/accounts">accounts page</TutorialLink>,
          click the <ButtonName icon={Plus}>Create new account</ButtonName>{" "}
          button and select the <em>"Restore guardian wallet"</em> option.
        </p>
        <p>
          A dialog asks for a name and the signer key. If you didn't save the
          key, here it is:
        </p>
        <BulletList>
          <li>
            <p>
              <strong>Name</strong>: Guardian Wallet{" "}
              <CopyButton content="Copy Account Name" copy="Guardian Wallet" />
            </p>
          </li>
          <li>
            <p>
              <strong>Signer key</strong>:{" "}
              <CopyButton
                content="Copy Signer Key"
                copy={signerKey}
                disabled={!signerKey}
              />
            </p>
          </li>
        </BulletList>
        {signerKey && (
          <p className="font-mono text-sm break-all">{signerKey}</p>
        )}
        <p>
          Click <em>"Restore"</em>: the Playground fetches the latest state of
          your guardian wallet from Miden Guardian, including the tokens you
          received in the previous steps.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Restore your guardian wallet."
          titleWhenCompleted="Your guardian wallet has been restored."
          description={
            <p>
              Click the <ButtonName icon={Plus}>Create new account</ButtonName>{" "}
              button on the accounts page, select the{" "}
              <em>"Restore guardian wallet"</em> option and paste your signer
              key.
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

export default Step6;
