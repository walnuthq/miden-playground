import { Plus } from "lucide-react";
import NextStepButton from "@/components/tutorials/next-step-button";
import { BulletList, ButtonName } from "@/components/tutorials/prose";
import useSwapAssets from "@/components/tutorials/swap-assets/use-swap-assets";
import WalletLink from "@/components/tutorials/swap-assets/wallet-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// An open order of Wallet A and one of Wallet B on the other side, at the
// same price.
const useCompleted = () => !!useSwapAssets().pair;

const Step7: TutorialStep = {
  title: "Place two opposite orders.",
  Content: () => {
    const completed = useCompleted();
    const { walletA, walletB, pair, pairAtOtherPrice, sides } = useSwapAssets();
    const price = pairAtOtherPrice && sides(pairAtOtherPrice.order);
    const a = pair && sides(pair.a.order);
    const b = pair && sides(pair.b.order);
    return (
      <>
        <p>
          So far Wallet B filled the order from its own vault. Two orders can
          also fill each other, with no one paying from a vault. Place one on
          each side, with the{" "}
          <ButtonName icon={Plus}>Create new transaction</ButtonName> button's{" "}
          <em>"New swap order"</em> option, as in step 2:
        </p>
        <BulletList>
          <li>
            On <WalletLink account={walletA}>Wallet A's page</WalletLink>:{" "}
            <strong>100 MDN</strong> for <strong>25 GLD</strong>.
          </li>
          <li>
            On <WalletLink account={walletB}>Wallet B's page</WalletLink>:{" "}
            <strong>25 GLD</strong> for <strong>100 MDN</strong>.
          </li>
        </BulletList>
        <p>
          Each order offers what the other asks for, at the same price: 4 MDN
          per GLD.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Place an order from each wallet."
          titleWhenCompleted={
            a && b
              ? `Wallet A offers ${a.offered} for ${a.requested}, Wallet B ${b.offered} for ${b.requested}.`
              : "Two orders wait on opposite sides."
          }
          description={
            <p>
              Place 100 MDN for 25 GLD from Wallet A, and 25 GLD for 100 MDN
              from Wallet B.
            </p>
          }
          hint={
            price && (
              <p>
                Your orders are on opposite sides, but not at the same price:
                filled against each other, some of the assets would be left with
                no owner, so they can't be matched. Place another order from
                Wallet B at Wallet A's price, such as {price.requested} for{" "}
                {price.offered}.
              </p>
            )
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

export default Step7;
