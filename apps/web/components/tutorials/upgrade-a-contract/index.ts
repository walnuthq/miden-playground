import { tutorialMeta } from "@/components/tutorials/meta";
import Step1 from "@/components/tutorials/upgrade-a-contract/step1";
import Step2 from "@/components/tutorials/upgrade-a-contract/step2";
import Step3 from "@/components/tutorials/upgrade-a-contract/step3";
import Step4 from "@/components/tutorials/upgrade-a-contract/step4";
import Step5 from "@/components/tutorials/upgrade-a-contract/step5";
import Step6 from "@/components/tutorials/upgrade-a-contract/step6";
import Step7 from "@/components/tutorials/upgrade-a-contract/step7";
import type { Tutorial } from "@/lib/types/tutorial";
import { midenFaucetAccount } from "@/lib/utils/account";
import { defaultState } from "@/lib/utils/state";
import { defaultTutorial } from "@/lib/utils/tutorial";

// spec/upgrade-tutorial.md. Its own counter, deployed with the Upgrade
// Manager in step 2: the account is found from its components, never by a
// stored id, so a resumed run finds it.
const tutorial: Tutorial = {
  ...defaultTutorial(),
  ...tutorialMeta("upgrade-a-contract"),
  state: {
    ...defaultState(),
    accounts: [midenFaucetAccount("mtst")],
    tutorialId: "upgrade-a-contract",
  },
  steps: [Step1, Step2, Step3, Step4, Step5, Step6, Step7],
};

export default tutorial;
