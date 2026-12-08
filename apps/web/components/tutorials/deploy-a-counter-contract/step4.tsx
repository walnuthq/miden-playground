import { Plus } from "lucide-react";
import useCounter from "@/components/tutorials/deploy-a-counter-contract/use-counter";
import NextStepButton from "@/components/tutorials/next-step-button";
import { ButtonName, ExternalLink } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

const useCompleted = () => {
  const { counter } = useCounter();
  return !!counter;
};

const Step4: TutorialStep = {
  title: "Deploy your counter contract.",
  Content: () => {
    const completed = useCompleted();
    const { script } = useCounter();
    return (
      <>
        <p>
          Now that your script is compiled into the contract's{" "}
          <ExternalLink href="https://docs.miden.xyz/reference/protocol/account/code">
            code
          </ExternalLink>{" "}
          and the Playground knows its{" "}
          <ExternalLink href="https://docs.miden.xyz/reference/protocol/account/storage">
            storage
          </ExternalLink>{" "}
          layout, it's time to deploy your counter contract on the MockChain.
        </p>
        <p>
          Head to the{" "}
          <TutorialLink href="/accounts">accounts page</TutorialLink>, click the{" "}
          <ButtonName icon={Plus}>Create new account</ButtonName> button at the
          top of the page and select the <em>"Deploy account"</em> option.
        </p>
        <p>
          Enter a name for your contract and leave the storage mode set to{" "}
          <strong>Public</strong>. Keep <strong>No Auth</strong> as the
          authentication component: it doesn't require any signature, so anyone
          can increment the counter, just like the contract from the previous
          tutorial. Then select your script, <strong>{script?.name}</strong>, as
          the account component.
        </p>
        <p>
          Once it's selected, the slots of its storage layout are listed with
          their initial values, which you can set for this deployment. Your
          counter's map starts empty: a key that was never written reads as
          zero, so the counter starts at <strong>0</strong>. Leave it as it is.
        </p>
        <p>
          Finally, click the <em>"Deploy"</em> button. The Playground creates
          the Account, then submits an empty Transaction for it: the Account's
          first Transaction, which registers it on the chain and takes its nonce
          to 1. On a real network a deploy takes a few moments: the Transaction
          is proven first, and the Account is funded so that it can pay
          transaction fees. The MockChain skips proving and charges no fee.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Deploy your counter contract."
          titleWhenCompleted="You deployed your counter contract."
          description={
            <p>
              Click the <ButtonName icon={Plus}>Create new account</ButtonName>{" "}
              button at the top of the accounts page, select the{" "}
              <em>"Deploy account"</em> option and deploy an Account using the{" "}
              <strong>No Auth</strong> authentication component and your script
              as the account component.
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
