import { Handshake } from "lucide-react";
import NextTutorialButton from "@/components/tutorials/next-tutorial-button";
import { BulletList, ButtonName } from "@/components/tutorials/prose";
import NoteLink from "@/components/tutorials/swap-assets/note-link";
import useSwapAssets from "@/components/tutorials/swap-assets/use-swap-assets";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// Wallet C consumed two orders in one Transaction: the match. Collecting the
// paybacks afterwards is left to the reader.
const useCompleted = () => !!useSwapAssets().match;

const Step8: TutorialStep = {
  title: "Match them.",
  Content: () => {
    const completed = useCompleted();
    const { pair, match, orderLabel } = useSwapAssets();
    const label =
      (pair && orderLabel(pair.b.order)) ?? "25 GLD for 100 MDN · Wallet B";
    // Unequal orders at the same price leave the rest of one open. Once
    // matched, the orders are gone: the match's own notes are counted.
    const created = match?.created ?? pair?.created ?? 2;
    return (
      <>
        <p>
          <NoteLink noteId={pair?.a.noteId}>
            Open Wallet A's new order's note page
          </NoteLink>{" "}
          and click the <ButtonName icon={Handshake}>Match orders</ButtonName>{" "}
          button. It shows on an order when another open order trades against it
          at the same price. In the <em>"Configure match transaction"</em>{" "}
          dialog:
        </p>
        <BulletList>
          <li>
            <em>"Other order"</em>: Wallet B's, <strong>{label}</strong>. The
            dialog picks the first open order at the same price: if it picked
            another, pick this one.
          </li>
          <li>
            <em>"Executing account"</em>: <strong>Wallet C</strong>, the only
            one offered. The Transaction consumes both orders, and for its own
            order a creator's consume would take it back instead of filling it:
            neither Wallet A nor Wallet B can execute the match.
          </li>
        </BulletList>
        <p>
          The lines under the fields say what each creator receives, and that
          Wallet C pays nothing and receives nothing. Click the{" "}
          <em>"Preview"</em> button: 2 notes will be consumed and {created}{" "}
          created, and Wallet C's vault doesn't change. Each order fills the
          other: what one note pays out is exactly what the other's fill takes,
          so the assets only move between the two notes and the new ones
          {created > 2
            ? ": a payback for each creator, and the rest of the larger order"
            : ", a payback for each creator"}
          . Click the <em>"Submit"</em> button.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Match the two orders with Wallet C."
          titleWhenCompleted="Wallet C matched the two orders."
          description={
            <p>
              On Wallet A's order's note page, click the{" "}
              <ButtonName icon={Handshake}>Match orders</ButtonName> button,
              keep Wallet C as the executing account, then submit.
            </p>
          }
        />
        {completed && (
          <>
            <p>
              Congratulations! You traded two tokens with orders that live in
              notes, on a MockChain: placed one, filled part of it, collected
              its payback, cancelled the rest, and matched two orders through a
              wallet that holds neither token.{" "}
              {match?.leftOpen
                ? "One order's status line now reads \"Filled\", the other's says what stays open"
                : 'Each order\'s status line now reads "Filled"'}
              , and each creator has a payback to collect: click the{" "}
              <em>"Consume all notes"</em> button on Wallet A's page and on
              Wallet B's.
            </p>
            <p>This tutorial left out:</p>
            <BulletList>
              <li>
                Solvers: who would look for orders to match, and what they would
                earn for it. Here Wallet C gains nothing. A solver finds orders
                by their note tag, derived from their pair of tokens: it watches
                the tags of the pairs it trades, then reads each order it finds.
              </li>
              <li>
                Prices and price feeds, and an order book listing every open
                order.
              </li>
              <li>
                Orders at different prices. The Playground matches only orders
                at the same price, which settle each other exactly. Orders at
                crossing prices can be matched too, by filling one with more
                than it asks for: the surplus goes to one creator, with no
                script. A matcher that holds both tokens can keep the spread
                instead, by filling each order from its own vault as any account
                can: the standard note itself pays a matcher nothing.
              </li>
              <li>
                The minimum fill step an order can set: the Playground's orders
                set none.
              </li>
              <li>Private orders and paybacks, and Testnet with its fees.</li>
              <li>
                A plain consume of an order by anyone but its creator fills it
                in full, with no amount to choose. The Playground never offers
                one, but another client or a script can.
              </li>
            </BulletList>
          </>
        )}
      </>
    );
  },
  NextStepButton: () => {
    const completed = useCompleted();
    return <NextTutorialButton disabled={!completed} />;
  },
};

export default Step8;
