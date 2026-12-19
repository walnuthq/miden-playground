import { toast } from "sonner";

// Bread Wallet answers a request once it has queued the transaction, before it
// executes, proves and submits it. `outcome` is the adapter's
// `waitForTransaction`, which rejects with the wallet's reason when the
// transaction failed, or when the wallet couldn't confirm it in time: the
// dialog that asked for it is closed by then, so tell the user.
export const reportWalletFailure = (outcome: Promise<unknown>) => {
  outcome.catch((error) =>
    toast.error("Bread Wallet didn't complete the transaction.", {
      description: error instanceof Error ? error.message : String(error),
    }),
  );
};
