import NextStepButton from "@/components/tutorials/next-step-button";
import { BulletList } from "@/components/tutorials/prose";
import useSwapAssets from "@/components/tutorials/swap-assets/use-swap-assets";
import WalletLink from "@/components/tutorials/swap-assets/wallet-link";
import TutorialSetupAlert from "@/components/tutorials/tutorial-setup-alert";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import useTutorialSetup from "@/components/tutorials/use-tutorial-setup";
import type { TutorialStep } from "@/lib/types/tutorial";

const Step1: TutorialStep = {
  title: "Meet orders that live in notes.",
  Content: () => {
    const { walletA, walletB, walletC, mdnFaucet, gldFaucet } = useSwapAssets();
    return (
      <>
        <p>
          On Miden, trading two tokens needs no exchange contract. An order is a{" "}
          <strong>note</strong>: it holds the asset its creator offers, and its
          script hands that asset over to whoever brings the asset it asks for,
          all of it or a part. The note stays on chain until it's filled or its
          creator takes it back.
        </p>
        <p>
          In this tutorial, you'll trade with the standard{" "}
          <strong>PSWAP</strong> (partial-fill swap) note on a MockChain: place
          an order, fill part of it, collect what it pays back, cancel the rest,
          then match two opposite orders through a third wallet. The MockChain
          charges no fee and skips proving, so each Transaction is done at once.
        </p>
        <p>The Playground has set up five accounts for you:</p>
        <BulletList>
          <li>
            <WalletLink account={mdnFaucet}>MDN Faucet</WalletLink> and{" "}
            <WalletLink account={gldFaucet}>GLD Faucet</WalletLink>: the
            fungible faucets that issued the two tokens, MDN and GLD.
          </li>
          <li>
            <WalletLink account={walletA}>Wallet A</WalletLink>: holds 1,000
            MDN. It will place the orders.
          </li>
          <li>
            <WalletLink account={walletB}>Wallet B</WalletLink>: holds 1,000
            GLD. It will fill them.
          </li>
          <li>
            <WalletLink account={walletC}>Wallet C</WalletLink>: holds nothing.
            It will match two orders at the end.
          </li>
        </BulletList>
        <TutorialStepAlert
          title="Explore the accounts."
          description={
            <p>
              Click each account to see its current state, and check that Wallet
              A holds MDN and Wallet B holds GLD.
            </p>
          }
        />
        <TutorialSetupAlert />
      </>
    );
  },
  NextStepButton: () => {
    // The five accounts are created when the tutorial opens, Wallet C last.
    const { ready } = useTutorialSetup();
    return <NextStepButton disabled={!ready} />;
  },
};

export default Step1;
