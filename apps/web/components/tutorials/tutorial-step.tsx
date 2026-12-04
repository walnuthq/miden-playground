import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { useIsMobile } from "@workspace/ui/hooks/use-mobile";
import { cn } from "@workspace/ui/lib/utils";
import { X } from "lucide-react";
import type { Ref } from "react";
import MidenWalletAlert from "@/components/tutorials/miden-wallet-alert";
import MobileAlert from "@/components/tutorials/mobile-alert";
import MockChainAlert from "@/components/tutorials/mockchain-alert";
import DefaultNextStepButton from "@/components/tutorials/next-step-button";
import TutorialProgress from "@/components/tutorials/tutorial-progress";
import useNetwork from "@/hooks/use-network";
import useTutorials from "@/hooks/use-tutorials";
import type { Tutorial } from "@/lib/types/tutorial";
import { defaultTutorialStep } from "@/lib/utils/tutorial";

// Three rows filling the panel: the header and the Back/Next row stay on
// screen, the step's text scrolls between them (`scrollRef`).
const TutorialStep = ({
  tutorial,
  className,
  scrollRef,
}: {
  tutorial: Tutorial;
  className?: string;
  scrollRef?: Ref<HTMLDivElement>;
}) => {
  const isMobile = useIsMobile();
  const { networkId } = useNetwork();
  const { tutorialStep, tutorialOpen, previousTutorialStep, closeTutorial } =
    useTutorials();
  const step = tutorial.steps[tutorialStep] ?? defaultTutorialStep();
  const NextStepButton = step.NextStepButton ?? DefaultNextStepButton;
  return (
    <div
      className={cn(
        "min-h-0 flex-1 flex-col",
        tutorialOpen ? "flex" : "hidden",
        className,
      )}
    >
      <div className="shrink-0 px-4 pt-4">
        <div className="flex items-center justify-between">
          <Badge
            variant="outline"
            className="bg-muted/50 text-muted-foreground"
          >
            Step {tutorialStep + 1} of {tutorial.steps.length}
          </Badge>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close tutorial"
            onClick={closeTutorial}
          >
            <X />
          </Button>
        </div>
        <h3 className="scroll-m-20 text-xl font-semibold tracking-tight">
          {tutorial.title}
        </h3>
        <p className="text-sm">{step.title}</p>
        <TutorialProgress steps={tutorial.steps} />
      </div>
      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 py-2"
      >
        {tutorialStep === 0 && (
          <>
            {isMobile && <MobileAlert />}
            {networkId === "mmck" && <MockChainAlert />}
            {tutorial.requiresWallet && !window.midenWallet && (
              <MidenWalletAlert />
            )}
          </>
        )}
        <step.Content />
      </div>
      <div className="flex shrink-0 items-center gap-4 border-t p-4">
        {tutorialStep > 0 && (
          <Button
            className="grow"
            variant="outline"
            onClick={previousTutorialStep}
          >
            Back
          </Button>
        )}
        <NextStepButton />
      </div>
    </div>
  );
};

export default TutorialStep;
