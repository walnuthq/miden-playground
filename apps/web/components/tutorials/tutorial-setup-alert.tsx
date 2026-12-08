import { Button } from "@workspace/ui/components/button";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useTutorialSetup from "@/components/tutorials/use-tutorial-setup";

// Shown while building the tutorial's start-up accounts has failed.
const TutorialSetupAlert = () => {
  const { failed, retry } = useTutorialSetup();
  if (!failed) {
    return null;
  }
  return (
    <TutorialStepAlert
      title="The tutorial's accounts couldn't be set up."
      description={
        <>
          <p>
            The Playground couldn't create the accounts this tutorial starts
            with.
          </p>
          <Button variant="outline" size="sm" onClick={retry}>
            Retry
          </Button>
        </>
      }
    />
  );
};

export default TutorialSetupAlert;
