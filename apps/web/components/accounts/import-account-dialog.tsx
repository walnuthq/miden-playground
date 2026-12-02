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
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { Spinner } from "@workspace/ui/components/spinner";
import { useState } from "react";
import { toast } from "sonner";
import AccountAddress from "@/components/lib/account-address";
import useAccounts from "@/hooks/use-accounts";
import useMultisig from "@/hooks/use-multisig";
import type { Account } from "@/lib/types/account";

const ImportAccountDialog = () => {
  const {
    importAccountDialogOpen,
    importAccountDialogMultisig,
    importAccountByAddress,
    closeImportAccountDialog,
  } = useAccounts();
  const { importMultisig } = useMultisig();
  const [loading, setLoading] = useState(false);
  return (
    <Dialog
      open={importAccountDialogOpen}
      modal={false}
      disablePointerDismissal
      onOpenChange={(open) => !open && closeImportAccountDialog()}
    >
      <DialogContent data-modal="false" className="sm:max-w-160">
        <DialogHeader>
          <DialogTitle>
            {importAccountDialogMultisig
              ? "Restore Guardian Wallet"
              : "Import Account"}
          </DialogTitle>
          <DialogDescription>
            {importAccountDialogMultisig
              ? "Restore a guardian wallet from Miden Guardian with its signer key."
              : "Import account by address."}
          </DialogDescription>
        </DialogHeader>
        <form
          id="import-account-form"
          onSubmit={async (event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            setLoading(true);
            try {
              const name = formData.get("name")?.toString() ?? "";
              const restored: Account[] = importAccountDialogMultisig
                ? await importMultisig({
                    name,
                    signerKey: formData.get("signer-key")?.toString() ?? "",
                  })
                : [
                    await importAccountByAddress({
                      name,
                      address: formData.get("address")?.toString() ?? "",
                    }),
                  ];
              for (const account of restored) {
                toast(
                  `${account.name} has been ${importAccountDialogMultisig ? "restored" : "imported"}.`,
                  {
                    description: (
                      <AccountAddress account={account} withTooltip={false} />
                    ),
                  },
                );
              }
              closeImportAccountDialog();
            } catch (error) {
              const { message } = error as { message: string };
              toast.error(
                importAccountDialogMultisig
                  ? "Guardian wallet couldn't be restored."
                  : "Account couldn't be imported.",
                {
                  description: message,
                },
              );
            }
            setLoading(false);
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-3 col-span-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" name="name" required />
            </div>
            {importAccountDialogMultisig ? (
              <div className="grid gap-3 col-span-2">
                <Label htmlFor="signer-key">Signer key</Label>
                <Input
                  id="signer-key"
                  name="signer-key"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono"
                />
              </div>
            ) : (
              <div className="grid gap-3 col-span-2">
                <Label htmlFor="address">Address</Label>
                <Input id="address" name="address" required />
              </div>
            )}
          </div>
        </form>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Cancel
          </DialogClose>
          <Button form="import-account-form" type="submit" disabled={loading}>
            {loading && <Spinner />}
            {importAccountDialogMultisig
              ? loading
                ? "Restoring…"
                : "Restore"
              : loading
                ? "Importing…"
                : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ImportAccountDialog;
