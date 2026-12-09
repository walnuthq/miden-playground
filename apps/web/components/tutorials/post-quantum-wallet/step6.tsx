import NextTutorialButton from "@/components/tutorials/next-tutorial-button";
import usePostQuantumWallet, {
  useOnWalletPage,
} from "@/components/tutorials/post-quantum-wallet/use-post-quantum-wallet";
import { BulletList, InlineCode } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// No action but a visit: the wallet's page shows the result. A key changed
// back afterwards (the optional try below) leaves it done.
const useCompleted = useOnWalletPage;

const Step6: TutorialStep = {
  title: "Check the result.",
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
          :
        </p>
        <BulletList>
          <li>
            Its address is the one it was created with: the URL of the page
            hasn't changed either. Any assets it held would still be there.
          </li>
          <li>
            In the <em>"Information"</em> tab, the <em>"Signature scheme"</em>{" "}
            row says <strong>Falcon</strong>.
          </li>
          <li>
            In the <em>"Components"</em> tab,{" "}
            <strong>
              <InlineCode>scheme</InlineCode>
            </strong>{" "}
            is <strong>2</strong> and{" "}
            <strong>
              <InlineCode>pub_key</InlineCode>
            </strong>{" "}
            holds the Falcon key's commitment.
          </li>
        </BulletList>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Open your wallet's page."
          titleWhenCompleted="Same wallet, same address, new signature scheme."
          description={<p>Open your wallet's page from the accounts page.</p>}
        />
        {completed && (
          <>
            <p>
              Congratulations! You moved a deployed wallet from ECDSA to Falcon
              on a MockChain, without a new address and without a network
              upgrade. Falcon is a lattice-based scheme, designed to resist
              quantum computers. What matters as much is that the wallet can
              change scheme again, should Falcon ever need replacing: click the{" "}
              <em>"Change signing key"</em> button once more to switch back to
              ECDSA, this time signed by the Falcon key.
            </p>
            <p>This tutorial left out:</p>
            <BulletList>
              <li>
                Hybrid and multisig setups, where several keys or schemes sign
                together, and wallets backed up with Miden Guardian.
              </li>
              <li>
                Wallets whose keys the Playground doesn't hold, such as a
                browser extension's: their key changes are up to the wallet.
              </li>
              <li>
                Changing the storage layout: an upgrade has to keep the wallet's
                slots, which is why the new component reuses Single Sig's.
              </li>
              <li>
                Who may call{" "}
                <strong>
                  <InlineCode>set_public_key</InlineCode>
                </strong>
                : it checks nothing itself. Like any account procedure, it can
                be called by a note the wallet consumes, and the wallet's
                signature on that Transaction is what authorizes the change.
              </li>
            </BulletList>
          </>
        )}
      </>
    );
  },
  NextStepButton: () => {
    const completed = useCompleted();
    return <NextTutorialButton disabled={!completed} />;
  },
};

export default Step6;
