import ApplyCodeButton from "@/components/tutorials/apply-code-button";
import NextStepButton from "@/components/tutorials/next-step-button";
import { CodeBlock, InlineCode } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useUpgradableCounter from "@/components/tutorials/upgrade-a-contract/use-upgradable-counter";
import type { TutorialStep } from "@/lib/types/tutorial";
import { INCREMENT, increaseIncrementEdits } from "@/lib/utils/tutorial-code";

// An edit after the compile turns the script back into a draft, so the
// compiled package is the one of the source checked here.
const useCompleted = () => {
  const { script, increment } = useUpgradableCounter();
  return script?.status === "compiled" && increment > 1;
};

// The lines quoted here are apps/api/templates/counter-account.masm's, as
// tutorial 7's step 2 quotes them: after editing the template, check both.
const Step4: TutorialStep = {
  title: "Change the increment and compile.",
  Content: () => {
    const completed = useCompleted();
    const { script } = useUpgradableCounter();
    // Compiled, but the increment is still 1. A draft, edited since, gets
    // the plain instructions.
    const compiledUndone = script?.status === "compiled" && !completed;
    return (
      <>
        <p>
          Now change the contract's code. Open{" "}
          {script ? (
            <TutorialLink href={`/scripts/${script.id}`}>
              your script
            </TutorialLink>
          ) : (
            "your script"
          )}{" "}
          and find the increment in the{" "}
          <strong>
            <InlineCode>increment_count</InlineCode>
          </strong>{" "}
          procedure:
        </p>
        <CodeBlock
          script={script}
          code={`add.1
dupw`}
        />
        <p>
          Change{" "}
          <strong>
            <InlineCode>add.1</InlineCode>
          </strong>{" "}
          to{" "}
          <strong>
            <InlineCode>add.{INCREMENT}</InlineCode>
          </strong>
          , or any number greater than 1.
        </p>
        <div className="flex justify-end">
          <ApplyCodeButton
            script={script}
            edits={increaseIncrementEdits}
            label={`Change it to add.${INCREMENT} for me`}
            appliedLabel="Increment value changed"
          />
        </div>
        <p>
          Leave the rest as it is, the storage slot's name above all. An upgrade
          replaces the code, never the storage: the new code must use the same
          slots as the old one, with the same names and kinds, or it won't find
          the count. Changing the storage layout of a deployed Account isn't
          possible yet.
        </p>
        <p>
          Then click the <em>"Compile"</em> button above the editor.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Change the increment value and compile the script."
          titleWhenCompleted="You compiled the new build of your counter contract."
          description={
            <p>
              In <strong>increment_count</strong>, change <strong>add.1</strong>{" "}
              to add a number greater than <strong>1</strong> (or use the button
              above), then click the <em>"Compile"</em> button above the editor.
            </p>
          }
          hint={
            compiledUndone && (
              <p>
                Your script compiled, but <strong>increment_count</strong> still
                adds <strong>1</strong>. Change <strong>add.1</strong> to a
                greater number (or use the button above), then click the{" "}
                <em>"Compile"</em> button again.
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
