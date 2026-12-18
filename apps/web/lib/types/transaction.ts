import type { FungibleAsset } from "@/lib/types/asset";
import type { NoteType, StandardNote } from "@/lib/types/note";

export const transactionTypes = {
  mint: "Mint",
  consume: "Consume notes",
  send: "Send",
  custom: "Custom",
  // Swap orders (spec/dex-tutorial.md): placed from a wallet's transaction
  // menu, filled, cancelled and matched from the order's note page.
  swap: "Swap order",
  fill: "Fill order",
  cancel: "Cancel order",
  match: "Match orders",
} as const;

export type TransactionType = keyof typeof transactionTypes;

export type CreateTransactionDialogStep = "select" | "configure" | "preview";

export type TransactionNote = {
  id: string;
  type: NoteType;
  scriptRoot: string;
  scriptId: string;
  senderId: string;
  fungibleAssets: FungibleAsset[];
  storage: string[];
  standard?: StandardNote;
};

export type Transaction = {
  id: string;
  status: string;
  accountId: string;
  scriptRoot: string;
  inputNotes: TransactionNote[];
  outputNotes: TransactionNote[];
  updatedAt: number;
};
