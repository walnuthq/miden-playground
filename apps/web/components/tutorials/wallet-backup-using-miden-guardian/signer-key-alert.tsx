import { AlertDescription, AlertTitle } from "@workspace/ui/components/alert";
import { Button } from "@workspace/ui/components/button";
import { TriangleAlert } from "lucide-react";
import TutorialAlert from "@/components/tutorials/tutorial-alert";
import useAccounts from "@/hooks/use-accounts";
import useTutorials from "@/hooks/use-tutorials";

// A run saved before the tutorial moved to a signer key the Playground holds
// has a guardian wallet signed by Bread Wallet, which no longer signs for
// Miden Guardian, and may be on a step that no longer matches: steps 2 to 6
// offer to start over.
const SignerKeyAlert = () => {
  const { multisigs } = useAccounts();
  const { restartTutorial } = useTutorials();
  if (!multisigs.some(({ multisig }) => !multisig?.signerKeyHeld)) {
    return null;
  }
  return (
    <TutorialAlert>
      <TriangleAlert />
      <AlertTitle>This tutorial has changed.</AlertTitle>
      <AlertDescription>
        <p>
          Your guardian wallet was signed by Bread Wallet, which no longer signs
          for Miden Guardian. The Playground now generates the signer key for
          you. Restart the tutorial to deploy a new guardian wallet.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => restartTutorial("wallet-backup-using-miden-guardian")}
        >
          Restart tutorial
        </Button>
      </AlertDescription>
    </TutorialAlert>
  );
};

export default SignerKeyAlert;
