import {
  AuthScheme,
  type AccountCode as WasmAccountCodeType,
  AccountId as WasmAccountId,
  Address as WasmAddress,
  type AuthSecretKey as WasmAuthSecretKeyType,
  TransactionRequestBuilder as WasmTransactionRequestBuilder,
} from "@miden-sdk/miden-sdk";
import { useWallet } from "@miden-sdk/miden-wallet-adapter";
import {
  useCreateFaucet,
  useCreateWallet,
  useImportAccount,
  useMiden,
  useSyncState,
} from "@miden-sdk/react";
import useGlobalContext from "@/components/global-context/hook";
import { useParaWallet } from "@/components/providers/para-wallet-context";
import useFundAccount from "@/hooks/use-fund-account";
import useNetwork from "@/hooks/use-network";
import useScripts from "@/hooks/use-scripts";
import { trackEvent } from "@/lib/analytics";
import type { AnalyticsOutcome } from "@/lib/analytics-events";
import { verifyAccountComponentsFromPackageIds } from "@/lib/api";
import type { Account, AccountStorageMode } from "@/lib/types/account";
import { defaultScriptIds } from "@/lib/types/default-scripts";
import {
  basicWalletAccount,
  getIdentifierPart,
  getRoutingParametersPart,
} from "@/lib/utils/account";
import {
  storageLayoutMismatches,
  upgradeComponents,
} from "@/lib/utils/account-code-status";
import { usesWalletFactory } from "@/lib/utils/new-wallet";
import {
  DEFAULT_SIGNATURE_SCHEME,
  type SignatureScheme,
} from "@/lib/utils/single-sig";
import {
  clientAccountUpgradeCode,
  clientAddAccountKey,
  clientCreateWallet,
  clientDeployAccount,
  clientNetworkNoteFee,
  clientPrepareSigningKeyChange,
  type DeployedComponent,
  storageMode,
  wasmAccountToAccount,
} from "@/lib/web-client";

const useAccounts = () => {
  const { address: midenWalletAddress, requestAssets } = useWallet();
  const paraWallet = useParaWallet();
  const { networkId } = useNetwork();
  const {
    createWalletDialogOpen,
    createFaucetDialogOpen,
    importAccountDialogOpen,
    importAccountDialogMultisig,
    deployAccountDialogOpen,
    verifyAccountComponentDialogOpen,
    verifyAccountComponentDialogAccountId,
    upgradeAccountDialogOpen,
    upgradeAccountDialogAccountId,
    deployMultisigDialogOpen,
    accounts,
    tutorialId,
    dispatch,
  } = useGlobalContext();
  const { lastSyncTime } = useSyncState();
  const { client } = useMiden();
  const { createWallet } = useCreateWallet();
  const { createFaucet } = useCreateFaucet();
  const { importAccount } = useImportAccount();
  const { fundAccount } = useFundAccount();
  const { scripts } = useScripts();
  const wallets = accounts.filter(
    (account) =>
      account.components.includes("basic-wallet") &&
      !account.components.includes("fungible-faucet"),
  );
  const multisigs = wallets.filter((wallet) => !!wallet.multisig);
  const faucets = accounts.filter((account) => account.isFaucet);
  const breadWallet = midenWalletAddress
    ? wallets.find(({ address }) => address === midenWalletAddress)
    : undefined;
  const paraWalletAccount = paraWallet?.accountId
    ? wallets.find(({ id }) => id === paraWallet.accountId)
    : undefined;
  const connectedWallet = breadWallet ?? paraWalletAccount;
  // Para Wallet transactions go through the Para client, Bread Wallet's
  // through the extension.
  const isParaWallet = (account: Account) =>
    !!paraWalletAccount && account.id === paraWalletAccount.id;
  const isConnectedWallet = (account: Account) =>
    account.id === breadWallet?.id || isParaWallet(account);
  const needsConnectedWalletImport =
    (!!midenWalletAddress && !breadWallet) ||
    (!!paraWallet?.accountId && !paraWalletAccount);
  const isAuthorized = (targetAccount: Account) => {
    return (
      networkId === "mmck" ||
      tutorialId === "timelock-p2id-note" ||
      isConnectedWallet(targetAccount) ||
      targetAccount.components.includes("auth-no-auth") ||
      !!targetAccount.multisig
    );
  };
  const newWallet = async ({
    name,
    storageMode,
    scheme = DEFAULT_SIGNATURE_SCHEME,
    upgradable = false,
    fund = true,
  }: {
    name: string;
    storageMode: AccountStorageMode;
    scheme?: SignatureScheme;
    upgradable?: boolean;
    fund?: boolean;
  }) => {
    // The SDK's factory for the plain Falcon wallet, the app's builder for
    // any other (`usesWalletFactory`).
    const createBuiltWallet = () => {
      if (!client) {
        throw new Error("MidenClient not ready");
      }
      return clientCreateWallet({ client, storageMode, scheme, upgradable });
    };
    const wallet = usesWalletFactory({ scheme, upgradable })
      ? await createWallet({ storageMode, authScheme: AuthScheme.Falcon })
      : await createBuiltWallet();
    const account = wasmAccountToAccount({
      wasmAccount: fund ? await fundAccount(wallet) : wallet,
      name,
      updatedAt: lastSyncTime,
    });
    dispatch({
      type: "NEW_ACCOUNT",
      payload: { account },
    });
    return account;
  };
  const newFaucet = async ({
    name,
    storageMode,
    tokenSymbol,
    decimals,
    maxSupply,
  }: {
    name: string;
    storageMode: AccountStorageMode;
    tokenSymbol: string;
    decimals: number;
    maxSupply: bigint;
  }) => {
    const faucet = await createFaucet({
      storageMode,
      tokenName: tokenSymbol,
      tokenSymbol,
      decimals,
      maxSupply,
      authScheme: AuthScheme.Falcon,
    });
    const fundedFaucet = await fundAccount(faucet);
    const account = wasmAccountToAccount({
      wasmAccount: fundedFaucet,
      name,
      updatedAt: lastSyncTime,
    });
    dispatch({
      type: "NEW_ACCOUNT",
      payload: { account },
    });
    return account;
  };
  const deleteAccount = async (accountId: string) => {
    const account = accounts.find(({ id }) => id === accountId);
    if (!account) {
      throw new Error("Error: Account not found");
    }
    dispatch({ type: "DELETE_ACCOUNT", payload: { accountId } });
    return account;
  };
  const importAccountByAddress = async ({
    name,
    address,
  }: {
    name: string;
    address: string;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const wasmAccount = await importAccount({ type: "id", accountId: address });
    const account = wasmAccountToAccount({
      wasmAccount,
      name,
      // Lists the workspace's compiled components the account's code holds.
      workspace: { scripts },
      updatedAt: lastSyncTime,
    });
    dispatch({
      type: "IMPORT_ACCOUNT",
      payload: { account },
    });
    return account;
  };
  const importParaWallet = async () => {
    if (!client || !paraWallet?.accountId || paraWalletAccount) {
      return;
    }
    // The Para client set the account up in the store it shares with the
    // app's client, so either can read it.
    const wasmAccount =
      (await client.getAccount(WasmAccountId.fromHex(paraWallet.accountId))) ??
      (await paraWallet.client?.accounts.get(paraWallet.accountId));
    if (!wasmAccount) {
      return;
    }
    const account = wasmAccountToAccount({
      wasmAccount,
      name: "Para Wallet",
      updatedAt: lastSyncTime,
    });
    dispatch({
      type: "IMPORT_ACCOUNT",
      payload: { account },
    });
  };
  const importConnectedWallet = async () => {
    await importParaWallet();
    if (breadWallet) {
      return;
    }
    if (midenWalletAddress) {
      const assets = await requestAssets?.();
      const fungibleAssets = assets
        ? assets.map(({ faucetId, amount }) => ({
            faucetId: WasmAddress.fromBech32(faucetId).accountId().toString(),
            amount,
          }))
        : [];
      const accountId = WasmAddress.fromBech32(midenWalletAddress).accountId();
      const accountStorageMode = storageMode(accountId);
      const name = "Bread Wallet";
      // const name =
      //   accountStorageMode === "private" ? "Priv Account 1" : "Miden Account 1";
      try {
        const wasmAccount = await importAccount({ type: "id", accountId });
        const account = wasmAccountToAccount({
          wasmAccount,
          name,
          updatedAt: lastSyncTime,
        });
        dispatch({
          type: "IMPORT_ACCOUNT",
          payload: { account },
        });
      } catch {
        const account = {
          ...basicWalletAccount({ storageMode: accountStorageMode }),
          id: accountId.toString(),
          name,
          address: midenWalletAddress,
          identifier: getIdentifierPart(midenWalletAddress),
          routingParameters: getRoutingParametersPart(midenWalletAddress),
          fungibleAssets,
          isNew: fungibleAssets.length === 0,
          // TODO how to determine components for imported wallet?
          // For now, assume it's always a multisig wallet
          components: ["auth-guarded-multisig", "basic-wallet"],
        };
        dispatch({
          type: "IMPORT_ACCOUNT",
          payload: { account },
        });
      }
    }
  };
  // `fund: false` leaves the account off chain, with no fee asset: it's
  // created by its first transaction, which then has to bring its own fee
  // (consuming a note that carries the fee asset does). `verify: false`
  // neither sends the account's packages for verification nor lists them as
  // its components (tutorial 12 has the user verify the account, which then
  // lists the verified package).
  const deployAccount = async ({
    name,
    storageMode,
    components,
    verify = true,
    fund = true,
  }: {
    name: string;
    storageMode: AccountStorageMode;
    components: DeployedComponent[];
    verify?: boolean;
    fund?: boolean;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const componentScriptIds = components.map(({ scriptId }) => scriptId);
    const componentScripts = scripts.filter(({ id }) =>
      componentScriptIds.includes(id),
    );
    const missingScriptId = componentScriptIds.find(
      (id) => !componentScripts.some((script) => script.id === id),
    );
    if (missingScriptId) {
      throw new Error(`Script ${missingScriptId} not found.`);
    }
    const track = (outcome: AnalyticsOutcome) =>
      trackEvent("deploy_account", {
        network_id: networkId,
        outcome,
        tutorial_id: tutorialId,
      });
    dispatch({ type: "SUBMITTING_TRANSACTION" });
    let fundedAccount: Awaited<ReturnType<typeof fundAccount>>;
    try {
      const isNetworkAccount = componentScriptIds.includes(
        "auth-network-account",
      );
      const wasmAccount = await clientDeployAccount({
        client,
        storageMode,
        components,
        scripts: componentScripts,
        networkNoteFee: isNetworkAccount
          ? await clientNetworkNoteFee(networkId)
          : 0n,
      });
      fundedAccount = fund
        ? await fundAccount(wasmAccount, { isNetworkAccount })
        : wasmAccount;
    } catch (error) {
      dispatch({ type: "TRANSACTION_SUBMITTED" });
      track("failed");
      throw error;
    }
    const packageIds = componentScriptIds.filter(
      (id) => !defaultScriptIds.includes(id),
    );
    const account = wasmAccountToAccount({
      wasmAccount: fundedAccount,
      name,
      components: [
        "basic-wallet",
        ...componentScriptIds.filter((id) =>
          verify ? true : defaultScriptIds.includes(id),
        ),
      ],
      updatedAt: lastSyncTime,
    });
    // The registry has no MockChain.
    if (verify && !tutorialId && networkId !== "mmck") {
      verifyAccountComponentsFromPackageIds({
        networkId,
        accountId: account.id,
        packageIds,
      });
    }
    dispatch({
      type: "NEW_ACCOUNT",
      payload: { account },
    });
    track("ok");
    return account;
  };
  // The new code of an upgrade that swaps the components in `replacements`
  // (the account's component id to its new script's), built with the
  // deploy's builder (`clientAccountUpgradeCode`), and how its storage layout
  // differs from the account's. `components` is the list the account will
  // have.
  const prepareAccountUpgrade = async ({
    account,
    replacements,
  }: {
    account: Account;
    replacements: Record<string, string>;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const components = upgradeComponents({
      componentIds: account.components,
      replacements,
      scripts,
      storage: account.storage,
    });
    const componentScripts = scripts.filter(({ id }) =>
      components.some(({ scriptId }) => scriptId === id),
    );
    const missingScriptId = components.find(
      ({ scriptId }) => !componentScripts.some(({ id }) => id === scriptId),
    )?.scriptId;
    if (missingScriptId) {
      throw new Error(
        `The account's component ${missingScriptId} isn't in this workspace.`,
      );
    }
    const { code, slotNames } = await clientAccountUpgradeCode({
      client,
      storageMode: account.isPublic ? "public" : "private",
      components,
      scripts: componentScripts,
    });
    // Each slot's kind as the new components declare it, else as the
    // account has it.
    const kinds = new Map(
      components.flatMap(({ storageSlots }) =>
        storageSlots.map(({ name, type }) => [name, type] as const),
      ),
    );
    const newSlots = slotNames.map((name) => ({
      name,
      type:
        kinds.get(name) ??
        account.storage.find((item) => item.name === name)?.type ??
        "value",
    }));
    return {
      code,
      commitment: code.commitment().toHex(),
      mismatches: storageLayoutMismatches({
        newSlots,
        storage: account.storage,
      }),
      components: [
        "basic-wallet",
        ...components.map(({ scriptId }) => scriptId),
      ],
    };
  };
  // The upgrade transaction, executed without being submitted: the dialog's
  // preview, submitted from it like any other.
  const previewAccountUpgrade = async ({
    accountId,
    code,
  }: {
    accountId: string;
    code: WasmAccountCodeType;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    // No own output notes and no expiration delta: the builder refuses them.
    const transactionRequest =
      new WasmTransactionRequestBuilder().buildAccountCodeUpgrade(code);
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(accountId),
      transactionRequest,
    );
    return { transactionRequest, transactionResult };
  };
  // A new key and the transaction that makes it sign for the account,
  // executed (signed by the current key), not submitted. The new key isn't in
  // the keystore yet: `addAccountKey` puts it there before the submit, so a
  // preview that fails or is left leaves the keystore as it was.
  const previewSigningKeyChange = async ({
    accountId,
    scheme,
  }: {
    accountId: string;
    scheme: SignatureScheme;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const { secretKey, publicKey, transactionRequest } =
      await clientPrepareSigningKeyChange({ client, scheme });
    const transactionResult = await client.executeTransaction(
      WasmAccountId.fromHex(accountId),
      transactionRequest,
    );
    return { secretKey, publicKey, transactionRequest, transactionResult };
  };
  const addAccountKey = async ({
    accountId,
    secretKey,
  }: {
    accountId: string;
    secretKey: WasmAuthSecretKeyType;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    await clientAddAccountKey({ client, accountId, secretKey });
  };
  // After an upgrade, as after a deploy: the registry answers by code, and
  // the account has new code.
  const verifyUpgradedAccount = ({
    accountId,
    components,
  }: {
    accountId: string;
    components: string[];
  }) => {
    if (tutorialId || networkId === "mmck") {
      return;
    }
    verifyAccountComponentsFromPackageIds({
      networkId,
      accountId,
      packageIds: components.filter((id) => !defaultScriptIds.includes(id)),
    });
  };
  const updateAccount = (account: Account) =>
    dispatch({ type: "UPDATE_ACCOUNT", payload: { account } });
  const openCreateWalletDialog = () =>
    dispatch({
      type: "OPEN_CREATE_WALLET_DIALOG",
    });
  const closeCreateWalletDialog = () =>
    dispatch({
      type: "CLOSE_CREATE_WALLET_DIALOG",
    });
  const openCreateFaucetDialog = () =>
    dispatch({
      type: "OPEN_CREATE_FAUCET_DIALOG",
    });
  const closeCreateFaucetDialog = () =>
    dispatch({
      type: "CLOSE_CREATE_FAUCET_DIALOG",
    });
  const openImportAccountDialog = (multisig = false) =>
    dispatch({
      type: "OPEN_IMPORT_ACCOUNT_DIALOG",
      payload: { multisig },
    });
  const closeImportAccountDialog = () =>
    dispatch({
      type: "CLOSE_IMPORT_ACCOUNT_DIALOG",
    });
  const openDeployAccountDialog = () =>
    dispatch({
      type: "OPEN_DEPLOY_ACCOUNT_DIALOG",
    });
  const closeDeployAccountDialog = () =>
    dispatch({
      type: "CLOSE_DEPLOY_ACCOUNT_DIALOG",
    });
  const openVerifyAccountComponentDialog = (accountId: string) =>
    dispatch({
      type: "OPEN_VERIFY_ACCOUNT_COMPONENT_DIALOG",
      payload: { accountId },
    });
  const closeVerifyAccountComponentDialog = () =>
    dispatch({
      type: "CLOSE_VERIFY_ACCOUNT_COMPONENT_DIALOG",
    });
  const openUpgradeAccountDialog = (accountId: string) =>
    dispatch({
      type: "OPEN_UPGRADE_ACCOUNT_DIALOG",
      payload: { accountId },
    });
  const closeUpgradeAccountDialog = () =>
    dispatch({
      type: "CLOSE_UPGRADE_ACCOUNT_DIALOG",
    });
  const openDeployMultisigDialog = () =>
    dispatch({
      type: "OPEN_DEPLOY_MULTISIG_DIALOG",
    });
  const closeDeployMultisigDialog = () =>
    dispatch({
      type: "CLOSE_DEPLOY_MULTISIG_DIALOG",
    });
  return {
    createWalletDialogOpen,
    createFaucetDialogOpen,
    importAccountDialogOpen,
    importAccountDialogMultisig,
    deployAccountDialogOpen,
    verifyAccountComponentDialogOpen,
    verifyAccountComponentDialogAccountId,
    upgradeAccountDialogOpen,
    upgradeAccountDialogAccountId,
    deployMultisigDialogOpen,
    accounts,
    wallets,
    multisigs,
    faucets,
    connectedWallet: networkId !== "mmck" ? connectedWallet : undefined,
    isParaWallet,
    isConnectedWallet,
    needsConnectedWalletImport,
    isAuthorized,
    newWallet,
    newFaucet,
    deleteAccount,
    importAccountByAddress,
    importConnectedWallet,
    deployAccount,
    prepareAccountUpgrade,
    previewAccountUpgrade,
    previewSigningKeyChange,
    addAccountKey,
    verifyUpgradedAccount,
    updateAccount,
    openCreateWalletDialog,
    closeCreateWalletDialog,
    openCreateFaucetDialog,
    closeCreateFaucetDialog,
    openImportAccountDialog,
    closeImportAccountDialog,
    openDeployAccountDialog,
    closeDeployAccountDialog,
    openVerifyAccountComponentDialog,
    closeVerifyAccountComponentDialog,
    openUpgradeAccountDialog,
    closeUpgradeAccountDialog,
    openDeployMultisigDialog,
    closeDeployMultisigDialog,
  };
};

export default useAccounts;
