import type { FungibleAsset } from "@/lib/types/asset";

export const noteTypes = {
  public: "Public",
  private: "Private",
} as const;

export type NoteType = keyof typeof noteTypes;

export const noteStates = {
  expected: "Expected",
  unverified: "Unverified",
  committed: "Committed",
  invalid: "Invalid",
  "processing-authenticated": "Processing Authenticated",
  "processing-unauthenticated": "Processing Unauthenticated",
  "consumed-authenticated-local": "Consumed Authenticated Local",
  "consumed-unauthenticated-local": "Consumed Unauthenticated Local",
  "consumed-external": "Consumed External",
} as const;

export type NoteState = keyof typeof noteStates;

// A standard note's decoded storage, read by the SDK (`P2idNote`,
// `P2ideNote`, `PswapNote`) when the note enters the app state. Ids are
// written as `senderId` is. Read the target through `noteTargetId`
// (lib/utils/note-target.ts): notes persisted before this field existed lack
// it.
export type StandardNote = PaymentNote | SwapOrderNote;

// A P2ID or P2IDE note: pays its target.
export type PaymentNote = {
  kind: "p2id" | "p2ide";
  targetId: string;
  // P2IDE only, when set.
  reclaimHeight?: number;
  timelockHeight?: number;
};

// A PSWAP note: a swap order (spec/dex-tutorial.md). It offers the note's one
// fungible asset (`fungibleAssets[0]`) for `requestedAmount` of
// `requestedFaucetId`, fillable in parts, each fill paid back to `creatorId`.
// No target: anyone but the creator fills it, the creator cancels it. Read it
// through `swapOrder` (lib/utils/swap-order.ts).
export type SwapOrderNote = {
  kind: "pswap";
  // The order's owner: a remainder's sender is the account that filled its
  // parent.
  creatorId: string;
  requestedFaucetId: string;
  // Base units, as a decimal string.
  requestedAmount: string;
  // Shared by the order, its remainders and its paybacks, as a decimal string
  // (the serial number's second element).
  orderId: string;
  // Fill rounds before this note: 0 for the order as placed, +1 per remainder.
  depth: number;
  paybackType: NoteType;
};

export type InputNote = {
  id: string;
  type: NoteType;
  state: NoteState;
  tag: string;
  serialNum: string;
  senderId: string;
  scriptRoot: string;
  scriptId: string;
  fungibleAssets: FungibleAsset[];
  storage: string[];
  standard?: StandardNote;
  nullifier: string;
  // The block the note was included in, 0 until it's committed.
  blockNum: number;
  noteFileBytes: string;
  updatedAt: number;
};
