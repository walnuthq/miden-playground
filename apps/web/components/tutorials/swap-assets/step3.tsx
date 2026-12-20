import NextStepButton from "@/components/tutorials/next-step-button";
import {
  BulletList,
  CodeBlock,
  InlineCode,
} from "@/components/tutorials/prose";
import NoteLink from "@/components/tutorials/swap-assets/note-link";
import useSwapAssets, {
  useOnNotePage,
} from "@/components/tutorials/swap-assets/use-swap-assets";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// Lines of the built-in `pswap` script (lib/types/default-scripts/pswap.ts),
// quoted whole so that "Show in editor" finds them: the creator check in
// `main`, and the payout formula's doc comment.
const CREATOR_CHECK = `exec.is_consumer_creator
if.true
    drop drop
    exec.handle_reclaim
else
    exec.execute_pswap
end`;

const PAYOUT_FORMULA = `#! Computes the proportional amount of offered tokens for a given fill amount.
#!
#! Formula: \`payout = floor((offered * fill_amount) / fill_reference)\`, where the caller passes
#! \`fill_reference = max(total_fill, min_requested_amount)\` so an over-fill divides by the fill
#! itself (whole offered side) rather than \`min_requested_amount\` (see \`execute_pswap\`).`;

// No action but a visit: the order's note page.
const useCompleted = () => useOnNotePage(useSwapAssets().order?.noteId);

const Step3: TutorialStep = {
  title: "Read the order.",
  Content: () => {
    const completed = useCompleted();
    const { order, sides, pswapScript } = useSwapAssets();
    const { offered, requested } = order
      ? sides(order.order)
      : { offered: "100 MDN", requested: "25 GLD" };
    return (
      <>
        <p>
          <NoteLink noteId={order?.noteId}>Open the order's note page</NoteLink>
          . It's listed on the{" "}
          <TutorialLink href="/notes">Notes page</TutorialLink> a few seconds
          after the Transaction. The <em>"Script"</em> row reads{" "}
          <strong>pswap</strong>, the standard note script every order runs, and{" "}
          <em>"Decoded Note Storage"</em> reads the order:
        </p>
        <BulletList>
          <li>
            <em>"Creator"</em>: Wallet A, who gets paid and who alone can take
            the order back.
          </li>
          <li>
            <em>"Offers"</em>: {offered}, the asset the note holds, and{" "}
            <em>"Asks for"</em>: {requested}.
          </li>
          <li>
            <em>"Order ID"</em>: the same on every note of this order, as you'll
            see.
          </li>
          <li>
            <em>"Fill round"</em>: 0, the order as placed.
          </li>
        </BulletList>
        <p>
          Under the table, a line says where the order stands:{" "}
          <em>
            "Open: {offered} for {requested}"
          </em>
          .
        </p>
        <p>
          The script is{" "}
          <TutorialLink href="/scripts/pswap">the built-in pswap</TutorialLink>,
          read-only. Its <InlineCode>main</InlineCode> procedure first checks
          who consumes the note: its creator takes the offered asset back,
          anyone else fills the order.
        </p>
        <CodeBlock code={CREATOR_CHECK} script={pswapScript} />
        <p>
          A fill pays in proportion to the part of the requested asset it
          brings, rounded down in the creator's favour:
        </p>
        <CodeBlock code={PAYOUT_FORMULA} script={pswapScript} />
        <TutorialStepAlert
          completed={completed}
          title="Action required: Open the order's note page."
          titleWhenCompleted="This note is Wallet A's order."
          description={
            <p>
              Open the order's note page from the link above, or from the{" "}
              <TutorialLink href="/notes">Notes page</TutorialLink>: its{" "}
              <em>"Script"</em> reads <strong>pswap</strong>.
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

export default Step3;
