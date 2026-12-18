import type { ReactNode } from "react";
import TutorialLink from "@/components/tutorials/tutorial-link";
import type { Account } from "@/lib/types/account";

// A link to an account's page, plain text until the setup has created it.
const WalletLink = ({
  account,
  children,
}: {
  account?: Account;
  children: ReactNode;
}) =>
  account ? (
    <TutorialLink href={`/accounts/${account.identifier}`}>
      {children}
    </TutorialLink>
  ) : (
    children
  );

export default WalletLink;
