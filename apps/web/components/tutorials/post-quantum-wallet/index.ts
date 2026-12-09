import { tutorialMeta } from "@/components/tutorials/meta";
import Step1 from "@/components/tutorials/post-quantum-wallet/step1";
import Step2 from "@/components/tutorials/post-quantum-wallet/step2";
import Step3 from "@/components/tutorials/post-quantum-wallet/step3";
import Step4 from "@/components/tutorials/post-quantum-wallet/step4";
import Step5 from "@/components/tutorials/post-quantum-wallet/step5";
import Step6 from "@/components/tutorials/post-quantum-wallet/step6";
import type { Tutorial } from "@/lib/types/tutorial";
import { defaultState } from "@/lib/utils/state";
import { defaultTutorial } from "@/lib/utils/tutorial";

// spec/post-quantum-wallet-tutorial.md, PR D. The wallet is created by the
// user in step 1 and found from its components and storage, never by a
// stored id, so a resumed run finds it.
const tutorial: Tutorial = {
  ...defaultTutorial(),
  ...tutorialMeta("post-quantum-wallet"),
  state: {
    ...defaultState(),
    tutorialId: "post-quantum-wallet",
  },
  steps: [Step1, Step2, Step3, Step4, Step5, Step6],
};

export default tutorial;
