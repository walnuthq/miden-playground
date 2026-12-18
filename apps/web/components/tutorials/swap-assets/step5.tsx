import NextStepButton from "@/components/tutorials/next-step-button";
import useSwapAssets from "@/components/tutorials/swap-assets/use-swap-assets";
import WalletLink from "@/components/tutorials/swap-assets/wallet-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// The payback of step 4's fill is consumed.
const useCompleted = () => useSwapAssets().paybackCollected;

const Step5: TutorialStep = {
  title: "Collect the payback.",
  Content: () => {
    const completed = useCompleted();
    const { walletA, fill, collection, format } = useSwapAssets();
    const paid =
      fill &&
      format({
        faucetId: fill.filled.order.requestedFaucetId,
        amount: fill.amount,
      });
    const payback = paid ?? "10 GLD";
    // "Consume all notes" takes every note Wallet A is owed: more than the
    // payback when another of its orders was filled before.
    const others = (collection?.count ?? 1) - 1;
    const gained =
      collection && others > 0
        ? collection.assets.map(format).join(" and ")
        : payback;
    return (
      <>
        <p>
          Wallet A hasn't received anything yet. The payback is an ordinary P2ID
          note for Wallet A, like any payment: its {payback} reach Wallet A's
          vault only when Wallet A consumes it.
        </p>
        <p>
          On <WalletLink account={walletA}>Wallet A's page</WalletLink>, click
          the <em>"Consume all notes"</em> button. It shows once the payback is
          listed, a few seconds after the fill.{" "}
          {others > 0
            ? `The preview consumes ${others + 1} notes, this payback and ${others === 1 ? "another payment" : `${others} other payments`} Wallet A was owed, and Wallet A gains ${gained}.`
            : `The preview consumes one note, the payback, and Wallet A gains ${payback}.`}{" "}
          The remainder isn't among the notes: an order is never consumed this
          way, since anyone else's consume would fill it in full. Click the{" "}
          <em>"Submit"</em> button.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Consume the payback with Wallet A."
          titleWhenCompleted={`Wallet A collected ${gained}.`}
          description={
            <p>
              On Wallet A's page, click the <em>"Consume all notes"</em> button,
              then the <em>"Submit"</em> button in the preview.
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

export default Step5;
