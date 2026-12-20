import {
  type MidenClient,
  AccountId as WasmAccountId,
  type ConsumableNoteRecord as WasmConsumableNoteRecordType,
  Felt as WasmFelt,
  NoteAndArgs as WasmNoteAndArgs,
  NoteAndArgsArray as WasmNoteAndArgsArray,
  NoteType as WasmNoteType,
  TransactionFilter as WasmTransactionFilter,
  TransactionId as WasmTransactionId,
  type TransactionId as WasmTransactionIdType,
  TransactionRequestBuilder as WasmTransactionRequestBuilder,
  type TransactionRequest as WasmTransactionRequestType,
  type TransactionResult as WasmTransactionResultType,
  type WasmWebClient,
  Word as WasmWord,
} from "@miden-sdk/miden-sdk";
import {
  PrivateNoteDeliveryError,
  useExecuteProgram,
  useMiden,
  useResendPrivateNotes,
  useSyncControl,
  useSyncState,
  useTransaction,
} from "@miden-sdk/react";
import { toast } from "sonner";
import useGlobalContext from "@/components/global-context/hook";
import { useParaWallet } from "@/components/providers/para-wallet-context";
import { asMockClient, proveMockBlock } from "@/lib/mock-chain";
import { underMockSyncLock } from "@/lib/mock-sync-lock";
import type { NoteType } from "@/lib/types/note";
import type { MidenInput, ProcedureExport, Script } from "@/lib/types/script";
import type {
  CreateTransactionDialogStep,
  TransactionType,
} from "@/lib/types/transaction";
import { privateNoteTarget } from "@/lib/utils/private-note-target";
import {
  SWAP_ORDER_CONSUME_ERROR,
  SWAP_ORDER_GONE_ERROR,
} from "@/lib/utils/swap-order";
import {
  isSwapOrderRecord,
  outputNoteSummaries,
  procedureCallScript,
  wasmAccountToAccount,
  wasmTransactionToTransaction,
} from "@/lib/web-client";

// How long a Para transaction waits for the app client's ongoing sync.
const SYNC_IDLE_TIMEOUT_MS = 5000;

const useTransactions = () => {
  const {
    accounts,
    submittingTransaction,
    createTransactionDialogOpen,
    createTransactionDialogAccountId,
    createTransactionDialogTransactionType,
    createTransactionDialogStep,
    createTransactionDialogConsumableNotes,
    createTransactionDialogNoteIds,
    createTransactionDialogTransactionRequest,
    createTransactionDialogTransactionResult,
    transactions,
    scripts,
    dispatch,
  } = useGlobalContext();
  const { client, sync } = useMiden();
  const { lastSyncTime } = useSyncState();
  const { execute: executeProgram } = useExecuteProgram();
  const { execute } = useTransaction();
  const { resend } = useResendPrivateNotes();
  const { pauseSync, resumeSync } = useSyncControl();
  const paraWallet = useParaWallet();
  const openCreateTransactionDialog = ({
    accountId = "",
    transactionType = "consume",
    step = "select",
    consumableNotes = [],
    noteIds = [],
    transactionRequest = null,
    transactionResult = null,
  }: {
    accountId?: string;
    transactionType?: TransactionType;
    step?: CreateTransactionDialogStep;
    consumableNotes?: WasmConsumableNoteRecordType[];
    noteIds?: string[];
    transactionRequest?: WasmTransactionRequestType | null;
    transactionResult?: WasmTransactionResultType | null;
  }) =>
    dispatch({
      type: "OPEN_CREATE_TRANSACTION_DIALOG",
      payload: {
        accountId,
        transactionType,
        step,
        consumableNotes,
        noteIds,
        transactionRequest,
        transactionResult,
      },
    });
  const closeCreateTransactionDialog = () =>
    dispatch({
      type: "CLOSE_CREATE_TRANSACTION_DIALOG",
    });
  const newMintTransactionRequest = async ({
    targetAccountId,
    faucetId,
    noteType,
    amount,
  }: {
    targetAccountId: string;
    faucetId: string;
    noteType: NoteType;
    amount: bigint;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const wasmNoteTypes = {
      public: WasmNoteType.Public,
      private: WasmNoteType.Private,
    } as const;
    const transactionRequest = await client.newMintTransactionRequest(
      WasmAccountId.fromHex(targetAccountId),
      WasmAccountId.fromHex(faucetId),
      wasmNoteTypes[noteType],
      amount,
    );
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(faucetId),
      transactionRequest,
    );
    return { transactionRequest, transactionResult };
  };
  const newConsumeTransactionRequest = async ({
    accountId,
    noteIds,
  }: {
    accountId: string;
    noteIds: string[];
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const wasmInputNoteRecords = await Promise.all(
      noteIds.map((noteId) => client.getInputNote(noteId)),
    );
    const records = wasmInputNoteRecords.filter(
      (inputNoteRecord) => inputNoteRecord !== undefined,
    );
    // An order never goes through a plain consume: anyone else's would fill
    // it in full, its creator's would cancel it (spec/dex-tutorial.md).
    if (records.some(isSwapOrderRecord)) {
      throw new Error(SWAP_ORDER_CONSUME_ERROR);
    }
    const notes = records.map((inputNoteRecord) => inputNoteRecord.toNote());
    const transactionRequest = await client.newConsumeTransactionRequest(
      notes,
      WasmAccountId.fromHex(accountId),
    );
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(accountId),
      transactionRequest,
    );
    return { transactionRequest, transactionResult };
  };
  const newSendTransactionRequest = async ({
    senderAccountId,
    targetAccountId,
    faucetId,
    noteType,
    amount,
  }: {
    senderAccountId: string;
    targetAccountId: string;
    faucetId: string;
    noteType: NoteType;
    amount: bigint;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const wasmNoteTypes = {
      public: WasmNoteType.Public,
      private: WasmNoteType.Private,
    } as const;
    const transactionRequest = await client.newSendTransactionRequest(
      WasmAccountId.fromHex(senderAccountId),
      WasmAccountId.fromHex(targetAccountId),
      WasmAccountId.fromHex(faucetId),
      wasmNoteTypes[noteType],
      amount,
    );
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(senderAccountId),
      transactionRequest,
    );
    return { transactionRequest, transactionResult };
  };
  // An order's note, read fresh from the store: a wasm `Note` is consumed by
  // the request it's passed to.
  const orderNote = async (midenClient: WasmWebClient, noteId: string) => {
    const record = await midenClient.getInputNote(noteId);
    if (!record) {
      throw new Error("This order isn't in the client's store.");
    }
    // Consumed meanwhile, by a transaction the notes list doesn't show yet
    // (it follows a sync): the SDK's own error for it names no order.
    if (record.isConsumed() || record.isProcessing()) {
      throw new Error(SWAP_ORDER_GONE_ERROR);
    }
    return record.toNote();
  };
  // A swap order (the standard PSWAP note, spec/dex-tutorial.md): `offered`
  // of the account's asset for `requested` of another, both in base units.
  // Public note and public payback, on the MockChain only.
  const newSwapOrderTransactionRequest = async ({
    accountId,
    offeredFaucetId,
    offeredAmount,
    requestedFaucetId,
    requestedAmount,
  }: {
    accountId: string;
    offeredFaucetId: string;
    offeredAmount: bigint;
    requestedFaucetId: string;
    requestedAmount: bigint;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const transactionRequest = await client.newPswapCreateTransactionRequest(
      WasmAccountId.fromHex(accountId),
      WasmAccountId.fromHex(offeredFaucetId),
      offeredAmount,
      WasmAccountId.fromHex(requestedFaucetId),
      requestedAmount,
      WasmNoteType.Public,
      WasmNoteType.Public,
    );
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(accountId),
      transactionRequest,
    );
    return { transactionRequest, transactionResult };
  };
  // A fill of `amount` (base units of the requested asset, from the account's
  // vault) against the order held by note `noteId`.
  const newFillOrderTransactionRequest = async ({
    accountId,
    noteId,
    amount,
  }: {
    accountId: string;
    noteId: string;
    amount: bigint;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const transactionRequest = await client.newPswapConsumeTransactionRequest(
      await orderNote(client, noteId),
      WasmAccountId.fromHex(accountId),
      amount,
      0n,
    );
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(accountId),
      transactionRequest,
    );
    return { transactionRequest, transactionResult };
  };
  // A match: the account consumes two orders in one transaction, each filled
  // from the other's note (note args `[account_fill, note_fill, 0, 0]`, the
  // account paying nothing), with the fills `matchFills` gives
  // (spec/dex-tutorial.md, "Spike findings, 3"). The account is neither
  // creator and needs none of the traded assets.
  const newMatchOrdersTransactionRequest = async ({
    accountId,
    legs,
  }: {
    accountId: string;
    legs: { noteId: string; fill: bigint }[];
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const notesAndArgs = [];
    for (const { noteId, fill } of legs) {
      notesAndArgs.push(
        new WasmNoteAndArgs(
          await orderNote(client, noteId),
          WasmWord.newFromFelts([
            new WasmFelt(0n),
            new WasmFelt(fill),
            new WasmFelt(0n),
            new WasmFelt(0n),
          ]),
        ),
      );
    }
    const transactionRequest = new WasmTransactionRequestBuilder()
      .withInputNotes(new WasmNoteAndArgsArray(notesAndArgs))
      .build();
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(accountId),
      transactionRequest,
    );
    return { transactionRequest, transactionResult };
  };
  // The creator takes back what is left of the order held by note `noteId`.
  const newCancelOrderTransactionRequest = async ({
    accountId,
    noteId,
  }: {
    accountId: string;
    noteId: string;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const transactionRequest = await client.newPswapCancelTransactionRequest(
      await orderNote(client, noteId),
      WasmAccountId.fromHex(accountId),
    );
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(accountId),
      transactionRequest,
    );
    return { transactionRequest, transactionResult };
  };
  const newCustomTransactionRequest = async ({
    senderAccountId,
    transactionRequest,
  }: {
    senderAccountId: string;
    transactionRequest: WasmTransactionRequestType;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(senderAccountId),
      transactionRequest,
    );
    return { transactionRequest, transactionResult };
  };
  const readWord = async ({
    accountId,
    script,
    procedureExport,
    procedureInputs = [],
  }: {
    accountId: string;
    script: Script;
    procedureExport: ProcedureExport;
    procedureInputs?: MidenInput[];
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const transactionScript = await procedureCallScript({
      client,
      script,
      procedureExport,
      procedureInputs,
    });
    const { stack } = await executeProgram({
      accountId,
      script: transactionScript,
    });
    return new WasmWord(new BigUint64Array(stack.slice(0, 4)));
  };
  // A transaction went through, but private notes it created didn't reach
  // their recipient, whose assets are in them. Nothing sends them again by
  // itself, and only this browser's store holds them: the toast stays until
  // it's closed, and sends them again.
  const privateNotesUndelivered = (error: PrivateNoteDeliveryError) => {
    const { transactionId, undelivered } = error;
    console.error("Private notes not delivered", {
      transactionId,
      undelivered,
      cause: error.cause,
    });
    toast.error("A private note wasn't delivered.", {
      description:
        undelivered.length > 0
          ? "The transaction went through, but the private note it created didn't reach its recipient's wallet, and its assets are in it. Send it again before closing this tab."
          : "The transaction went through, but the private notes it created couldn't be read to send them to their recipient.",
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
      action:
        undelivered.length > 0
          ? {
              label: "Resend",
              onClick: async () => {
                try {
                  await resend({ transactionId, notes: undelivered });
                  toast.success("Private note delivered.");
                } catch (resendError) {
                  if (resendError instanceof PrivateNoteDeliveryError) {
                    privateNotesUndelivered(resendError);
                  } else {
                    console.error(resendError);
                    toast.error("The private note couldn't be sent.", {
                      description:
                        resendError instanceof Error
                          ? resendError.message
                          : String(resendError),
                    });
                  }
                }
              },
            }
          : undefined,
    });
  };
  // Executes a request, and sends the private notes it creates to their
  // recipient when all of them are P2ID notes to one account, read from the
  // preview. Returns the transaction's id, also when it went through without
  // its notes being delivered.
  const executeAndDeliver = async ({
    accountId,
    transactionRequest,
    transactionResult,
    mock,
  }: {
    accountId: string;
    transactionRequest: WasmTransactionRequestType;
    transactionResult: WasmTransactionResultType;
    mock: boolean;
  }) => {
    const target = privateNoteTarget(outputNoteSummaries(transactionResult));
    if (target.kind === "undeliverable") {
      console.warn(
        `This transaction's private notes aren't sent to their recipient: ${target.reason}.`,
      );
    }
    // Not on the mock chain: it has no wallet to deliver to, and the SDK
    // would wait for a commit that only comes with the block proven below.
    const deliverTo =
      target.kind === "target" && !mock ? target.accountId : null;
    try {
      const { transactionId } = await execute({
        accountId,
        request: transactionRequest,
        ...(deliverTo ? { privateNoteTarget: deliverTo } : {}),
      });
      return transactionId;
    } catch (error) {
      if (!(error instanceof PrivateNoteDeliveryError)) {
        throw error;
      }
      privateNotesUndelivered(error);
      // `execute` syncs once it's done, which the store's readers below
      // count on: it didn't get that far.
      await sync().catch(console.error);
      return error.transactionId;
    }
  };
  const submitNewTransaction = async ({
    accountId,
    transactionRequest,
    transactionResult,
    components,
  }: {
    accountId: string;
    transactionRequest: WasmTransactionRequestType;
    transactionResult: WasmTransactionResultType;
    // The account's components after the transaction, when it changes them
    // (an upgrade): see `recordTransaction`.
    components?: string[];
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    dispatch({ type: "SUBMITTING_TRANSACTION" });
    try {
      const mockClient = await asMockClient(client);
      const transactionId = await executeAndDeliver({
        accountId,
        transactionRequest,
        transactionResult,
        mock: mockClient !== null,
      });
      // Nothing produces blocks on the mock chain: the transaction stays
      // pending until one is proven, and the store learns of it by a sync.
      // `useTransaction` already synced, before the block existed.
      if (mockClient) {
        await proveMockBlock(mockClient, underMockSyncLock);
        await sync();
      }
      return await recordTransaction({
        accountId,
        transactionId,
        transactionResult,
        components,
      });
    } catch (error) {
      dispatch({ type: "TRANSACTION_SUBMITTED" });
      throw error;
    }
  };
  // Adds a submitted transaction to app state, with its account's new state,
  // both read from the store. `components` replaces the account's list in the
  // same dispatch as its new code (an upgrade): sync and later transactions
  // copy the list forward, so it must never lag behind the code.
  const recordTransaction = async ({
    accountId,
    transactionId,
    transactionResult,
    components,
  }: {
    accountId: string;
    transactionId: string;
    transactionResult: WasmTransactionResultType;
    components?: string[];
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const transactions = await client.getTransactions(
      WasmTransactionFilter.ids([WasmTransactionId.fromHex(transactionId)]),
    );
    const transactionRecord = transactions.find(
      (tx) => tx.id().toHex() === transactionId,
    );
    const nextAccount = await client.getAccount(
      WasmAccountId.fromHex(accountId),
    );
    const previousAccount = accounts.find(
      ({ id }) => id === nextAccount?.id().toString(),
    );
    if (!transactionRecord || !nextAccount || !previousAccount) {
      throw new Error("Transaction record or account not found");
    }
    const transaction = wasmTransactionToTransaction({
      record: transactionRecord,
      result: transactionResult,
      scripts,
    });
    // Its multisig data and consumable notes aren't in the store: the reducer
    // keeps the current ones (SUBMIT_TRANSACTION).
    const account = wasmAccountToAccount({
      wasmAccount: nextAccount,
      name: previousAccount.name,
      components: components ?? previousAccount.components,
      updatedAt: lastSyncTime,
    });
    dispatch({
      type: "SUBMIT_TRANSACTION",
      payload: {
        transaction,
        account,
        // serializedMockChain: client.usesMockChain()
        //   ? client.serializeMockChain()
        //   : new Uint8Array(),
      },
    });
    return transactionRecord;
  };
  // Runs a Para Wallet transaction (executed, proven and submitted) on the
  // Para client, whose keystore signs through Para (its modal is the
  // confirmation), and records it. That client builds its own requests rather
  // than relying on the app client, which may be busy syncing. Both share a
  // store, whose lock keeps their syncs and note imports from interleaving,
  // but a transaction doesn't take it, so the app's syncing is paused
  // meanwhile (SUBMITTING_TRANSACTION also stops the app's own syncState),
  // waiting a bounded time for an ongoing sync to finish. `waitForIdle` is
  // typed on MidenClient but not on the WasmWebClient useMiden returns.
  const submitParaTransaction = async (
    run: (
      paraClient: MidenClient,
      accountId: string,
    ) => Promise<{
      txId: WasmTransactionIdType;
      result: WasmTransactionResultType;
    }>,
  ) => {
    if (!client || !paraWallet?.client || !paraWallet.accountId) {
      throw new Error("Para client not ready");
    }
    const { client: paraClient, accountId, takeSignError } = paraWallet;
    dispatch({ type: "SUBMITTING_TRANSACTION" });
    pauseSync();
    try {
      await Promise.race([
        (client as { waitForIdle?: () => Promise<void> }).waitForIdle?.(),
        new Promise((resolve) => setTimeout(resolve, SYNC_IDLE_TIMEOUT_MS)),
      ]);
      takeSignError();
      const { txId, result } = await run(paraClient, accountId);
      return await recordTransaction({
        accountId,
        transactionId: txId.toHex(),
        transactionResult: result,
      });
    } catch (error) {
      dispatch({ type: "TRANSACTION_SUBMITTED" });
      // The executor replaces a failed signature's error with its own.
      throw takeSignError() ?? error;
    } finally {
      resumeSync();
    }
  };
  return {
    submittingTransaction,
    createTransactionDialogOpen,
    createTransactionDialogAccountId,
    createTransactionDialogTransactionType,
    createTransactionDialogStep,
    createTransactionDialogConsumableNotes,
    createTransactionDialogNoteIds,
    createTransactionDialogTransactionRequest,
    createTransactionDialogTransactionResult,
    transactions,
    openCreateTransactionDialog,
    closeCreateTransactionDialog,
    newMintTransactionRequest,
    newConsumeTransactionRequest,
    newSendTransactionRequest,
    newSwapOrderTransactionRequest,
    newFillOrderTransactionRequest,
    newCancelOrderTransactionRequest,
    newMatchOrdersTransactionRequest,
    newCustomTransactionRequest,
    readWord,
    submitNewTransaction,
    submitParaTransaction,
  };
};

export default useTransactions;
