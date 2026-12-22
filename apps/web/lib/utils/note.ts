import type { InputNote } from "@/lib/types/note";
import { swapOrder } from "@/lib/utils/swap-order";

// Unused at the moment.
// export const defaultInputNote = (): InputNote => ({
//   id: "",
//   type: "public",
//   state: "committed",
//   tag: "",
//   serialNum: "",
//   senderId: "",
//   scriptRoot: "",
//   scriptId: "",
//   fungibleAssets: [],
//   storage: [],
//   nullifier: "",
//   blockNum: 0,
//   noteFileBytes: "",
//   updatedAt: Date.now(),
// });

// Whether a note can't be consumed (any more, or yet). "processing": a local
// transaction consuming it was submitted and isn't committed yet. The sync
// rebuilds the accounts' consumable notes from this, and would list the note
// again until the commit. If the transaction is discarded, the client puts the
// note back to committed.
export const noteConsumed = ({ state }: InputNote) =>
  state.includes("consumed") ||
  state.startsWith("processing") ||
  state === "expected";

// Whether a note's page and the Notes table offer "Consume note" (to the
// account that can): never for a swap order, whose only ways out are a fill,
// a cancel or a match (spec/dex-tutorial.md, "The generic consume").
export const offersPlainConsume = (inputNote: InputNote) =>
  !noteConsumed(inputNote) && !swapOrder(inputNote);

// Whether a note is a swap order still open to a fill, a cancel or a match:
// not consumed as the notes list says, nor by a transaction of the app state
// it doesn't show yet (`spent`, from `spentNoteIds`).
export const isOpenOrder = (inputNote: InputNote, spent: Set<string>) =>
  !noteConsumed(inputNote) &&
  !spent.has(inputNote.id) &&
  !!swapOrder(inputNote);
