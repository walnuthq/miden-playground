import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@workspace/ui/components/resizable";
import { useIsMobile } from "@workspace/ui/hooks/use-mobile";
import { cn } from "@workspace/ui/lib/utils";
import { BookOpen, BookOpenCheck, ChevronUp } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  type Layout,
  type OnPanelResize,
  type PanelImperativeHandle,
  useDefaultLayout,
} from "react-resizable-panels";
import TutorialStep from "@/components/tutorials/tutorial-step";
import useTutorials, { useLoadedTutorial } from "@/hooks/use-tutorials";
import type { Tutorial } from "@/lib/types/tutorial";
import { defaultTutorialStep } from "@/lib/utils/tutorial";

// On a phone the tutorial is a panel stuck to the bottom of the screen, over
// the page, which stays usable above it (and the header with it). Closed, it
// shrinks to a bar naming the step, which opens it again. In the page's flow
// (sticky, not fixed), so the page's end can scroll out from under it.
const MobileTutorialPanel = ({
  tutorial,
  reopened,
}: {
  tutorial: Tutorial;
  // Counts the times a completed step reopened the panel.
  reopened: number;
}) => {
  const { tutorialOpen, tutorialStep, nextTutorialStepDisabled, openTutorial } =
    useTutorials();
  // The step's text, which scrolls between its header and its Back/Next row.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // Reopened by a completed step: show the end of its text, where its alert
  // says what was done.
  useEffect(() => {
    if (tutorialOpen && reopened > 0 && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [tutorialOpen, reopened]);
  // A new step starts at its top.
  // Runs on step changes.
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [tutorialStep]);
  const step = tutorial.steps[tutorialStep] ?? defaultTutorialStep();
  return (
    // `id`: the e2e helpers find the panel by it, as on desktop.
    <div
      id="tutorial"
      className="sticky bottom-0 z-10 mt-auto rounded-t-xl border-t bg-background shadow-[0_-8px_24px_rgb(0_0_0/0.25)]"
    >
      {/* Mounted while closed: its step's Next button reports whether the
          step is done (`nextTutorialStepDisabled`). */}
      <div
        className={cn(
          "max-h-[60dvh] flex-col",
          tutorialOpen ? "flex" : "hidden",
        )}
      >
        <TutorialStep tutorial={tutorial} scrollRef={scrollRef} />
      </div>
      {!tutorialOpen && (
        <button
          type="button"
          aria-label="Open tutorial"
          onClick={openTutorial}
          className="flex h-12 w-full items-center gap-2 px-4 text-sm"
        >
          {nextTutorialStepDisabled ? (
            <BookOpen className="size-4 shrink-0" />
          ) : (
            <BookOpenCheck className="size-4 shrink-0 text-primary" />
          )}
          <span className="shrink-0 text-muted-foreground">
            Step {tutorialStep + 1} of {tutorial.steps.length}
          </span>
          <span className="truncate">{step.title}</span>
          <ChevronUp className="ml-auto size-4 shrink-0" />
        </button>
      )}
    </div>
  );
};

// The panel's width when nothing is saved yet.
const DEFAULT_TUTORIAL_SIZE = 33;

// On desktop the tutorial is a panel on the right of the page. It keeps the
// width the user drags it to, between 320 px and half the window, across
// closing and opening it and reloads (only drags are saved). Closed, it
// collapses: dragged shut, it closes the tutorial as the header's toggle does.
const DesktopTutorialLayout = ({
  tutorial,
  children,
}: {
  tutorial?: Tutorial;
  children: ReactNode;
}) => {
  const tutorialRef = useRef<PanelImperativeHandle | null>(null);
  const { tutorialOpen, openTutorial, closeTutorial } = useTutorials();
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: "tutorial-layout",
    panelIds: ["app", "tutorial"],
    storage: localStorage,
    onlySaveAfterUserInteractions: true,
  });
  // The saved width, unless it was saved dragged shut.
  const savedSize = (defaultLayout?.tutorial ?? 0) > 0 ? defaultLayout : null;
  // A closed tutorial opens collapsed, whatever the saved layout says.
  const [initialLayout] = useState<Layout>(() =>
    tutorialOpen
      ? (savedSize ?? {
          app: 100 - DEFAULT_TUTORIAL_SIZE,
          tutorial: DEFAULT_TUTORIAL_SIZE,
        })
      : { app: 100, tutorial: 0 },
  );
  // A panel that has never been open has no size for `expand()` to restore:
  // its first opening takes the saved one.
  const firstOpenSize = useRef<string | null>(
    tutorialOpen ? null : `${savedSize?.tutorial ?? DEFAULT_TUTORIAL_SIZE}%`,
  );
  useEffect(() => {
    const panel = tutorialRef.current;
    if (!panel || tutorialOpen === !panel.isCollapsed()) {
      return;
    }
    if (!tutorialOpen) {
      panel.collapse();
    } else if (firstOpenSize.current) {
      panel.resize(firstOpenSize.current);
      firstOpenSize.current = null;
    } else {
      panel.expand();
    }
  }, [tutorialOpen]);
  // A drag that collapses or expands the panel closes or opens the tutorial.
  // Only a resize that changes whether it's collapsed, and only when that
  // disagrees with the state: the effect above makes them agree with resizes
  // of its own, and the panel also reports resizes that change nothing, e.g.
  // between `openTutorial()` and the effect's `expand()` (closing it there
  // would undo the opening).
  const onResize: OnPanelResize = (size, _id, previousSize) => {
    const collapsed = size.asPercentage === 0;
    if (
      previousSize === undefined ||
      collapsed === (previousSize.asPercentage === 0) ||
      collapsed === !tutorialOpen
    ) {
      return;
    }
    firstOpenSize.current = null;
    if (collapsed) {
      closeTutorial();
    } else {
      openTutorial();
    }
  };
  return (
    <ResizablePanelGroup
      orientation="horizontal"
      defaultLayout={initialLayout}
      onLayoutChanged={onLayoutChanged}
    >
      <ResizablePanel id="app">{children}</ResizablePanel>
      <ResizableHandle withHandle className="bg-transparent" />
      <ResizablePanel
        id="tutorial"
        panelRef={tutorialRef}
        collapsible
        collapsedSize={0}
        minSize={320}
        maxSize="50%"
        onResize={onResize}
        className="bg-background border z-10 shadow-2xl"
        // The page scrolls the window, and the panel grows with it: the step
        // sticks to the screen, the height of it, so its Back/Next row stays
        // in view. The panel's own scrolling would hold it in place instead.
        style={{ overflow: "visible" }}
      >
        {tutorial && (
          <TutorialStep tutorial={tutorial} className="sticky top-0 h-svh" />
        )}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
};

const InnerTutorialLayout = ({ children }: { children: ReactNode }) => {
  const tutorial = useLoadedTutorial();
  const isMobile = useIsMobile();
  const { nextTutorialStepDisabled, openTutorial } = useTutorials();
  const [reopened, setReopened] = useState(0);
  // A step's action is done (in the page, so the panel may be closed): show
  // the step again, on both layouts. Starts at the current value: a resumed
  // tutorial whose step is already done leaves a closed panel closed.
  const wasDisabledRef = useRef(nextTutorialStepDisabled);
  useEffect(() => {
    if (wasDisabledRef.current && !nextTutorialStepDisabled) {
      setReopened((count) => count + 1);
      openTutorial();
    }
    wasDisabledRef.current = nextTutorialStepDisabled;
  }, [nextTutorialStepDisabled, openTutorial]);
  return isMobile ? (
    <>
      {children}
      {tutorial && (
        <MobileTutorialPanel tutorial={tutorial} reopened={reopened} />
      )}
    </>
  ) : (
    <DesktopTutorialLayout tutorial={tutorial}>
      {children}
    </DesktopTutorialLayout>
  );
};

const TutorialLayout = ({ children }: { children: ReactNode }) => {
  const { tutorialId } = useTutorials();
  return tutorialId ? (
    <InnerTutorialLayout>{children}</InnerTutorialLayout>
  ) : (
    children
  );
};

export default TutorialLayout;
