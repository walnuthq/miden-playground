import { Plus } from "lucide-react";
import NextStepButton from "@/components/tutorials/next-step-button";
import usePostQuantumWallet from "@/components/tutorials/post-quantum-wallet/use-post-quantum-wallet";
import {
  BulletList,
  ButtonName,
  ExternalLink,
} from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// An upgradable wallet on the built-in Single Sig whose `scheme` slot says
// ECDSA (wallet.ts): the dialog's two choices.
const useCompleted = () => {
  const { wallet } = usePostQuantumWallet();
  return !!wallet;
};

const Step1: TutorialStep = {
  title: "Create an ECDSA wallet.",
  Content: () => {
    const completed = useCompleted();
    const { mistake } = usePostQuantumWallet();
    return (
      <>
        <p>
          Signature schemes age. New attacks, and one day quantum computers, can
          make a scheme in use today unsafe. Where an account's address is
          derived from its key, an account that has to change its scheme has to
          move: a new address, and every asset sent over to it.
        </p>
        <p>
          Miden accounts work differently. How an Account authorizes its
          Transactions is{" "}
          <ExternalLink href="https://docs.miden.xyz/reference/protocol/account/components">
            account code
          </ExternalLink>
          , its <strong>authentication component</strong>, and the key it checks
          and the scheme of that key are values in the Account's storage. The
          signature is verified inside the Transaction, which is proven on your
          side, and the chain verifies the proof. Code can be upgraded and
          storage can be written, so an Account can change its signature scheme
          and keep its address, with no network upgrade.
        </p>
        <p>
          In this tutorial, you'll create a wallet that signs with an{" "}
          <strong>ECDSA</strong> key on a MockChain, upgrade its authentication
          component to one that can change its key, then switch it to a{" "}
          <strong>Falcon</strong> key, a post-quantum scheme.
        </p>
        <p>
          On the <TutorialLink href="/accounts">accounts page</TutorialLink>,
          click the <ButtonName icon={Plus}>Create new account</ButtonName>{" "}
          button at the top of the page and select the{" "}
          <em>"Create new wallet"</em> option. Then:
        </p>
        <BulletList>
          <li>
            Enter a name, for example <strong>My Wallet</strong>.
          </li>
          <li>
            Select <strong>ECDSA</strong> as the signature scheme.
          </li>
          <li>
            Check the <em>"Upgradable"</em> box. It adds the{" "}
            <strong>Upgrade Manager</strong> to the wallet's components: without
            it, its code could never be replaced.
          </li>
        </BulletList>
        <p>
          Click the <em>"Create"</em> button. The Playground generates the key,
          keeps it in this browser, creates the wallet and submits its first
          Transaction, signed by that key. The MockChain charges no fee and
          skips proving, so it's done at once.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Create an upgradable ECDSA wallet."
          titleWhenCompleted="You created an upgradable ECDSA wallet."
          description={
            <p>
              Click the <ButtonName icon={Plus}>Create new account</ButtonName>{" "}
              button at the top of the accounts page, select the{" "}
              <em>"Create new wallet"</em> option, then create a wallet with the{" "}
              <strong>ECDSA</strong> signature scheme and the{" "}
              <em>"Upgradable"</em> box checked.
            </p>
          }
          hint={
            mistake && (
              <p>
                <strong>{mistake.account.name}</strong> was created{" "}
                {mistake.falcon && mistake.notUpgradable
                  ? "with Falcon and without the Upgradable box"
                  : mistake.falcon
                    ? "with Falcon"
                    : "without the Upgradable box"}
                . Create another wallet, with <strong>ECDSA</strong> and the{" "}
                <em>"Upgradable"</em> box checked.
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

export default Step1;
