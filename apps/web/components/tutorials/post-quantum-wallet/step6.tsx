import NextTutorialButton from "@/components/tutorials/next-tutorial-button";
import {
  BREAD_FALCON_DEMO_URL,
  PQAI_ROADMAP_URL,
} from "@/components/tutorials/post-quantum-wallet/links";
import { useOnWalletPage } from "@/components/tutorials/post-quantum-wallet/use-post-quantum-wallet";
import WalletPageLink from "@/components/tutorials/post-quantum-wallet/wallet-page-link";
import {
  BulletList,
  ExternalLink,
  InlineCode,
} from "@/components/tutorials/prose";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// No action but a visit: the wallet's page shows the result. A key changed
// back afterwards (the optional try below) leaves it done.
const useCompleted = useOnWalletPage;

const Step6: TutorialStep = {
  title: "Check the result.",
  Content: () => {
    const completed = useCompleted();
    return (
      <>
        <p>
          <WalletPageLink>Open your wallet's page</WalletPageLink>:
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
              upgrade. Falcon's security rests on lattice problems, not on the
              elliptic curves ECDSA uses, and it is designed to resist quantum
              computers. No scheme is safe for good, and Miden is evaluating
              hash-based ones so that accounts don't all depend on one family.
              What matters as much is that the wallet can change scheme again,
              should Falcon ever need replacing: click the{" "}
              <em>"Change signing key"</em> button once more to switch back to
              ECDSA, this time signed by the Falcon key.
            </p>
            <p>
              A wallet's key is one part of the picture. Miden's Transaction
              proofs are hash-based, so they were built to withstand quantum
              attacks from the start, but validators still sign blocks with
              ECDSA, some encryption still relies on elliptic curves, and a
              bridge also depends on the chain at its other end.{" "}
              <ExternalLink href={PQAI_ROADMAP_URL}>
                Miden's roadmap
              </ExternalLink>{" "}
              lists what's left.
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
            <p>
              Do you use Bread Wallet? Check which signature scheme your account
              signs with: new accounts start on ECDSA. A guarded account, one
              backed up with Miden Guardian, can already switch to Falcon and
              keep its address, while the Guardian keeps its ECDSA signature:{" "}
              <ExternalLink href={BREAD_FALCON_DEMO_URL}>
                watch the demo
              </ExternalLink>
              . The switch is optional. Bread's single-signature accounts are
              next on Miden's roadmap.
            </p>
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
