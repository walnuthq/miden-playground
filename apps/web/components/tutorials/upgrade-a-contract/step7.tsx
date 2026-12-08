import NextTutorialButton from "@/components/tutorials/next-tutorial-button";
import { BulletList, InlineCode } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useUpgradableCounter, {
  useUpgraded,
} from "@/components/tutorials/upgrade-a-contract/use-upgradable-counter";
import type { TutorialStep } from "@/lib/types/tutorial";

// The count kept through the upgrade (at least 1, step 3) plus one increment
// of the new build's value: only the new code adds more than 1.
const useCompleted = () => {
  const { count, increment } = useUpgradableCounter();
  const upgraded = useUpgraded();
  return upgraded && count >= 1 + increment;
};

const Step7: TutorialStep = {
  title: "Increment it again.",
  Content: () => {
    const completed = useCompleted();
    const { counter, increment } = useUpgradableCounter();
    const value = Number.isNaN(increment) ? "the new increment" : increment;
    return (
      <>
        <p>
          On{" "}
          {counter ? (
            <TutorialLink href={`/accounts/${counter.identifier}`}>
              your counter contract's page
            </TutorialLink>
          ) : (
            "your counter contract's page"
          )}
          , in the <em>"Components"</em> tab, click the <em>"Invoke"</em> button
          next to{" "}
          <strong>
            <InlineCode>get_count</InlineCode>
          </strong>
          : the count is still <strong>1</strong>, the upgrade kept the storage.
        </p>
        <p>
          Then click the <em>"Invoke"</em> button next to{" "}
          <strong>
            <InlineCode>increment_count</InlineCode>
          </strong>
          , back now that the Account runs its build, and submit the
          Transaction. The preview already shows it: the new code adds{" "}
          <strong>{value}</strong>.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Increment the counter with the new code."
          titleWhenCompleted="The upgraded counter kept its count and runs the new code."
          description={
            <p>
              In the <em>"Components"</em> tab of your counter contract's page,
              click the <em>"Invoke"</em> button next to the{" "}
              <strong>increment_count</strong> procedure, then the{" "}
              <em>"Submit"</em> button in the preview.
            </p>
          }
        />
        {completed && (
          <>
            <p>
              Congratulations! You upgraded a deployed contract on a MockChain:
              same address, same storage, new code.
            </p>
            <p>This tutorial left out:</p>
            <BulletList>
              <li>
                Changing the storage layout: the protocol can't add, remove or
                retype the slots of a deployed Account yet.
              </li>
              <li>
                Owner-controlled upgrades: with an authentication component that
                checks a signature, only the key's holder can upgrade the
                Account.
              </li>
              <li>
                Network accounts, which only run the scripts they allow: they
                can't be upgraded from the Playground yet.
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

export default Step7;
