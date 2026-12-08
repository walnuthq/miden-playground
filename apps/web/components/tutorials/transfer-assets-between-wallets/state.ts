import type { State } from "@/lib/types/state";
import { defaultState } from "@/lib/utils/state";

// No account: the MDN Faucet, Wallet A and Wallet B are created on the
// MockChain when the tutorial opens (components/tutorials/use-tutorial-setup.ts).
const state: State = {
  ...defaultState(),
  tutorialId: "transfer-assets-between-wallets",
};

export default state;
