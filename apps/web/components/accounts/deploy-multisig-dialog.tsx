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
import { formValue } from "@/lib/utils";

const DeployMultisigDialog = () => {
  const { createMultisig } = useMultisig();
  const { deployMultisigDialogOpen, closeDeployMultisigDialog } = useAccounts();
  const [loading, setLoading] = useState(false);
  const onClose = () => {
    closeDeployMultisigDialog();
  };
  return (
    <Dialog
      open={deployMultisigDialogOpen}
      modal={false}
      disablePointerDismissal
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent data-modal="false" className="sm:max-w-160">
        <DialogHeader>
          <DialogTitle>Deploy Guardian Wallet</DialogTitle>
          <DialogDescription>
            Deploy a new wallet backed up by Miden Guardian. The Playground
            generates its signer key and keeps it in this workspace.
          </DialogDescription>
        </DialogHeader>
        <form
          id="deploy-multisig-form"
          onSubmit={async (event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            setLoading(true);
            try {
              const account = await createMultisig({
                name: formValue(formData, "name"),
                threshold: 1,
              });
              toast(`${account?.name} has been deployed.`, {
                description: (
                  <AccountAddress account={account} withTooltip={false} />
                ),
              });
              onClose();
            } catch (error) {
              console.error(error);
              toast.error("Guardian wallet couldn't be deployed.", {
                description:
                  error instanceof Error ? error.message : String(error),
              });
            } finally {
              setLoading(false);
            }
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-3 col-span-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" name="name" required />
            </div>
          </div>
        </form>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Cancel
          </DialogClose>
          <Button form="deploy-multisig-form" type="submit" disabled={loading}>
            {loading && <Spinner />}
            {loading ? "Deploying…" : "Deploy"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DeployMultisigDialog;
