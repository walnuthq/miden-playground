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

export const noteConsumed = ({ state }: InputNote) =>
  state.includes("consumed") || state === "expected";

// Whether a note's page and the Notes table offer "Consume note" (to the
// account that can): never for a swap order, whose only ways out are a fill,
// a cancel or a match (spec/dex-tutorial.md, "The generic consume").
export const offersPlainConsume = (inputNote: InputNote) =>
  !noteConsumed(inputNote) && !swapOrder(inputNote);
