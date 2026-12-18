import { Plus } from "lucide-react";
import NextStepButton from "@/components/tutorials/next-step-button";
import { BulletList, ButtonName } from "@/components/tutorials/prose";
import useSwapAssets from "@/components/tutorials/swap-assets/use-swap-assets";
import WalletLink from "@/components/tutorials/swap-assets/wallet-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// An order of Wallet A, whatever its amounts: the next steps quote them.
const useCompleted = () => !!useSwapAssets().order;

const Step2: TutorialStep = {
  title: "Place an order.",
  Content: () => {
    const completed = useCompleted();
    const { walletA, order, sides } = useSwapAssets();
    return (
      <>
        <p>
          Wallet A wants GLD and offers MDN for it. On{" "}
          <WalletLink account={walletA}>Wallet A's page</WalletLink>, click the{" "}
          <ButtonName icon={Plus}>Create new transaction</ButtonName> button and
          select the <em>"New swap order"</em> option. In the{" "}
          <em>"Configure swap transaction"</em> dialog:
        </p>
        <BulletList>
          <li>
            <em>"Offered asset"</em>: <strong>MDN</strong>, and{" "}
            <em>"Offered amount"</em>: <strong>100</strong>.
          </li>
          <li>
            <em>"Requested asset"</em>: <strong>GLD</strong>, and{" "}
            <em>"Requested amount"</em>: <strong>25</strong>.
          </li>
        </BulletList>
        <p>
          That's a price of 4 MDN per GLD. Click the <em>"Preview"</em> button:
          one note will be created, and Wallet A's vault loses the 100 MDN. The
          order holds them now, in a public note. Click the <em>"Submit"</em>{" "}
          button.
        </p>
        <p>Other amounts work too: the next steps quote your order's.</p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Place an order from Wallet A."
          titleWhenCompleted={
            order
              ? `Wallet A placed an order: ${sides(order.order).offered} for ${sides(order.order).requested}.`
              : "Wallet A placed an order."
          }
          description={
            <p>
              On Wallet A's page, click the{" "}
              <ButtonName icon={Plus}>Create new transaction</ButtonName>{" "}
              button, select the <em>"New swap order"</em> option, then offer
              100 MDN for 25 GLD and submit.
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
