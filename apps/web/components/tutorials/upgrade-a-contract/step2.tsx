import { Plus } from "lucide-react";
import NextStepButton from "@/components/tutorials/next-step-button";
import {
  BulletList,
  ButtonName,
  ExternalLink,
  InlineCode,
} from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useUpgradableCounter from "@/components/tutorials/upgrade-a-contract/use-upgradable-counter";
import type { TutorialStep } from "@/lib/types/tutorial";

// An account holding the script and the Upgrade Manager
// (spec/upgrade-tutorial.md, step 2): the "Upgradable" checkbox adds it.
const useCompleted = () => {
  const { counter } = useUpgradableCounter();
  return !!counter;
};

const Step2: TutorialStep = {
  title: "Deploy it upgradable.",
  Content: () => {
    const completed = useCompleted();
    const { script, notUpgradable } = useUpgradableCounter();
    return (
      <>
        <p>
          An Account can only be upgraded if its code has a procedure that
          replaces it. The Playground adds one with the{" "}
          <strong>Upgrade Manager</strong>, a built-in{" "}
          <ExternalLink href="https://docs.miden.xyz/reference/protocol/account/components">
            account component
          </ExternalLink>{" "}
          that exports the standard{" "}
          <strong>
            <InlineCode>upgrade</InlineCode>
          </strong>{" "}
          procedure. It's added at deploy time, or never: the code of an Account
          deployed without it has no way to replace itself, so it can never be
          upgraded.
        </p>
        <p>
          Head to the{" "}
          <TutorialLink href="/accounts">accounts page</TutorialLink>, click the{" "}
          <ButtonName icon={Plus}>Create new account</ButtonName> button at the
          top of the page and select the <em>"Deploy account"</em> option. Then:
        </p>
        <BulletList>
          <li>Enter a name and leave the storage mode set to Public.</li>
          <li>
            Keep <strong>No Auth</strong> as the authentication component.
          </li>
          <li>
            Select your script, <strong>{script?.name}</strong>, as the account
            component, and leave its storage as it is: the counter starts at{" "}
            <strong>0</strong>.
          </li>
          <li>
            Check the <em>"Upgradable"</em> box. It adds the Upgrade Manager to
            the Account's components.
          </li>
        </BulletList>
        <p>
          The Upgrade Manager lets the Account's authentication component decide
          who may upgrade it, as it decides who may submit any other
          Transaction. With <strong>No Auth</strong>, that's anyone: fine for
          this tutorial, not for a contract that holds value.
        </p>
        <p>
          Click the <em>"Deploy"</em> button. The Playground creates the
          Account, then submits an empty Transaction for it: the Account's first
          Transaction, which registers it on the chain and takes its nonce to 1.
          On a real network a deploy takes a few moments: the Transaction is
          proven first, and the Account is funded so that it can pay transaction
          fees. The MockChain skips proving and charges no fee.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Deploy your counter contract with the Upgradable box checked."
          titleWhenCompleted="You deployed an upgradable counter contract."
          description={
            <p>
              Click the <ButtonName icon={Plus}>Create new account</ButtonName>{" "}
              button at the top of the accounts page, select the{" "}
              <em>"Deploy account"</em> option and deploy an Account with{" "}
              <strong>No Auth</strong>, your script as the account component and
              the <em>"Upgradable"</em> box checked.
            </p>
          }
          hint={
            notUpgradable && (
              <p>
                <strong>{notUpgradable.name}</strong> was deployed without the{" "}
                <em>"Upgradable"</em> box checked, so it can't be upgraded.
                Deploy another Account with the box checked.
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

export default Step2;
