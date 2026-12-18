import { tutorialMeta } from "@/components/tutorials/meta";
import Step1 from "@/components/tutorials/swap-assets/step1";
import Step2 from "@/components/tutorials/swap-assets/step2";
import Step3 from "@/components/tutorials/swap-assets/step3";
import Step4 from "@/components/tutorials/swap-assets/step4";
import Step5 from "@/components/tutorials/swap-assets/step5";
import Step6 from "@/components/tutorials/swap-assets/step6";
import Step7 from "@/components/tutorials/swap-assets/step7";
import Step8 from "@/components/tutorials/swap-assets/step8";
import type { Tutorial } from "@/lib/types/tutorial";
import { defaultState } from "@/lib/utils/state";
import { defaultTutorial } from "@/lib/utils/tutorial";

// spec/dex-tutorial.md, PR D. No account in the state: the MDN Faucet, the
// GLD Faucet and Wallets A, B and C are created on the MockChain when the
// tutorial opens (components/tutorials/use-tutorial-setup.ts). The orders are
// found from the app state by kind, creator and order id (orders.ts), never
// by a stored id, so a resumed run finds them.
const tutorial: Tutorial = {
  ...defaultTutorial(),
  ...tutorialMeta("swap-assets"),
  state: {
    ...defaultState(),
    tutorialId: "swap-assets",
  },
  steps: [Step1, Step2, Step3, Step4, Step5, Step6, Step7, Step8],
};

export default tutorial;
