import { accountIdFromPrefixSuffix } from "./account.ts";

// What the rule needs of an output note. `scriptRoot` and `storage` are
// absent when the executor couldn't rebuild the note in full.
export type OutputNoteSummary = {
  type: "public" | "private";
  scriptRoot?: string;
  // The note's storage items, as decimal felts.
  storage?: string[];
};

export type PrivateNoteTarget =
  // The transaction creates no private note: nothing to deliver.
  | { kind: "none" }
  // Every private note it creates is a P2ID note to this account.
  | { kind: "target"; accountId: string }
  // It creates private notes the Playground can't deliver.
  | { kind: "undeliverable"; reason: string };

// Who a transaction's private output notes go to: a private note's details
// never reach the chain, so whoever creates it sends them to its recipient
// through the note transport. `useTransaction` takes one target for the whole
// transaction, and sends it every private note: there is one only when all of
// them are P2ID notes to the same account, read from their storage
// (`[target id suffix, target id prefix, salt, salt]`). Anything else is left
// alone rather than sent to the wrong account.
export const privateNoteTarget = (
  notes: OutputNoteSummary[],
  p2idScriptRoot: string,
): PrivateNoteTarget => {
  const privateNotes = notes.filter(({ type }) => type === "private");
  if (privateNotes.length === 0) {
    return { kind: "none" };
  }
  const targets = new Set<string>();
  for (const { scriptRoot, storage } of privateNotes) {
    if (scriptRoot === undefined || storage === undefined) {
      return {
        kind: "undeliverable",
        reason: "a private note's details aren't known",
      };
    }
    const [suffix, prefix] = storage;
    if (
      scriptRoot !== p2idScriptRoot ||
      storage.length !== 4 ||
      suffix === undefined ||
      prefix === undefined
    ) {
      return {
        kind: "undeliverable",
        reason: "a private note isn't a P2ID note",
      };
    }
    targets.add(accountIdFromPrefixSuffix(prefix, suffix));
  }
  const [accountId] = targets;
  return targets.size === 1 && accountId
    ? { kind: "target", accountId }
    : {
        kind: "undeliverable",
        reason: "the private notes go to several accounts",
      };
};
