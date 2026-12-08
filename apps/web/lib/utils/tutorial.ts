import type { Tutorial, TutorialStep } from "@/lib/types/tutorial";
import { defaultState } from "@/lib/utils/state";

const EmptyContent = () => null;

export const defaultTutorialStep = (): TutorialStep => ({
  title: "",
  Content: EmptyContent,
});

export const defaultTutorial = (): Tutorial => ({
  id: "",
  number: 0,
  title: "",
  tagline: "",
  description: "",
  category: "beginner",
  initialRoute: "/",
  stepCount: 0,
  requiresWallet: false,
  networkId: "mtst",
  state: defaultState(),
  store: null,
  steps: [],
});

// The tutorials whose mint and send amounts are capped at 100 tokens
// (create-transaction-configure-form.tsx). What they can do besides comes with
// the MockChain they run on, not from here.
export const isTutorial = (tutorialId: string) =>
  ["create-and-fund-wallet", "transfer-assets-between-wallets"].includes(
    tutorialId,
  );
