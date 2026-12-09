import NextStepButton from "@/components/tutorials/next-step-button";
import usePostQuantumWallet, {
  useSwitched,
} from "@/components/tutorials/post-quantum-wallet/use-post-quantum-wallet";
import { BulletList, InlineCode } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// From the wallet's storage, as the sync brings it: its `scheme` slot says
// Falcon.
const useCompleted = useSwitched;

const Step5: TutorialStep = {
  title: "Switch to Falcon.",
  Content: () => {
    const completed = useCompleted();
    const { wallet } = usePostQuantumWallet();
    return (
      <>
        <p>
          The wallet's code now has{" "}
          <strong>
            <InlineCode>set_public_key</InlineCode>
          </strong>
          , so{" "}
          {wallet ? (
            <TutorialLink href={`/accounts/${wallet.identifier}`}>
              its page
            </TutorialLink>
          ) : (
            "its page"
          )}{" "}
          has a <em>"Change signing key"</em> button in the{" "}
          <em>"Signature scheme"</em> row of the <em>"Information"</em> tab.
          Click it, keep <strong>Falcon</strong> as the signature scheme, and
          click the <em>"Preview"</em> button.
        </p>
        <p>
          The Playground generates a Falcon key and executes a Transaction that
          calls{" "}
          <strong>
            <InlineCode>set_public_key</InlineCode>
          </strong>{" "}
          with its commitment and the scheme id <strong>2</strong>. The preview
          shows:
        </p>
        <BulletList>
          <li>The new key's commitment.</li>
          <li>
            Two storage changes:{" "}
            <strong>
              <InlineCode>pub_key</InlineCode>
            </strong>{" "}
            gets the new commitment, and{" "}
            <strong>
              <InlineCode>scheme</InlineCode>
            </strong>{" "}
            goes from <strong>1</strong> to <strong>2</strong>.
          </li>
        </BulletList>
        <p>
          Click the <em>"Change key"</em> button. The Falcon key is kept in this
          browser, next to the ECDSA one, and the Transaction is submitted,
          signed by the ECDSA key: the old key signs the change to the new one.
          Every Transaction after it is signed by the Falcon key.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Change your wallet's key to a Falcon key."
          titleWhenCompleted="Your wallet signs with a Falcon key."
          description={
            <p>
              On your wallet's page, click the <em>"Change signing key"</em>{" "}
              button, then the <em>"Preview"</em> button with{" "}
              <strong>Falcon</strong> selected, then the <em>"Change key"</em>{" "}
              button.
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

export default Step5;
