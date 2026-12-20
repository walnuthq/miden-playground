import { Undo2 } from "lucide-react";
import NextStepButton from "@/components/tutorials/next-step-button";
import { BulletList, ButtonName } from "@/components/tutorials/prose";
import NoteLink from "@/components/tutorials/swap-assets/note-link";
import useSwapAssets from "@/components/tutorials/swap-assets/use-swap-assets";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// Wallet A consumed its own order after the fill: the remainder's cancel.
const useCompleted = () => useSwapAssets().remainderCancelled;

const Step6: TutorialStep = {
  title: "Cancel what is left.",
  Content: () => {
    const completed = useCompleted();
    const { lastFill, cancelled, remainderGone, sides } = useSwapAssets();
    // What the last fill of the order left open: a second fill consumes the
    // first remainder and leaves another, one round on.
    const remainder = lastFill?.remainder;
    const { offered, requested } = remainder
      ? sides(remainder.order)
      : { offered: "60 MDN", requested: "15 GLD" };
    const round = remainder?.order.depth ?? 1;
    const filler = lastFill?.fillerName ?? "Wallet B";
    return (
      <>
        <p>
          Wallet A changes its mind about the rest.{" "}
          <NoteLink noteId={remainder?.noteId}>
            Open the remainder's note page
          </NoteLink>
          . It's a new note, with its own ID:
        </p>
        <BulletList>
          <li>
            <em>"Order ID"</em> is the order's, and <em>"Fill round"</em> is{" "}
            {round}.
          </li>
          <li>
            <em>"Offers"</em> {offered} and <em>"Asks for"</em> {requested}:
            what the fill left.
          </li>
          <li>
            Its sender is {filler}, whose Transaction created it, but{" "}
            <em>"Creator"</em> still names Wallet A: the order is still Wallet
            A's.
          </li>
        </BulletList>
        <p>
          Click the <ButtonName icon={Undo2}>Cancel order</ButtonName> button,
          then the <em>"Submit"</em> button in the preview: Wallet A consumes
          the note and gets its {offered} back. Only the creator's consume does
          that: the script sends anyone else's down the fill path.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Cancel the remainder."
          titleWhenCompleted={`Wallet A took back ${
            cancelled ? sides(cancelled.order).offered : offered
          }.`}
          description={
            <p>
              On the remainder's note page, click the{" "}
              <ButtonName icon={Undo2}>Cancel order</ButtonName> button, then
              the <em>"Submit"</em> button in the preview.
            </p>
          }
          hint={
            remainderGone && (
              <p>
                The rest of the order was filled: nothing is left to cancel.
                Place a new order from Wallet A, as in step 2, then cancel it
                from its note page.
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

export default Step6;
