import { useLocation } from "react-router";
import NextStepButton from "@/components/tutorials/next-step-button";
import { BulletList, InlineCode } from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useUpgradableCounter from "@/components/tutorials/upgrade-a-contract/use-upgradable-counter";
import type { TutorialStep } from "@/lib/types/tutorial";

// No action but a visit: the account page is where the account's code is
// compared with the script's new build.
const useCompleted = () => {
  const { pathname } = useLocation();
  const { counter } = useUpgradableCounter();
  return !!counter && pathname === `/accounts/${counter.identifier}`;
};

const Step5: TutorialStep = {
  title: "See the account fall behind.",
  Content: () => {
    const completed = useCompleted();
    const { script, counter } = useUpgradableCounter();
    return (
      <>
        <p>
          Compiling replaced your script with a new build, but not the code of
          the Account you deployed: that code is on testnet, and only a
          Transaction can change it. Your counter still adds 1.
        </p>
        <p>
          {counter ? (
            <TutorialLink href={`/accounts/${counter.identifier}`}>
              Open your counter contract's page
            </TutorialLink>
          ) : (
            "Open your counter contract's page"
          )}
          . The Playground asks the Account's code whether it has each procedure
          of <strong>{script?.name}</strong>'s latest build, and finds it
          doesn't:
        </p>
        <BulletList>
          <li>
            A notice at the top of the page says that{" "}
            <em>"This account runs an older build of {script?.name}"</em>.
          </li>
          <li>
            On the <em>"Components"</em> tab, your script is marked{" "}
            <em>"Changed since deploy"</em>.
          </li>
          <li>
            Next to{" "}
            <strong>
              <InlineCode>increment_count</InlineCode>
            </strong>
            , <em>"Not on the account"</em> replaces the <em>"Invoke"</em>{" "}
            button: the new build of the procedure isn't in the Account's code.{" "}
            <strong>
              <InlineCode>get_count</InlineCode>
            </strong>{" "}
            didn't change, so it can still be invoked.
          </li>
        </BulletList>
        <p>
          Below your script, the tab may also list another component, marked{" "}
          <em>"Running on the account"</em>. The Playground's registry of
          verified contracts found code like your Account's, verified under
          another name: the Counter Contract example is the same code. Its
          procedures are the ones your Account runs today.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Open your counter contract's page."
          titleWhenCompleted="Your counter runs an older build of your script."
          description={
            <p>Open your counter contract's page from the accounts page.</p>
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

export default Step5;
