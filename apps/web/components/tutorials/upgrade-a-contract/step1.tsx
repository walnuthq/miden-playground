import { Plus } from "lucide-react";
import { useLocation } from "react-router";
import NextStepButton from "@/components/tutorials/next-step-button";
import {
  ButtonName,
  ExternalLink,
  InlineCode,
} from "@/components/tutorials/prose";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useUpgradableCounter from "@/components/tutorials/upgrade-a-contract/use-upgradable-counter";
import type { TutorialStep } from "@/lib/types/tutorial";

// Compiled as the template has it: the increment the account is deployed
// with is 1, so step 4's edit gives a build it doesn't run.
const useCompleted = () => {
  const { pathname } = useLocation();
  const { script, increment } = useUpgradableCounter();
  return (
    !!script &&
    pathname === `/scripts/${script.id}` &&
    script.status === "compiled" &&
    increment === 1
  );
};

const Step1: TutorialStep = {
  title: "Create and compile the counter contract script.",
  Content: () => {
    const completed = useCompleted();
    const { script, increment } = useUpgradableCounter();
    // Compiled with another increment: the account would be deployed with
    // the build step 4 makes.
    const compiledUndone =
      script?.status === "compiled" &&
      !Number.isNaN(increment) &&
      increment !== 1;
    return (
      <>
        <p>
          On Miden, an Account's{" "}
          <ExternalLink href="https://docs.miden.xyz/reference/protocol/account/code">
            code
          </ExternalLink>{" "}
          is set when it's deployed. To fix a bug or add a feature to a contract
          that's already in use, you can deploy a new one, but it gets a new
          address and starts with empty storage. An <strong>upgrade</strong>{" "}
          replaces the code of the deployed Account instead: its address, its
          storage and its assets stay as they are.
        </p>
        <p>
          In this tutorial, you'll deploy an upgradable counter contract on a
          MockChain, increment it, change its code and upgrade it, then check
          that the count was kept and that the new code runs.
        </p>
        <p>
          Let's start with the contract, as in the "Deploy a counter contract"
          tutorial. Click the{" "}
          <ButtonName icon={Plus}>Create new script</ButtonName> button, enter a
          name, for example <strong>upgradable-counter</strong>, then select the{" "}
          <strong>Account Component</strong> type and the{" "}
          <strong>Counter Contract</strong> example.
        </p>
        <p>
          Then click the <em>"Compile"</em> button above the editor, without
          changing the code: its{" "}
          <strong>
            <InlineCode>increment_count</InlineCode>
          </strong>{" "}
          procedure adds <strong>1</strong> to the count. This is the code your
          contract will be deployed with.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Create and compile the counter contract script."
          titleWhenCompleted="You compiled the counter contract script."
          description={
            <p>
              Click the <ButtonName icon={Plus}>Create new script</ButtonName>{" "}
              button, create an <strong>Account Component</strong> script from
              the <strong>Counter Contract</strong> example, then click the{" "}
              <em>"Compile"</em> button above the editor.
            </p>
          }
          hint={
            compiledUndone && (
              <p>
                Your script compiled, but <strong>increment_count</strong> no
                longer adds <strong>1</strong>. Change it back to{" "}
                <strong>add.1</strong> and click the <em>"Compile"</em> button
                again: you'll change it after the deploy.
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
