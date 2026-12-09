import NextStepButton from "@/components/tutorials/next-step-button";
import usePostQuantumWallet, {
  useUpgraded,
  useUpgradedWithoutKeyChange,
} from "@/components/tutorials/post-quantum-wallet/use-post-quantum-wallet";
import WalletPageLink from "@/components/tutorials/post-quantum-wallet/wallet-page-link";
import { BulletList, InlineCode } from "@/components/tutorials/prose";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// From the wallet's code, not the dialog (the user can cancel it): it runs
// the script and has set_public_key.
const useCompleted = useUpgraded;

const Step4: TutorialStep = {
  title: "Upgrade the wallet to it.",
  Content: () => {
    const completed = useCompleted();
    const { script } = usePostQuantumWallet();
    const name = script?.name ?? "your script";
    const otherBuild = useUpgradedWithoutKeyChange();
    return (
      <>
        <p>
          <WalletPageLink>Open your wallet's page</WalletPageLink> and, in the{" "}
          <em>"Information"</em> tab, click the <em>"Upgrade"</em> button next
          to the code commitment. In the dialog, select your script,{" "}
          <strong>{name}</strong>, as the <strong>Auth Component</strong>. The
          dialog builds the wallet's new code, with your script in place of
          Single Sig, and shows:
        </p>
        <BulletList>
          <li>
            The <strong>storage layout</strong> check: the new code must declare
            the slots the wallet's storage has, and no others. Yours declares
            Single Sig's two.
          </li>
          <li>
            The two <strong>code commitments</strong>: the hash of the code the
            wallet runs, and of the code it will run.
          </li>
        </BulletList>
        <p>
          Click the <em>"Preview"</em> button. The Playground executes a
          Transaction that calls the Upgrade Manager's{" "}
          <strong>
            <InlineCode>upgrade</InlineCode>
          </strong>{" "}
          procedure with the new code. Single Sig is still the wallet's
          authentication component for this Transaction, so your ECDSA key signs
          it. Then click the <em>"Upgrade"</em> button.
        </p>
        <p>
          An upgrade replaces code only: the address, the storage and the assets
          stay as they are. The key in{" "}
          <strong>
            <InlineCode>pub_key</InlineCode>
          </strong>{" "}
          is still your ECDSA key, and it signs for the new code as it did for
          the old.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Upgrade your wallet to your authentication component."
          titleWhenCompleted="Your wallet runs your authentication component."
          description={
            <p>
              On your wallet's page, click the <em>"Upgrade"</em> button, select{" "}
              <strong>{name}</strong> as the <strong>Auth Component</strong>,
              then click the <em>"Preview"</em> button, then the{" "}
              <em>"Upgrade"</em> button.
            </p>
          }
          hint={
            otherBuild && (
              <p>
                Your wallet runs a build of <strong>{name}</strong> whose{" "}
                <strong>
                  <InlineCode>set_public_key</InlineCode>
                </strong>{" "}
                isn't the example's. Compile the example unchanged (step 3),
                then upgrade the wallet again: the <em>"Upgrade"</em> button is
                still there.
              </p>
            )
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
