import { toast } from "sonner";
import { executionError } from "@/lib/utils/execution-error";

// What to tell the user of an error from the adapter's `waitForTransaction`.
// Bread also rejects when it can't tell what happened (no confirmation in
// time, a result it no longer has): only its own word that nothing was sent
// makes asking again safe.
export const walletFailure = (error: unknown) => {
  const { message } = executionError(error);
  // The site was disconnected meanwhile, as on a network switch: Bread no
  // longer answers it, whatever became of the transaction.
  if (message.includes("NOT_GRANTED")) {
    return undefined;
  }
  return {
    title: /nothing was sent|was not sent/i.test(message)
      ? "Bread Wallet didn't send the transaction."
      : "Bread Wallet couldn't confirm the transaction.",
    description: message,
  };
};

// Bread Wallet answers a request once it has queued the transaction, before it
// executes, proves and submits it: the dialog that asked for it is closed by
// the time it fails. `outcome` is the adapter's `waitForTransaction`.
export const reportWalletFailure = (outcome: Promise<unknown>) => {
  outcome.catch((error) => {
    const failure = walletFailure(error);
    if (failure) {
      toast.error(failure.title, { description: failure.description });
    }
  });
};
