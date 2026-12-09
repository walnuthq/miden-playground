import NextStepButton from "@/components/tutorials/next-step-button";
import usePostQuantumWallet, {
  useOnWalletPage,
} from "@/components/tutorials/post-quantum-wallet/use-post-quantum-wallet";
import { BulletList, InlineCode } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// No action but a visit: the wallet's page shows how it signs.
const useCompleted = useOnWalletPage;

const Step2: TutorialStep = {
  title: "See how it signs.",
  Content: () => {
    const completed = useCompleted();
    const { wallet } = usePostQuantumWallet();
    return (
      <>
        <p>
          {wallet ? (
            <TutorialLink href={`/accounts/${wallet.identifier}`}>
              Open your wallet's page
            </TutorialLink>
          ) : (
            "Open your wallet's page"
          )}
          . In the <em>"Information"</em> tab, the <em>"Signature scheme"</em>{" "}
          row says <strong>ECDSA</strong>. Then click the <em>"Components"</em>{" "}
          tab:
        </p>
        <BulletList>
          <li>
            <strong>Single Sig</strong> is the wallet's authentication
            component. Its{" "}
            <strong>
              <InlineCode>auth_tx</InlineCode>
            </strong>{" "}
            procedure runs at the end of every Transaction and checks its
            signature against two storage slots:{" "}
            <strong>
              <InlineCode>pub_key</InlineCode>
            </strong>
            , the commitment of the key that signs, and{" "}
            <strong>
              <InlineCode>scheme</InlineCode>
            </strong>
            , that key's scheme: <strong>1</strong> for ECDSA,{" "}
            <strong>2</strong> for Falcon. Falcon wallets run the same code,
            only these two values differ.
          </li>
          <li>
            Single Sig has no other procedure: nothing in the wallet's code can
            write these two slots, so as it is, the wallet signs with this ECDSA
            key forever.
          </li>
          <li>
            The <strong>Upgrade Manager</strong>'s{" "}
            <strong>
              <InlineCode>upgrade</InlineCode>
            </strong>{" "}
            procedure can replace the wallet's code. Who may call it is up to
            the authentication component: here, the holder of the ECDSA key.
          </li>
        </BulletList>
        <p>
          So the way out is an upgrade: replace Single Sig with an
          authentication component that checks signatures the same way, and has
          a procedure to change the two slots.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Open your wallet's page."
          titleWhenCompleted="Your wallet signs with an ECDSA key."
          description={<p>Open your wallet's page from the accounts page.</p>}
        />
      </>
    );
  },
  NextStepButton: () => {
    const completed = useCompleted();
    return <NextStepButton disabled={!completed} />;
  },
};

export default Step2;
