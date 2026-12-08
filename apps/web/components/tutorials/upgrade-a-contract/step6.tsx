import NextStepButton from "@/components/tutorials/next-step-button";
import { BulletList, InlineCode } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useUpgradableCounter, {
  useUpgraded,
} from "@/components/tutorials/upgrade-a-contract/use-upgradable-counter";
import type { TutorialStep } from "@/lib/types/tutorial";

// From the account's code, not the dialog (the user can cancel it): the
// counter runs the script's new build (useAccountCodeStatus), which only an
// upgrade gives the account deployed in step 2.
const useCompleted = useUpgraded;

const Step6: TutorialStep = {
  title: "Upgrade it.",
  Content: () => {
    const completed = useCompleted();
    const { counter } = useUpgradableCounter();
    return (
      <>
        <p>
          Your counter contract has the Upgrade Manager, so the notice at the
          top of{" "}
          {counter ? (
            <TutorialLink href={`/accounts/${counter.identifier}`}>
              its page
            </TutorialLink>
          ) : (
            "its page"
          )}{" "}
          has an <em>"Upgrade account"</em> button. Click it. The dialog that
          opens builds the Account's new code from its components, your script's
          latest build in place of the one it runs, and shows:
        </p>
        <BulletList>
          <li>
            The <strong>storage layout</strong> check: the new code must declare
            the slots the Account's storage has, and no others. Yours does, as
            you left the slot alone.
          </li>
          <li>
            The two <strong>code commitments</strong>: the hash of the code the
            Account runs, and of the code it will run.
          </li>
          <li>
            A reminder that with <strong>No Auth</strong>, anyone can submit
            this upgrade.
          </li>
        </BulletList>
        <p>
          Click the <em>"Preview"</em> button. The Playground executes a
          Transaction whose script calls the Upgrade Manager's{" "}
          <strong>
            <InlineCode>upgrade</InlineCode>
          </strong>{" "}
          procedure with the new code, which replaces the Account's code. Its
          storage isn't touched. Then click the <em>"Upgrade"</em> button to
          submit the Transaction to the MockChain.
        </p>
        <p>
          Once it's committed, the notice is gone and{" "}
          <em>"Changed since deploy"</em> with it: your counter runs your
          script's latest build. The code commitment on the{" "}
          <em>"Information"</em> tab has changed, the address hasn't.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Upgrade your counter contract."
          titleWhenCompleted="Your counter contract runs its new code."
          description={
            <p>
              Click the <em>"Upgrade account"</em> button in the notice at the
              top of your counter contract's page, then the <em>"Preview"</em>{" "}
              button, then the <em>"Upgrade"</em> button.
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

export default Step6;
