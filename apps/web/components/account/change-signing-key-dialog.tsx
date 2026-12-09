import type {
  AuthSecretKey as WasmAuthSecretKeyType,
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
import { Label } from "@workspace/ui/components/label";
import { Spinner } from "@workspace/ui/components/spinner";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  accountDialogContentClassName,
  SignatureSchemeSelect,
} from "@/components/accounts/account-dialog-parts";
import TransactionPreviewForm from "@/components/transactions/transaction-preview-form";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import { trackEvent } from "@/lib/analytics";
import type { AnalyticsOutcome } from "@/lib/analytics-events";
import type { Account } from "@/lib/types/account";
import { executionError } from "@/lib/utils/execution-error";
import { signingKeyScheme } from "@/lib/utils/signing-key";
import {
  DEFAULT_SIGNATURE_SCHEME,
  type SignatureScheme,
  signatureSchemes,
} from "@/lib/utils/single-sig";

type Preview = {
  secretKey: WasmAuthSecretKeyType;
  publicKey: string;
  transactionRequest: WasmTransactionRequestType;
  transactionResult: WasmTransactionResultType;
};

// The scheme the dialog offers first: the one the account doesn't use.
const otherScheme = (scheme: SignatureScheme | undefined) =>
  scheme === "falcon" ? "ecdsa" : DEFAULT_SIGNATURE_SCHEME;

// Generates a key and makes it the one that signs for the account, through
// `set_public_key` (spec/post-quantum-wallet-tutorial.md, PR C). The current
// key signs the change. The new key goes in the keystore just before the
// submit, next to the current one, which stays: a preview that fails or is
// left, and a submit that fails, leave an account its current key signs for.
// The submit only happens once the keystore has given the new key back.
// Each opening is a fresh instance, so a key never carries over.
const ChangeSigningKeyDialog = ({
  account,
  open,
  onClose,
}: {
  account: Account;
  open: boolean;
  onClose: () => void;
}) => (
  <Dialog
    open={open}
    modal={false}
    disablePointerDismissal
    onOpenChange={(open) => !open && onClose()}
  >
    {open && (
      <ChangeSigningKeyDialogContent account={account} onClose={onClose} />
    )}
  </Dialog>
);

const ChangeSigningKeyDialogContent = ({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
}) => {
  const { previewSigningKeyChange, addAccountKey } = useAccounts();
  const { networkId } = useNetwork();
  const currentScheme = signingKeyScheme(account.storage);
  const [scheme, setScheme] = useState<SignatureScheme>(() =>
    otherScheme(currentScheme),
  );
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const track = (outcome: AnalyticsOutcome) =>
    trackEvent("change_signing_key", { network_id: networkId, outcome });
  const runPreview = async () => {
    setLoading(true);
    try {
      const preview = await previewSigningKeyChange({
        accountId: account.id,
        scheme,
      });
      if (mounted.current) {
        setPreview(preview);
      }
    } catch (error) {
      console.error(error);
      track("error");
      if (mounted.current) {
        toast.error("The key change failed.", {
          description: executionError(error).message,
        });
      }
    } finally {
      if (mounted.current) {
        setLoading(false);
      }
    }
  };
  return (
    <DialogContent data-modal="false" className={accountDialogContentClassName}>
      <DialogHeader>
        <DialogTitle>Change Signing Key</DialogTitle>
        <DialogDescription>
          Generate a new key for {account.name} and make it the one that signs.
          The current key signs this change, the new key every transaction after
          it. The address, code and assets are kept.
        </DialogDescription>
      </DialogHeader>
      {preview ? (
        // A column that shrinks to the dialog: the effects' tables are wider
        // than a phone (phone-layout.md).
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <div className="grid gap-1 text-sm">
            <p className="font-medium">New key</p>
            <p>{signatureSchemes[scheme]}</p>
            <p className="break-all">
              <span className="text-muted-foreground">Commitment: </span>
              {preview.publicKey}
            </p>
          </div>
          <TransactionPreviewForm
            formId="change-signing-key-preview-form"
            executingAccountId={account.id}
            transactionRequest={preview.transactionRequest}
            transactionResult={preview.transactionResult}
            setLoading={setLoading}
            beforeSubmit={() =>
              addAccountKey({
                accountId: account.id,
                secretKey: preview.secretKey,
              })
            }
            onFailed={() => track("failed")}
            onSubmitted={() => {
              track("ok");
              toast.success(
                `${account.name} now signs with its new ${signatureSchemes[scheme]} key.`,
              );
              if (mounted.current) {
                onClose();
              }
            }}
          />
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-3">
            <Label htmlFor="new-signature-scheme">Signature scheme</Label>
            <SignatureSchemeSelect
              id="new-signature-scheme"
              value={scheme}
              onValueChange={setScheme}
              disabled={loading}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            {currentScheme
              ? `Today it signs with ${signatureSchemes[currentScheme]}. `
              : ""}
            The Playground generates the new key and keeps it in this browser,
            with the current one.
          </p>
        </div>
      )}
      <DialogFooter>
        <div className="flex w-full justify-between">
          <DialogClose render={<Button variant="outline" />}>
            Cancel
          </DialogClose>
          <div className="flex gap-2">
            {preview && (
              <Button
                variant="outline"
                disabled={loading}
                onClick={() => setPreview(null)}
              >
                Back
              </Button>
            )}
            {preview ? (
              <Button
                form="change-signing-key-preview-form"
                type="submit"
                disabled={loading}
              >
                {loading && <Spinner />}
                {loading ? "Changing…" : "Change key"}
              </Button>
            ) : (
              <Button disabled={loading} onClick={runPreview}>
                {loading && <Spinner />}
                {loading ? "Previewing…" : "Preview"}
              </Button>
            )}
          </div>
        </div>
      </DialogFooter>
    </DialogContent>
  );
};

export default ChangeSigningKeyDialog;
