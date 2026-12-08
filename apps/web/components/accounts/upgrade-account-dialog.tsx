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
import {
  type LayoutMismatch,
  upgradeTargets,
} from "@/lib/utils/account-code-status";
import { componentTitle } from "@/lib/utils/account-components";
import { executionError } from "@/lib/utils/execution-error";

const mismatchText: Record<LayoutMismatch["reason"], string> = {
  added: "declared by the new code, not in the account's storage",
  removed: "in the account's storage, not declared by the new code",
  kind: "a value in one, a map in the other",
};

// Replaces an account's code with other builds of its components: its own
// account component, its authentication component, or both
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
  // What the upgrade can replace: the account's authentication component
  // (when it checks a signature) and its own account component.
  const { auth, component } = upgradeTargets({
    componentIds: account.components,
    scripts,
  });
  const authScript = scripts.find(({ id }) => id === auth.replacedId);
  const authSwappable = auth.choices.length > 0;
  const [authId, setAuthId] = useState(auth.replacedId);
  const [componentId, setComponentId] = useState(component.replacedId);
  // The swaps the choices make: none for a component left as it is.
  const replacements = {
    ...(authSwappable && authId && { [auth.replacedId]: authId }),
    ...(component.replacedId &&
      componentId && { [component.replacedId]: componentId }),
  };
  const replacementsKey = Object.entries(replacements).flat().join();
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
  // The new code for the chosen scripts, built again on every choice. A
  // script's latest build is what the workspace holds.
  useEffect(() => {
    if (!replacementsKey) {
      return;
    }
    let cancelled = false;
    setPlan(null);
    setPlanning(true);
    prepareAccountUpgrade({ account, replacements })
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
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- built again when a choice, a script's build or the account's code changes: `replacementsKey` stands for `replacements`
  }, [replacementsKey, account.code, scripts]);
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
          Replace {account.name}&apos;s code with other builds of its
          components. Its address and storage are kept.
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
              {authSwappable ? (
                <AccountComponentSelect
                  id="upgrade-auth-component"
                  scripts={auth.choices}
                  value={authId}
                  onValueChange={setAuthId}
                  placeholder="Select component…"
                  disabled={loading}
                />
              ) : (
                <p id="upgrade-auth-component" className="text-sm">
                  {authScript ? componentTitle(authScript) : "Unknown"}
                </p>
              )}
            </div>
            <div className="grid gap-3">
              <Label htmlFor="upgrade-component">Account Component</Label>
              {component.replacedId ? (
                <AccountComponentSelect
                  id="upgrade-component"
                  scripts={component.choices}
                  value={componentId}
                  onValueChange={setComponentId}
                  placeholder="Select component…"
                  disabled={loading}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  The account has no account component of yours to upgrade.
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
