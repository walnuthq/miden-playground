import type {
  ConsumableNoteRecord as WasmConsumableNoteRecordType,
  TransactionRequest as WasmTransactionRequestType,
  TransactionResult as WasmTransactionResultType,
} from "@miden-sdk/miden-sdk";
import {
  type MidenWalletAdapter,
  SendTransaction,
  useWallet,
} from "@miden-sdk/miden-wallet-adapter";
import { normalizeAccountId, useMiden } from "@miden-sdk/react";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { Switch } from "@workspace/ui/components/switch";
import type { Dispatch, SetStateAction } from "react";
import { toast } from "sonner";
import SelectAccountCombobox from "@/components/transactions/select-account-combobox";
import SelectAccountDropdownMenu from "@/components/transactions/select-account-dropdown-menu";
import SelectAssetDropdownMenu from "@/components/transactions/select-asset-dropdown-menu";
import SelectConsumableNotesCombobox from "@/components/transactions/select-consumable-notes-combobox";
import useAccounts from "@/hooks/use-accounts";
import useFaucetTokens from "@/hooks/use-faucet-tokens";
import useMultisig from "@/hooks/use-multisig";
import useNetwork from "@/hooks/use-network";
import useParaTransaction from "@/hooks/use-para-transaction";
import useScripts from "@/hooks/use-scripts";
import useTransactions from "@/hooks/use-transactions";
import useTutorials from "@/hooks/use-tutorials";
import { midenFaucetAccountId } from "@/lib/constants";
import { defaultScriptIds } from "@/lib/types/default-scripts";
import type {
  CreateTransactionDialogStep,
  TransactionType,
} from "@/lib/types/transaction";
import { formatAmount, parseAmount } from "@/lib/utils/asset";
import { toSafeNumber } from "@/lib/utils/safe-amount";
import {
  accountAddress,
  clientCreateTransactionFromScript,
} from "@/lib/web-client";

const CreateTransactionConfigureForm = ({
  transactionType,
  targetAccountId,
  setTargetAccountId,
  isPublic,
  setIsPublic,
  noteIds,
  setNoteIds,
  consumableNotes,
  scriptId,
  setScriptId,
  executingAccountId,
  faucetAccountId,
  setFaucetAccountId,
  setTransactionRequest,
  setTransactionResult,
  setLoading,
  setStep,
}: {
  transactionType: TransactionType;
  targetAccountId: string;
  setTargetAccountId: Dispatch<SetStateAction<string>>;
  isPublic: boolean;
  setIsPublic: Dispatch<SetStateAction<boolean>>;
  noteIds: string[];
  setNoteIds: Dispatch<SetStateAction<string[]>>;
  consumableNotes: WasmConsumableNoteRecordType[];
  scriptId: string;
  setScriptId: Dispatch<SetStateAction<string>>;
  executingAccountId: string;
  faucetAccountId: string;
  setFaucetAccountId: Dispatch<SetStateAction<string>>;
  setTransactionRequest: Dispatch<
    SetStateAction<WasmTransactionRequestType | null>
  >;
  setTransactionResult: Dispatch<
    SetStateAction<WasmTransactionResultType | null>
  >;
  setLoading: Dispatch<SetStateAction<boolean>>;
  setStep: Dispatch<SetStateAction<CreateTransactionDialogStep>>;
}) => {
  const { client } = useMiden();
  const { wallet } = useWallet();
  const { networkId } = useNetwork();
  const { accounts, isConnectedWallet, isParaWallet } = useAccounts();
  const { consumeWithPara, sendWithPara } = useParaTransaction();
  const { scripts } = useScripts();
  const {
    newMintTransactionRequest,
    newConsumeTransactionRequest,
    newSendTransactionRequest,
    newCustomTransactionRequest,
    closeCreateTransactionDialog,
  } = useTransactions();
  const { loadMultisig, createP2idProposal } = useMultisig();
  const { isTutorial } = useTutorials();
  const executingAccount = accounts.find(({ id }) => id === executingAccountId);
  const targetAccount = accounts.find(({ id }) => id === targetAccountId);
  // The faucet of the asset to send: one the app holds, or only known by the
  // id an account's vault carries, its token then read from the node.
  const faucetToken = useFaucetTokens(faucetAccountId ? [faucetAccountId] : [])[
    faucetAccountId
  ];
  // A faucet the app doesn't hold has no stored address: from its id.
  const faucetAddress = faucetAccountId
    ? (accounts.find(({ id }) => id === faucetAccountId)?.address ??
      accountAddress(faucetAccountId))
    : "";
  const decimals =
    transactionType === "mint"
      ? executingAccount?.decimals
      : faucetToken?.status === "ready"
        ? faucetToken.decimals
        : undefined;
  const balance =
    executingAccount?.fungibleAssets.find(
      ({ faucetId }) => faucetId === faucetAccountId,
    )?.amount ?? "0";
  const shownScripts = scripts.filter(
    ({ type, status }) =>
      type === "transaction-script" && status === "compiled",
  );
  const script = scripts.find(({ id }) => id === scriptId);
  return (
    <form
      id="create-transaction-configure-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!client) {
          throw new Error("MidenClient not ready");
        }
        const formData = new FormData(event.currentTarget);
        setLoading(true);
        try {
          if (transactionType === "mint" && executingAccount && targetAccount) {
            if (isTutorial || networkId === "mmck") {
              const { transactionRequest, transactionResult } =
                await newMintTransactionRequest({
                  targetAccountId: targetAccount.id,
                  faucetId: executingAccount.id,
                  noteType: formData.getAll("is-public").includes("on")
                    ? "public"
                    : "private",
                  amount: parseAmount(
                    formData.get("amount")?.toString() ?? "0",
                    decimals,
                  ),
                });
              setTransactionRequest(transactionRequest);
              setTransactionResult(transactionResult);
              setStep("preview");
            }
          }
          if (transactionType === "consume" && executingAccount) {
            // Accounts the Playground holds itself (e.g. No Auth contracts)
            // consume notes locally, connected wallets sign the transaction.
            if (
              isTutorial ||
              networkId === "mmck" ||
              (!isConnectedWallet(executingAccount) &&
                !executingAccount.multisig)
            ) {
              const { transactionRequest, transactionResult } =
                await newConsumeTransactionRequest({
                  accountId: executingAccount.id,
                  noteIds,
                });
              setTransactionRequest(transactionRequest);
              setTransactionResult(transactionResult);
              setStep("preview");
            } else if (isParaWallet(executingAccount)) {
              // Para's signing modal is the confirmation step.
              const transactionRecord = await consumeWithPara({ noteIds });
              if (transactionRecord) {
                closeCreateTransactionDialog();
              }
            } else {
              throw new Error(
                "Consume this note from the account's notes table: this dialog can't ask this account's signer.",
              );
            }
          }
          if (
            transactionType === "send" &&
            executingAccount &&
            targetAccountId &&
            faucetAccountId &&
            decimals !== undefined
          ) {
            // Accounts the Playground holds itself (e.g. No Auth contracts) send
            // locally, like they consume; connected wallets and multisigs sign.
            if (
              isTutorial ||
              networkId === "mmck" ||
              (!isConnectedWallet(executingAccount) &&
                !executingAccount.multisig)
            ) {
              const { transactionRequest, transactionResult } =
                await newSendTransactionRequest({
                  senderAccountId: executingAccount.id,
                  targetAccountId,
                  faucetId: faucetAccountId,
                  noteType: formData.getAll("is-public").includes("on")
                    ? "public"
                    : "private",
                  amount: parseAmount(
                    formData.get("amount")?.toString() ?? "0",
                    decimals,
                  ),
                });
              setTransactionRequest(transactionRequest);
              setTransactionResult(transactionResult);
              setStep("preview");
            } else if (isParaWallet(executingAccount)) {
              // Para's signing modal is the confirmation step.
              const transactionRecord = await sendWithPara({
                targetAccountId,
                faucetId: faucetAccountId,
                noteType: formData.getAll("is-public").includes("on")
                  ? "public"
                  : "private",
                amount: parseAmount(
                  formData.get("amount")?.toString() ?? "0",
                  decimals,
                ),
              });
              if (transactionRecord) {
                closeCreateTransactionDialog();
              }
            } else {
              if (executingAccount.multisig) {
                const multisig = await loadMultisig(executingAccount.id);
                await createP2idProposal({
                  multisig,
                  recipientId: targetAccountId,
                  faucetId: faucetAccountId,
                  amount: parseAmount(
                    formData.get("amount")?.toString() ?? "0",
                    decimals,
                  ).toString(),
                });
                closeCreateTransactionDialog();
              } else {
                if (!wallet) {
                  throw new Error("Bread Wallet isn't connected.");
                }
                const transaction = new SendTransaction(
                  executingAccount.address,
                  normalizeAccountId(targetAccountId),
                  faucetAddress,
                  formData.getAll("is-public").includes("on")
                    ? "public"
                    : "private",
                  toSafeNumber(
                    parseAmount(
                      formData.get("amount")?.toString() ?? "0",
                      decimals,
                    ),
                  ),
                );
                const adapter = wallet.adapter as MidenWalletAdapter;
                const txId = await adapter.requestSend(transaction);
                console.info({ txId });
                closeCreateTransactionDialog();
              }
            }
          }
          if (transactionType === "custom" && executingAccount && script) {
            // The account's first component that isn't a built-in.
            const accountScriptId = executingAccount.components.find(
              (scriptId) => !defaultScriptIds.includes(scriptId),
            );
            const accountScript = scripts.find(
              ({ id }) => id === accountScriptId,
            );
            const customTransactionRequest =
              await clientCreateTransactionFromScript({
                client,
                accountScript,
                txScript: script,
              });
            const { transactionRequest, transactionResult } =
              await newCustomTransactionRequest({
                senderAccountId: executingAccount.id,
                transactionRequest: customTransactionRequest,
              });
            setTransactionRequest(transactionRequest);
            setTransactionResult(transactionResult);
            setStep("preview");
          }
        } catch (error) {
          console.error(error);
          toast.error("Transaction failed.", {
            description: error instanceof Error ? error.message : String(error),
          });
        } finally {
          setLoading(false);
        }
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        {transactionType === "mint" && (
          <>
            <div className="grid gap-3 col-span-2">
              <Label>Target account</Label>
              <SelectAccountDropdownMenu
                value={targetAccountId}
                onValueChange={setTargetAccountId}
                selectWallets
              />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="amount">Amount</Label>
              <Input
                id="amount"
                name="amount"
                type="number"
                step={formatAmount({ amount: "1", decimals }).replaceAll(
                  ",",
                  "",
                )}
                min={formatAmount({ amount: "1", decimals }).replaceAll(
                  ",",
                  "",
                )}
                max={
                  isTutorial
                    ? formatAmount({
                        amount: "100000000",
                        decimals,
                      }).replaceAll(",", "")
                    : undefined
                }
                required
              />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="is-public">Note type</Label>
              <div className="flex items-center gap-2">
                <Switch
                  id="is-public"
                  name="is-public"
                  defaultChecked={isPublic}
                  onCheckedChange={(checked) => setIsPublic(checked)}
                />
                <Label>{isPublic ? "Public" : "Private"}</Label>
              </div>
            </div>
          </>
        )}
        {transactionType === "consume" && (
          <div className="grid gap-3 col-span-2">
            <Label>Notes to consume</Label>
            <SelectConsumableNotesCombobox
              value={noteIds}
              onValueChange={setNoteIds}
              consumableNotes={consumableNotes}
            />
          </div>
        )}
        {transactionType === "send" && (
          <>
            <div className="grid gap-3 col-span-2">
              <Label>Target account</Label>
              <SelectAccountCombobox onValueChange={setTargetAccountId} />
            </div>
            <div className="grid gap-3 col-span-2">
              <Label>Asset</Label>
              <SelectAssetDropdownMenu
                value={faucetAccountId}
                onValueChange={setFaucetAccountId}
                assets={executingAccount?.fungibleAssets ?? []}
                without={
                  isTutorial ? midenFaucetAccountId(networkId) : undefined
                }
              />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="amount">Amount</Label>
              <Input
                id="amount"
                name="amount"
                type="number"
                step={formatAmount({ amount: "1", decimals }).replaceAll(
                  ",",
                  "",
                )}
                min={formatAmount({ amount: "1", decimals }).replaceAll(
                  ",",
                  "",
                )}
                max={
                  isTutorial
                    ? formatAmount({
                        amount: "100000000",
                        decimals,
                      }).replaceAll(",", "")
                    : formatAmount({ amount: balance, decimals }).replaceAll(
                        ",",
                        "",
                      )
                }
                required
              />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="is-public">Note type</Label>
              <div className="flex items-center gap-2">
                <Switch
                  id="is-public"
                  name="is-public"
                  defaultChecked={isPublic}
                  onCheckedChange={(checked) => setIsPublic(checked)}
                />
                <Label>{isPublic ? "Public" : "Private"}</Label>
              </div>
            </div>
          </>
        )}
        {transactionType === "custom" && (
          <div className="grid gap-3 col-span-2">
            <Label>Transaction script</Label>
            <Select
              items={shownScripts.map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
              onValueChange={(value) => setScriptId(value ?? "")}
              value={scriptId || null}
            >
              <SelectTrigger
                className="w-45"
                disabled={shownScripts.length === 0}
              >
                <SelectValue placeholder="Select script…" />
              </SelectTrigger>
              <SelectContent>
                {shownScripts.map((script) => (
                  <SelectItem key={script.id} value={script.id}>
                    {script.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
    </form>
  );
};

export default CreateTransactionConfigureForm;
