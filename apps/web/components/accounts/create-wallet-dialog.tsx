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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { Spinner } from "@workspace/ui/components/spinner";
import { Switch } from "@workspace/ui/components/switch";
import { useState } from "react";
import { toast } from "sonner";
import {
  accountDialogContentClassName,
  UpgradableCheckbox,
} from "@/components/accounts/account-dialog-parts";
import MainnetAllowlistAlert from "@/components/accounts/mainnet-allowlist-alert";
import AccountAddress from "@/components/lib/account-address";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import { supportsAccountUpgrades } from "@/lib/utils/account-upgrades";
import {
  DEFAULT_SIGNATURE_SCHEME,
  type SignatureScheme,
  signatureSchemes,
} from "@/lib/utils/single-sig";

// import useTutorials from "@/hooks/use-tutorials";

const CreateWalletDialog = () => {
  const {
    createWalletDialogOpen,
    newWallet,
    closeCreateWalletDialog,
    wallets,
  } = useAccounts();
  // const { tutorialId } = useTutorials();
  const [isPublic, setIsPublic] = useState(true);
  const [scheme, setScheme] = useState<SignatureScheme>(
    DEFAULT_SIGNATURE_SCHEME,
  );
  const [upgradable, setUpgradable] = useState(false);
  const { networkId } = useNetwork();
  const [loading, setLoading] = useState(false);
  const onClose = () => {
    setIsPublic(true);
    setScheme(DEFAULT_SIGNATURE_SCHEME);
    setUpgradable(false);
    closeCreateWalletDialog();
  };
  const canBeUpgradable = supportsAccountUpgrades(networkId);
  const walletDefaultName = `Wallet ${String.fromCharCode(65 + wallets.length)}`;
  return (
    <Dialog
      open={createWalletDialogOpen}
      modal={false}
      disablePointerDismissal
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent
        data-modal="false"
        className={accountDialogContentClassName}
      >
        <DialogHeader>
          <DialogTitle>Create Wallet</DialogTitle>
          <DialogDescription>Create a new wallet.</DialogDescription>
        </DialogHeader>
        {networkId === "mm" && <MainnetAllowlistAlert />}
        <form
          id="create-wallet-form"
          onSubmit={async (event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            setLoading(true);
            try {
              const wallet = await newWallet({
                name: formData.get("name")?.toString() ?? walletDefaultName,
                storageMode: formData.getAll("is-public").includes("on")
                  ? "public"
                  : "private",
                scheme,
                upgradable: upgradable && canBeUpgradable,
              });
              toast(`${wallet.name} has been created.`, {
                description: (
                  <AccountAddress account={wallet} withTooltip={false} />
                ),
              });
              onClose();
            } catch (error) {
              console.error(error);
              toast.error("Failed to create wallet.", {
                description:
                  error instanceof Error ? error.message : String(error),
              });
            } finally {
              setLoading(false);
            }
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-3 sm:col-span-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                name="name"
                // disabled={tutorialId !== ""}
                defaultValue={walletDefaultName}
                required
              />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="is-public">Storage mode</Label>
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
            <div className="grid gap-3">
              <Label htmlFor="signature-scheme">Signature scheme</Label>
              <Select
                items={signatureSchemes}
                onValueChange={(value) =>
                  setScheme(value ?? DEFAULT_SIGNATURE_SCHEME)
                }
                value={scheme}
                disabled={loading}
              >
                <SelectTrigger id="signature-scheme" className="w-full sm:w-45">
                  <SelectValue placeholder="Select signature scheme…" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(signatureSchemes).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {canBeUpgradable && (
              <UpgradableCheckbox
                checked={upgradable}
                disabled={loading}
                onCheckedChange={setUpgradable}
              />
            )}
          </div>
        </form>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Cancel
          </DialogClose>
          <Button
            form="create-wallet-form"
            type="submit"
            disabled={loading || networkId === "mm"}
          >
            {loading && <Spinner />}
            {loading ? "Creating…" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CreateWalletDialog;
