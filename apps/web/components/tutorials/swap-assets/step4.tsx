import { ArrowLeftRight } from "lucide-react";
import NextStepButton from "@/components/tutorials/next-step-button";
import { BulletList, ButtonName } from "@/components/tutorials/prose";
import NoteLink from "@/components/tutorials/swap-assets/note-link";
import useSwapAssets from "@/components/tutorials/swap-assets/use-swap-assets";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";
import { fillPayout, remainderOf } from "@/lib/utils/swap-order";

// Someone else filled part of an order of Wallet A: a remainder is open.
const useCompleted = () => !!useSwapAssets().fill;

const Step4: TutorialStep = {
  title: "Fill part of it.",
  Content: () => {
    const completed = useCompleted();
    const { order, fill, orderGone, format } = useSwapAssets();
    // Who filled, once someone has: the step suggests Wallet B.
    const filler = fill?.fillerName ?? "Wallet B";
    // The fill made, or the one this step suggests, 2/5 of what the order
    // asks for (10 GLD of the suggested order's 25), and what it pays and
    // leaves: the numbers the dialog shows for it.
    const shown = fill?.filled.order ?? order?.order;
    const numbers = shown && {
      fill: fill ? fill.amount : (shown.requestedAmount * 2n) / 5n,
      ...shown,
    };
    const payout =
      numbers &&
      fillPayout({
        offered: numbers.offeredAmount,
        requested: numbers.requestedAmount,
        fill: numbers.fill,
      });
    const left =
      numbers &&
      remainderOf({
        offered: numbers.offeredAmount,
        requested: numbers.requestedAmount,
        fill: numbers.fill,
      });
    const offered = (amount: bigint) =>
      numbers ? format({ faucetId: numbers.offeredFaucetId, amount }) : "";
    const requested = (amount: bigint) =>
      numbers ? format({ faucetId: numbers.requestedFaucetId, amount }) : "";
    const words = numbers &&
      payout !== undefined &&
      left && {
        fill: requested(numbers.fill),
        asked: requested(numbers.requestedAmount),
        payout: offered(payout),
        all: offered(numbers.offeredAmount),
        leftOffered: offered(left.offered),
        leftRequested: requested(left.requested),
      };
    const {
      fill: fillWords = "10 GLD",
      asked = "25 GLD",
      payout: payoutWords = "40 MDN",
      all = "100 MDN",
      leftOffered = "60 MDN",
      leftRequested = "15 GLD",
    } = words || {};
    return (
      <>
        <p>
          Wallet B holds GLD and wants MDN: it fills part of the order. On{" "}
          <NoteLink noteId={order?.noteId}>the order's note page</NoteLink>,
          click the <ButtonName icon={ArrowLeftRight}>Fill order</ButtonName>{" "}
          button. In the <em>"Configure fill transaction"</em> dialog:
        </p>
        <BulletList>
          <li>
            <em>"Filling account"</em>: <strong>Wallet B</strong>, picked
            already since it holds GLD. Wallet A isn't offered: its consume
            would take the order back.
          </li>
          <li>
            The amount of GLD: <strong>{fillWords}</strong>.
          </li>
        </BulletList>
        <p>
          The line under the fields says what the fill does: {filler} pays{" "}
          {fillWords} and receives {payoutWords}, and {leftOffered} for{" "}
          {leftRequested} stays open. {fillWords} is a part of the {asked} the
          order asks for, so it buys the same part of its {all}. Click the{" "}
          <em>"Preview"</em> button: {filler} gains {payoutWords} and loses{" "}
          {fillWords}, and two notes will be created. Click the{" "}
          <em>"Submit"</em> button.
        </p>
        <p>
          The Transaction consumed the order and created those two notes: a P2ID
          note of {fillWords} for Wallet A, the <strong>payback</strong>, and a
          new order of {leftOffered} for {leftRequested}, the{" "}
          <strong>remainder</strong>.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Fill part of the order with Wallet B."
          titleWhenCompleted={`${filler} filled part of the order.`}
          description={
            <p>
              On the order's note page, click the{" "}
              <ButtonName icon={ArrowLeftRight}>Fill order</ButtonName> button,
              then fill {fillWords} with Wallet B and submit.
            </p>
          }
          hint={
            orderGone && (
              <p>
                {orderGone === "filled"
                  ? "The order was filled in full: nothing is left open, and no remainder was created."
                  : "Wallet A took the order back: nothing is left to fill."}{" "}
                Place a new order from Wallet A, as in step 2, then fill less
                than it asks for with Wallet B.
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

export default Step4;
