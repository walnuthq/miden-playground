import { Plus } from "lucide-react";
import { useLocation } from "react-router";
import NextStepButton from "@/components/tutorials/next-step-button";
import {
  BulletList,
  ButtonName,
  ExternalLink,
} from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useAccounts from "@/hooks/use-accounts";
import type { TutorialStep } from "@/lib/types/tutorial";

const useCompleted = () => {
  const { pathname } = useLocation();
  const { multisigs } = useAccounts();
  const [multisig] = multisigs;
  return !!multisig && pathname === `/accounts/${multisig.identifier}`;
};

const Step1: TutorialStep = {
  title: "Deploy a guardian wallet.",
  Content: () => {
    const completed = useCompleted();
    return (
      <>
        <p>
          In this tutorial, you'll protect your funds with{" "}
          <ExternalLink href="https://docs.miden.xyz/builder/miden-guardian/">
            Miden Guardian
          </ExternalLink>
          , an off-chain service that backs up and syncs private account state
          without being able to move your funds.
        </p>
        <p>
          In the previous tutorial, you saw that the state of a{" "}
          <strong>Private</strong> account stays on your device: only a
          commitment to it is stored on-chain. The flip side is that{" "}
          <strong>losing this state means losing your funds</strong>, just like
          losing a private key. If your private wallet lives on your phone and
          you lose your phone, your assets are gone with it.
        </p>
        <p>
          Miden Guardian solves this by keeping an up-to-date backup of your
          account state. Every change to the Account must be approved by both
          you and Miden Guardian, so Miden Guardian always holds the latest
          state, but it can never move your funds on its own. If you lose your
          device, you can restore the latest state from Miden Guardian, as long
          as you still control the Account's signing key. To learn more, read{" "}
          <ExternalLink href="https://www.miden.xyz/blog/what-is-miden-guardian">
            What is Miden Guardian?
          </ExternalLink>
        </p>
        <p>A wallet backed up by Miden Guardian has two keys:</p>
        <BulletList>
          <li>
            <strong>Signer key</strong>: yours. It approves every change to the
            guardian wallet, and it's what lets you restore the guardian wallet
            if you lose its state. The Playground generates it for you.
          </li>
          <li>
            <strong>Guardian key</strong>: Miden Guardian's. It co-signs every
            Transaction, once Miden Guardian has recorded the new state.
          </li>
        </BulletList>
        <p>
          The guardian wallet itself is a new <strong>Private</strong> wallet
          account that holds your funds. Miden Guardian can back up Accounts
          controlled by several signers, but in this tutorial you'll set up a
          backup for a solo account, with a single signer key.
        </p>
        <p>
          Let's deploy it: on the{" "}
          <TutorialLink href="/accounts">accounts page</TutorialLink>, click the{" "}
          <ButtonName icon={Plus}>Create new account</ButtonName> button and
          select the <em>"Deploy guardian wallet"</em> option.
        </p>
        <p>
          Give your guardian wallet a name and click <em>"Deploy"</em>. This
          generates its signer key and registers the guardian wallet with Miden
          Guardian.
        </p>
        <p>
          Once it's deployed, click your guardian wallet's name on the accounts
          page to open its details page.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Deploy a guardian wallet."
          titleWhenCompleted="Your guardian wallet has been deployed."
          description={
            <p>
              Click the <ButtonName icon={Plus}>Create new account</ButtonName>{" "}
              button, select <em>"Deploy guardian wallet"</em>, then open its
              details page.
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

export default Step1;
