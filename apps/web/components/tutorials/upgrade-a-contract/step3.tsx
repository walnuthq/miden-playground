import NextStepButton from "@/components/tutorials/next-step-button";
import { InlineCode } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useUpgradableCounter from "@/components/tutorials/upgrade-a-contract/use-upgradable-counter";
import type { TutorialStep } from "@/lib/types/tutorial";

// Read from the counter's storage, as the sync brings it: the state the
// upgrade must keep.
const useCompleted = () => {
  const { count } = useUpgradableCounter();
  return count >= 1;
};

const Step3: TutorialStep = {
  title: "Increment it once.",
  Content: () => {
    const completed = useCompleted();
    const { counter } = useUpgradableCounter();
    return (
      <>
        <p>
          Before you change anything, give the counter a value: it's the state
          the upgrade has to keep.
        </p>
        <p>
          {counter ? (
            <TutorialLink href={`/accounts/${counter.identifier}`}>
              Open your counter contract's page
            </TutorialLink>
          ) : (
            "Open your counter contract's page"
          )}{" "}
          and click the <em>"Components"</em> tab. Next to your script's
          component, you'll find the <strong>Upgrade Manager</strong> and its{" "}
          <strong>
            <InlineCode>upgrade</InlineCode>
          </strong>{" "}
          procedure, which has no <em>"Invoke"</em> button: it needs the new
          code, which the upgrade dialog provides.
        </p>
        <p>
          Click the <em>"Invoke"</em> button next to the{" "}
          <strong>
            <InlineCode>increment_count</InlineCode>
          </strong>{" "}
          procedure. The preview shows the change to the{" "}
          <strong>
            <InlineCode>count_map</InlineCode>
          </strong>{" "}
          slot: click the <em>"Submit"</em> button to submit the Transaction to
          the MockChain. Once it's committed, the count is <strong>1</strong>.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Increment the counter."
          titleWhenCompleted="Your counter's count is 1."
          description={
            <p>
              In the <em>"Components"</em> tab of the account's page, click the{" "}
              <em>"Invoke"</em> button next to the{" "}
              <strong>increment_count</strong> procedure, then the{" "}
              <em>"Submit"</em> button in the preview.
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

export default Step3;
