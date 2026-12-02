import { useLocation } from "react-router";
import NextStepButton from "@/components/tutorials/next-step-button";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import SignerKeyAlert from "@/components/tutorials/wallet-backup-using-miden-guardian/signer-key-alert";
import useAccounts from "@/hooks/use-accounts";
import type { TutorialStep } from "@/lib/types/tutorial";

// The Guardian tab is open: the copy itself can't be observed.
const useCompleted = () => {
  const { pathname, search } = useLocation();
  const { multisigs } = useAccounts();
  const [multisig] = multisigs;
  return (
    !!multisig &&
    pathname === `/accounts/${multisig.identifier}` &&
    new URLSearchParams(search).get("tab") === "guardian"
  );
};

const Step2: TutorialStep = {
  title: "Save your signer key.",
  Content: () => {
    const completed = useCompleted();
    const { multisigs } = useAccounts();
    const [multisig] = multisigs;
    return (
      <>
        <SignerKeyAlert />
        <p>
          Miden Guardian keeps a backup of your guardian wallet's state, but not
          its signer key: that one is yours alone. It's the one thing Miden
          Guardian doesn't hold and can't give back, so it's what you need to
          keep safe.
        </p>
        <p>
          Open the{" "}
          {multisig ? (
            <TutorialLink
              href={`/accounts/${multisig.identifier}?tab=guardian`}
            >
              Guardian
            </TutorialLink>
          ) : (
            <em>"Guardian"</em>
          )}{" "}
          tab of your guardian wallet. Next to its signer commitments, click{" "}
          <em>"Copy signer key"</em> and keep the key somewhere: you'll need it
          to restore your guardian wallet later in this tutorial.
        </p>
        <p>
          In real life, whoever has this key controls the guardian wallet, so
          you'd keep it as carefully as a wallet's recovery phrase, never in a
          note or a chat. Here, the guardian wallet only holds testnet tokens.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Open the Guardian tab."
          titleWhenCompleted="Your guardian wallet's Guardian tab is open."
          description={
            <p>
              Open the <em>"Guardian"</em> tab of your guardian wallet and click{" "}
              <em>"Copy signer key"</em>.
            </p>
          }
        />
      </>
    );
  },
  NextStepButton: () => {
    const completed = useCompleted();
    return <NextStepButton disabled={!completed} />;
  },
};

export default Step2;
