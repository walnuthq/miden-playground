import type { ReactNode } from "react";
import usePostQuantumWallet from "@/components/tutorials/post-quantum-wallet/use-post-quantum-wallet";
import TutorialLink from "@/components/tutorials/tutorial-link";

// A link to the wallet's page, plain text until the wallet exists.
const WalletPageLink = ({ children }: { children: ReactNode }) => {
  const { wallet } = usePostQuantumWallet();
  return wallet ? (
    <TutorialLink href={`/accounts/${wallet.identifier}`}>
      {children}
    </TutorialLink>
  ) : (
    children
  );
};

export default WalletPageLink;
