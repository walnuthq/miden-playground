import type { StandardNote } from "../types/note.ts";

// What the rule needs of an output note. `scriptRoot` is absent when the
// executor couldn't rebuild the note in full; `standard` is the SDK's decoding
// of a P2ID or P2IDE note's storage (`decodeStandardNote`, lib/web-client.ts).
export type OutputNoteSummary = {
  type: "public" | "private";
  scriptRoot?: string;
  standard?: StandardNote;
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
// them are P2ID notes to the same account. Anything else is left alone rather
// than sent to the wrong account.
export const privateNoteTarget = (
  notes: OutputNoteSummary[],
): PrivateNoteTarget => {
  const privateNotes = notes.filter(({ type }) => type === "private");
  if (privateNotes.length === 0) {
    return { kind: "none" };
  }
  const targets = new Set<string>();
  for (const { scriptRoot, standard } of privateNotes) {
    if (scriptRoot === undefined) {
      return {
        kind: "undeliverable",
        reason: "a private note's details aren't known",
      };
    }
    if (standard?.kind !== "p2id") {
      return {
        kind: "undeliverable",
        reason: "a private note isn't a P2ID note",
      };
    }
    targets.add(standard.targetId);
  }
  const [accountId] = targets;
  return targets.size === 1 && accountId
    ? { kind: "target", accountId }
    : {
        kind: "undeliverable",
        reason: "the private notes go to several accounts",
      };
};
