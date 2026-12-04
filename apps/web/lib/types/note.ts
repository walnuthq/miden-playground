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
// `P2ideNote`) when the note enters the app state. Ids are written as
// `senderId` is. Read the target through `noteTargetId`
// (lib/utils/note-target.ts): notes persisted before this field existed lack
// it.
export type StandardNote = {
  kind: "p2id" | "p2ide";
  targetId: string;
  // P2IDE only, when set.
  reclaimHeight?: number;
  timelockHeight?: number;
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
