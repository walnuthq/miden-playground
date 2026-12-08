import type { State } from "@/lib/types/state";
import { defaultState } from "@/lib/utils/state";

// No account: the MDN Faucet is created on the MockChain when the tutorial
// opens (components/tutorials/use-tutorial-setup.ts).
const state: State = {
  ...defaultState(),
  tutorialId: "create-and-fund-wallet",
};

export default state;
