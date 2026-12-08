import { AlertDescription, AlertTitle } from "@workspace/ui/components/alert";
import { FlaskConical } from "lucide-react";
import TutorialAlert from "@/components/tutorials/tutorial-alert";

const MockChainAlert = () => (
  <TutorialAlert>
    <FlaskConical />
    <AlertTitle>This tutorial uses a MockChain.</AlertTitle>
    <AlertDescription>
      All actions in this tutorial will be performed on a MockChain, an
      environment simulating the Miden network in your browser. Transactions are
      instant and free there: a real network proves each one and charges a fee
      for it. You won't need a Bread Wallet to sign transactions.
    </AlertDescription>
  </TutorialAlert>
);

export default MockChainAlert;
