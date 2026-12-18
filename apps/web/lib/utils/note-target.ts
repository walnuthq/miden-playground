import { P2ID_NOTE_CODE } from "../constants.ts";
import type { StandardNote } from "../types/note.ts";
import { accountIdFromPrefixSuffix } from "./account.ts";

// Who a P2ID or P2IDE note pays, as the SDK decoded it when the note entered
// the app state (`standard`, lib/web-client.ts), or "" for any other note: a
// swap order (PSWAP) has none. Read a note's target here, never from its
// storage.
export const noteTargetId = ({
  standard,
  scriptRoot,
  storage,
}: {
  standard?: StandardNote;
  scriptRoot: string;
  storage: string[];
}) => {
  if (standard) {
    return standard.kind === "pswap" ? "" : standard.targetId;
  }
  // The one place P2ID's storage layout stays written down
  // (`[target id suffix, target id prefix, salt, salt]`), added 2026-12-04
  // for notes without `standard`: those persisted before it existed (a
  // transaction's notes are converted once, at submission; saved projects,
  // tutorial snapshots) and input notes whose record has no metadata yet (an
  // imported note, until the sync finds it on chain), which the SDK can't
  // decode. Goes once old states have aged out and the SDK decodes a record
  // without its metadata.
  if (scriptRoot === P2ID_NOTE_CODE) {
    const [suffix, prefix] = storage;
    if (suffix !== undefined && prefix !== undefined) {
      return accountIdFromPrefixSuffix(prefix, suffix);
    }
  }
  return "";
};
