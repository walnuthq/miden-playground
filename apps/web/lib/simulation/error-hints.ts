import type { ExecutionError } from "@/lib/utils/execution-error";

// The hints a failed run's log adds to the error, for every run: a
// procedure's, a note's, a transaction script's. SDK-free, for the unit
// tests.

// The executor asks the keystore for a signature it doesn't have. An event,
// not an assertion: the SDK gives it no code, so it's matched on the message.
const AUTH_REQUEST_EVENT = "miden::protocol::auth::request";

// The kernel's check, at the end of a transaction, that no asset appeared or
// vanished (`ERR_EPILOGUE_TOTAL_NUMBER_OF_ASSETS_MUST_STAY_THE_SAME`,
// miden-protocol 0.17.1 `asm/kernels/transaction-core/src/epilogue.masm`). The
// executor reports the code only (`error.masm.errorCode`): the first felt of
// the Blake3 hash of the message "total number of assets in the account and
// all involved notes must stay the same" (`error_code_from_msg`, miden-core),
// so it changes if the message does.
export const ASSETS_NOT_CONSERVED_CODE = "4544980346559459778";

// The kernel's check that a vault holds what is removed from it
// (`ERR_VAULT_FUNGIBLE_ASSET_AMOUNT_LESS_THAN_AMOUNT_TO_WITHDRAW`, same file's
// kernel): "failed to remove the fungible asset from the vault since the
// amount of the asset in the vault is less than the amount to remove".
export const VAULT_SHORT_CODE = "644413868907058392";

export const targetErrorHint = ({ message, assertion }: ExecutionError) => {
  if (message.includes(AUTH_REQUEST_EVENT)) {
    return "This account's key isn't in the Playground, so its transactions can't be simulated: pick a No Auth account or a wallet created here.";
  }
  switch (assertion?.errorCode) {
    case ASSETS_NOT_CONSERVED_CODE:
      return "The assets of the account and the notes must add up to the same total before and after the transaction. A note's asset isn't received on its own: the script has to move each one to the account (the wallet's receive_asset) or to an output note. Run the note without an asset if its script doesn't take one.";
    case VAULT_SHORT_CODE:
      return "The account's vault holds less of the asset than the transaction removes from it. On the simulated account, add the asset to its vault, or raise its amount.";
    default:
      return undefined;
  }
};

// The error a failed run logs: the SDK's message, cleaned, and its hint.
export const targetErrorText = (error: ExecutionError) => {
  const hint = targetErrorHint(error);
  return hint ? `${error.message}\n${hint}` : error.message;
};
