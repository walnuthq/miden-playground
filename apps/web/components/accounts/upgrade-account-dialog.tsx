import type {
  AccountCode as WasmAccountCodeType,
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
  AccountComponentSelect,
  accountDialogContentClassName,
} from "@/components/accounts/account-dialog-parts";
import TransactionPreviewForm from "@/components/transactions/transaction-preview-form";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import useScripts from "@/hooks/use-scripts";
import { trackEvent } from "@/lib/analytics";
import type { AnalyticsOutcome } from "@/lib/analytics-events";
import type { Account } from "@/lib/types/account";
import type { LayoutMismatch } from "@/lib/utils/account-code-status";
import {
  componentTitle,
  deployableAccountComponents,
  isBuiltInScript,
} from "@/lib/utils/account-components";
import { executionError } from "@/lib/utils/execution-error";

const mismatchText: Record<LayoutMismatch["reason"], string> = {
  added: "declared by the new code, not in the account's storage",
  removed: "in the account's storage, not declared by the new code",
  kind: "a value in one, a map in the other",
};

// Replaces an account's code with another build of its component
// (spec/account-upgrades.md). Not the deploy dialog: no name, no storage
// mode, no storage editor, since the storage is kept as it is. Each opening
// is a fresh instance (keyed on the account), so nothing carries over.
const UpgradeAccountDialog = () => {
  const {
    accounts,
    upgradeAccountDialogOpen,
    upgradeAccountDialogAccountId,
    closeUpgradeAccountDialog,
  } = useAccounts();
  const account = accounts.find(
    ({ id }) => id === upgradeAccountDialogAccountId,
  );
  return (
    <Dialog
      open={upgradeAccountDialogOpen && !!account}
      modal={false}
      disablePointerDismissal
      onOpenChange={(open) => !open && closeUpgradeAccountDialog()}
    >
      {account && (
        <UpgradeAccountDialogContent
          key={account.id}
          account={account}
          onClose={closeUpgradeAccountDialog}
        />
      )}
    </Dialog>
  );
};

type Plan = {
  code: WasmAccountCodeType;
  commitment: string;
  mismatches: LayoutMismatch[];
  components: string[];
};

const UpgradeAccountDialogContent = ({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
}) => {
  const {
    prepareAccountUpgrade,
    previewAccountUpgrade,
    verifyUpgradedAccount,
  } = useAccounts();
  const { scripts } = useScripts();
  const { networkId } = useNetwork();
  const componentScripts = account.components.flatMap((id) =>
    scripts.filter((script) => script.id === id),
  );
  const authScript = componentScripts.find(
    ({ type }) => type === "authentication-component",
  );
  // The component the upgrade replaces: the account's own (non-built-in)
  // account component.
  const replacedId =
    componentScripts.find(
      (script) =>
        script.type === "account-component" && !isBuiltInScript(script),
    )?.id ?? "";
  const accountScripts = deployableAccountComponents(scripts);
  const [scriptId, setScriptId] = useState(replacedId);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planning, setPlanning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [transactionRequest, setTransactionRequest] =
    useState<WasmTransactionRequestType | null>(null);
  const [transactionResult, setTransactionResult] =
    useState<WasmTransactionResultType | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const track = (outcome: AnalyticsOutcome) =>
    trackEvent("upgrade_account", { network_id: networkId, outcome });
  // The new code for the chosen script, built again on every choice. The
  // script's latest build is what the workspace holds.
  useEffect(() => {
    if (!replacedId || !scriptId) {
      return;
    }
    let cancelled = false;
    setPlan(null);
    setPlanning(true);
    prepareAccountUpgrade({ account, replacedId, scriptId })
      .then((plan) => {
        if (!cancelled) {
          setPlan(plan);
        }
      })
      .catch((error: unknown) => {
        console.error(error);
        if (!cancelled) {
          toast.error("The new code couldn't be built.", {
            description: error instanceof Error ? error.message : String(error),
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPlanning(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- built again when the script, its build or the account's code changes
  }, [scriptId, replacedId, account.code, scripts]);
  const upToDate = plan?.commitment === account.code;
  const layoutMatches = plan?.mismatches.length === 0;
  const canPreview = !!plan && !upToDate && layoutMatches && !planning;
  const previewReady = transactionRequest && transactionResult && plan;
  const preview = async () => {
    if (!plan) {
      return;
    }
    setLoading(true);
    try {
      const { transactionRequest, transactionResult } =
        await previewAccountUpgrade({ accountId: account.id, code: plan.code });
      if (!mounted.current) {
        return;
      }
      setTransactionRequest(transactionRequest);
      setTransactionResult(transactionResult);
    } catch (error) {
      console.error(error);
      track("error");
      if (mounted.current) {
        toast.error("The upgrade failed.", {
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
        <DialogTitle>Upgrade Account</DialogTitle>
        <DialogDescription>
          Replace {account.name}&apos;s code with another build of its
          component. Its address and storage are kept.
        </DialogDescription>
      </DialogHeader>
      {previewReady ? (
        <TransactionPreviewForm
          formId="upgrade-account-preview-form"
          executingAccountId={account.id}
          transactionRequest={transactionRequest}
          transactionResult={transactionResult}
          setLoading={setLoading}
          components={plan.components}
          onFailed={() => track("failed")}
          onSubmitted={() => {
            track("ok");
            verifyUpgradedAccount({
              accountId: account.id,
              components: plan.components,
            });
            toast.success(`${account.name} has been upgraded.`);
            if (mounted.current) {
              onClose();
            }
          }}
        />
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-3">
              <Label htmlFor="upgrade-auth-component">Auth Component</Label>
              <p id="upgrade-auth-component" className="text-sm">
                {authScript ? componentTitle(authScript) : "Unknown"}
              </p>
            </div>
            <div className="grid gap-3">
              <Label htmlFor="upgrade-component">Account Component</Label>
              {replacedId ? (
                <AccountComponentSelect
                  id="upgrade-component"
                  scripts={accountScripts}
                  value={scriptId}
                  onValueChange={setScriptId}
                  placeholder="Select component…"
                  disabled={loading}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  The account has no component of yours to upgrade.
                </p>
              )}
            </div>
          </div>
          {planning && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner />
              Building the new code…
            </p>
          )}
          {plan && (
            <>
              <div className="grid gap-1 text-sm">
                <p className="font-medium">Storage layout</p>
                {layoutMatches ? (
                  <p>The new code declares the account&apos;s storage slots.</p>
                ) : (
                  <ul className="ml-6 list-disc text-destructive">
                    {plan.mismatches.map(({ name, reason }) => (
                      <li key={name} className="break-all">
                        <code>{name}</code>: {mismatchText[reason]}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">
                  The check compares slot names and kinds, not the types they
                  hold. Code that reads another layout leaves an unusable
                  account.
                </p>
              </div>
              <div className="grid gap-1 text-sm">
                <p className="font-medium">Code commitment</p>
                <p className="break-all">
                  <span className="text-muted-foreground">Current: </span>
                  {account.code}
                </p>
                <p className="break-all">
                  <span className="text-muted-foreground">New: </span>
                  {plan.commitment}
                </p>
                {upToDate && <p>Already up to date.</p>}
              </div>
            </>
          )}
          {account.components.includes("auth-no-auth") && (
            <p className="text-sm text-muted-foreground">
              This account has No Auth: anyone can submit this upgrade for it.
            </p>
          )}
        </div>
      )}
      <DialogFooter>
        <div className="flex w-full justify-between">
          <DialogClose render={<Button variant="outline" />}>
            Cancel
          </DialogClose>
          <div className="flex gap-2">
            {previewReady && (
              <Button
                variant="outline"
                disabled={loading}
                onClick={() => {
                  setTransactionRequest(null);
                  setTransactionResult(null);
                }}
              >
                Back
              </Button>
            )}
            {previewReady ? (
              <Button
                form="upgrade-account-preview-form"
                type="submit"
                disabled={loading}
              >
                {loading && <Spinner />}
                {loading ? "Upgrading…" : "Upgrade"}
              </Button>
            ) : (
              <Button disabled={loading || !canPreview} onClick={preview}>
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

export default UpgradeAccountDialog;
