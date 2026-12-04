import type {
  ConsumableNoteRecord as WasmConsumableNoteRecordType,
  TransactionRequest as WasmTransactionRequestType,
  TransactionResult as WasmTransactionResultType,
} from "@miden-sdk/miden-sdk";
import { Button } from "@workspace/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Spinner } from "@workspace/ui/components/spinner";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import CreateTransactionConfigureForm from "@/components/transactions/create-transaction-dialog/create-transaction-configure-form";
import CreateTransactionSelectForm from "@/components/transactions/create-transaction-dialog/create-transaction-select-form";
import TransactionPreviewForm, {
  SubmitTransactionToastDescription,
} from "@/components/transactions/transaction-preview-form";
import useAccounts from "@/hooks/use-accounts";
import useFaucetTokens from "@/hooks/use-faucet-tokens";
import useTransactions from "@/hooks/use-transactions";

const CreateTransactionDialog = () => {
  const { accounts } = useAccounts();
  const {
    createTransactionDialogOpen,
    createTransactionDialogAccountId,
    createTransactionDialogTransactionType,
    createTransactionDialogStep,
    createTransactionDialogConsumableNotes,
    createTransactionDialogNoteIds,
    createTransactionDialogTransactionRequest,
    createTransactionDialogTransactionResult,
    closeCreateTransactionDialog,
  } = useTransactions();
  const [executingAccountId, setExecutingAccountId] = useState(
    createTransactionDialogAccountId,
  );
  const executingAccount = accounts.find(({ id }) => id === executingAccountId);
  const [transactionType, setTransactionType] = useState(
    createTransactionDialogTransactionType,
  );
  const [step, setStep] = useState(createTransactionDialogStep);
  const [targetAccountId, setTargetAccountId] = useState("");
  const targetAccount = accounts.find(({ id }) => id === targetAccountId);
  const [isPublic, setIsPublic] = useState(
    executingAccount ? executingAccount.isPublic : false,
  );
  const [consumableNotes, setConsumableNotes] = useState<
    WasmConsumableNoteRecordType[]
  >(createTransactionDialogConsumableNotes);
  const [noteIds, setNoteIds] = useState<string[]>(
    createTransactionDialogNoteIds,
  );
  const [scriptId, setScriptId] = useState("");
  const [faucetAccountId, setFaucetAccountId] = useState("");
  // Sendable once its token's decimals are known.
  const faucetToken = useFaucetTokens(faucetAccountId ? [faucetAccountId] : [])[
    faucetAccountId
  ];
  const [loading, setLoading] = useState(false);
  const [transactionRequest, setTransactionRequest] =
    useState<WasmTransactionRequestType | null>(
      createTransactionDialogTransactionRequest,
    );
  const [transactionResult, setTransactionResult] =
    useState<WasmTransactionResultType | null>(
      createTransactionDialogTransactionResult,
    );
  const onClose = () => {
    setExecutingAccountId("");
    setTransactionType("consume");
    setStep("select");
    setTargetAccountId("");
    setIsPublic(true);
    setConsumableNotes([]);
    setNoteIds([]);
    setTransactionRequest(null);
    setTransactionResult(null);
    setFaucetAccountId("");
    closeCreateTransactionDialog();
  };
  useEffect(() => {
    setExecutingAccountId(createTransactionDialogAccountId);
    setTransactionType(createTransactionDialogTransactionType);
    setStep(createTransactionDialogStep);
    setTransactionRequest(createTransactionDialogTransactionRequest);
    setTransactionResult(createTransactionDialogTransactionResult);
    setConsumableNotes(createTransactionDialogConsumableNotes);
  }, [
    createTransactionDialogAccountId,
    createTransactionDialogTransactionType,
    createTransactionDialogStep,
    createTransactionDialogTransactionRequest,
    createTransactionDialogTransactionResult,
    createTransactionDialogConsumableNotes,
  ]);
  useEffect(() => {
    setIsPublic(executingAccount ? executingAccount.isPublic : false);
  }, [executingAccount]);
  return (
    <Dialog
      open={createTransactionDialogOpen}
      modal={false}
      disablePointerDismissal
      onOpenChange={(open) => !open && onClose()}
    >
      {/* A column that can shrink to the dialog's width (a grid's can't, by
          default): the preview's wide tables scroll inside it instead of
          pushing the footer's Submit off a phone's screen. Taller than the
          screen, the dialog scrolls. */}
      <DialogContent
        data-modal="false"
        className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-160"
      >
        <DialogHeader>
          <DialogTitle>
            {step === "select" && "Create new transaction"}
            {step === "configure" && `Configure ${transactionType} transaction`}
            {step === "preview" && `Preview ${transactionType} transaction`}
          </DialogTitle>
          <DialogDescription>
            {step === "select" && "Create a new transaction."}
            {step === "configure" &&
              `Configure ${transactionType} transaction parameters.`}
            {step === "preview" &&
              `Preview the outcome of this ${transactionType} transaction.`}
          </DialogDescription>
        </DialogHeader>
        {step === "select" && (
          <CreateTransactionSelectForm
            executingAccountId={executingAccountId}
            setExecutingAccountId={setExecutingAccountId}
            transactionType={transactionType}
            setTransactionType={setTransactionType}
            setLoading={setLoading}
            setConsumableNotes={setConsumableNotes}
            setStep={setStep}
          />
        )}
        {step === "configure" && (
          <CreateTransactionConfigureForm
            transactionType={transactionType}
            targetAccountId={targetAccountId}
            setTargetAccountId={setTargetAccountId}
            isPublic={isPublic}
            setIsPublic={setIsPublic}
            noteIds={noteIds}
            setNoteIds={setNoteIds}
            scriptId={scriptId}
            setScriptId={setScriptId}
            consumableNotes={consumableNotes}
            executingAccountId={executingAccountId}
            faucetAccountId={faucetAccountId}
            setFaucetAccountId={setFaucetAccountId}
            setTransactionRequest={setTransactionRequest}
            setTransactionResult={setTransactionResult}
            setLoading={setLoading}
            setStep={setStep}
          />
        )}
        {step === "preview" && transactionRequest && transactionResult && (
          <TransactionPreviewForm
            formId="create-transaction-preview-form"
            executingAccountId={executingAccountId}
            transactionRequest={transactionRequest}
            transactionResult={transactionResult}
            setLoading={setLoading}
            onSubmitted={(transactionRecord) => {
              toast("Successfully created transaction.", {
                description: (
                  <SubmitTransactionToastDescription
                    transactionRecord={transactionRecord}
                  />
                ),
              });
              onClose();
            }}
          />
        )}
        <DialogFooter>
          <div className="flex w-full justify-between">
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            {step === "select" && (
              <Button
                form="create-transaction-select-form"
                type="submit"
                disabled={!executingAccount}
              >
                Next
              </Button>
            )}
            {step === "configure" && (
              <div className="flex gap-2">
                {createTransactionDialogAccountId === "" && (
                  <Button variant="outline" onClick={() => setStep("select")}>
                    Back
                  </Button>
                )}
                <Button
                  form="create-transaction-configure-form"
                  type="submit"
                  disabled={
                    (transactionType === "mint" && !targetAccount) ||
                    (transactionType === "consume" && noteIds.length === 0) ||
                    (transactionType === "send" &&
                      (!targetAccountId || faucetToken?.status !== "ready")) ||
                    (transactionType === "custom" && !scriptId) ||
                    loading
                  }
                >
                  {loading && <Spinner />}
                  {loading ? "Previewing…" : "Preview"}
                </Button>
              </div>
            )}
            {step === "preview" && (
              <div className="flex gap-2">
                {createTransactionDialogTransactionResult === null && (
                  <Button
                    variant="outline"
                    onClick={() => setStep("configure")}
                  >
                    Back
                  </Button>
                )}
                <Button
                  form="create-transaction-preview-form"
                  type="submit"
                  disabled={loading}
                >
                  {loading && <Spinner />}
                  {loading ? "Submitting…" : "Submit"}
                </Button>
              </div>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CreateTransactionDialog;
