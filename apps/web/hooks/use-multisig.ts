import { AccountId as WasmAccountId } from "@miden-sdk/miden-sdk";
import { useMiden, useSyncState } from "@miden-sdk/react";
import {
  AccountInspector,
  EcdsaSigner,
  type Multisig,
  type Proposal,
} from "@openzeppelin/miden-multisig-client";
import useGlobalContext from "@/components/global-context/hook";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import { GUARDIAN_ENDPOINT_URL } from "@/lib/constants";
import createMidenClient from "@/lib/miden-client";
import {
  cachedMultisig,
  cacheMultisig,
  multisigScope,
} from "@/lib/multisig-cache";
import { initMultisigClient } from "@/lib/multisig-client";
import {
  newSigner,
  readSignerKey,
  SIGNER_SCHEME,
  signerFromHex,
  signerKeyHex,
} from "@/lib/multisig-signer";
import type { Account } from "@/lib/types/account";
import { wasmAccountToAccount } from "@/lib/web-client";

// Guardian wallets signed by a key the Playground holds (lib/multisig-signer.ts):
// no wallet, no prompt. A guardian wallet from an older state was signed by
// Bread Wallet, which no longer signs for Guardian: without
// `signerKeyHeld`, it stays listed without actions.
const useMultisig = () => {
  const { networkId } = useNetwork();
  const { workspaceRun, dispatch } = useGlobalContext();
  const { client } = useMiden();
  const { lastSyncTime } = useSyncState();
  const scopeKey = `${workspaceRun}:${networkId}`;
  const createScopedClient = async () => {
    const midenClient = await createMidenClient(networkId);
    const result = await initMultisigClient({
      midenClient,
      networkId,
      guardianEndpoint: GUARDIAN_ENDPOINT_URL,
      scheme: SIGNER_SCHEME,
    });
    return { midenClient, result };
  };
  const { accounts, updateAccount } = useAccounts();
  // Pauses syncing while `run` talks to Miden Guardian, which can fail at any
  // step.
  const whileSubmitting = async <T>(run: () => Promise<T>) => {
    dispatch({ type: "SUBMITTING_TRANSACTION" });
    try {
      return await run();
    } finally {
      dispatch({ type: "TRANSACTION_SUBMITTED" });
    }
  };
  // The app's account for a guardian wallet whose signer key the keystore
  // holds.
  const multisigToAccount = (multisig: Multisig, name: string) => {
    if (!multisig.account) {
      throw new Error("Guardian wallet not found on Miden Guardian.");
    }
    const config = AccountInspector.fromAccount(multisig.account);
    return wasmAccountToAccount({
      wasmAccount: multisig.account,
      name,
      components: ["auth-guarded-multisig", "basic-wallet"],
      multisig: {
        config: {
          ...config,
          vaultBalances: config.vaultBalances.map((vaultBalance) => ({
            ...vaultBalance,
            amount: vaultBalance.amount.toString(),
          })),
        },
        proposals: multisig.listProposals(),
        signerKeyHeld: true,
      },
      updatedAt: lastSyncTime,
    });
  };
  const createMultisig = async ({
    name,
    threshold,
  }: {
    name: string;
    threshold: number;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    return whileSubmitting(async () => {
      const {
        client: multisigClient,
        guardianCommitment,
        guardianPublicKey,
      } = await multisigScope(scopeKey, createScopedClient);
      const signer = newSigner();
      const newMultisig = await multisigClient.create(
        {
          threshold,
          signerCommitments: [signer.commitment],
          guardianCommitment,
          guardianPublicKey,
          signatureScheme: signer.scheme,
        },
        signer,
      );
      await newMultisig.registerOnGuardian();
      cacheMultisig(scopeKey, newMultisig.accountId, newMultisig);
      await newMultisig.syncState();
      const account = multisigToAccount(newMultisig, name);
      dispatch({
        type: "NEW_ACCOUNT",
        payload: { account },
      });
      return account;
    });
  };
  const loadMultisig = async (accountId: string) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const cached = cachedMultisig(scopeKey, accountId);
    if (cached) {
      return cached;
    }
    const { multisigClient, signer } = await whileSubmitting(async () => {
      const secretKey = await readSignerKey(client, accountId);
      if (!secretKey) {
        throw new Error(
          "The Playground doesn't hold this guardian wallet's signer key.",
        );
      }
      const { client: multisigClient } = await multisigScope(
        scopeKey,
        createScopedClient,
      );
      return { multisigClient, signer: new EcdsaSigner(secretKey) };
    });
    const loadedMultisig = await multisigClient.load(accountId, signer);
    cacheMultisig(scopeKey, accountId, loadedMultisig);
    return loadedMultisig;
  };
  // The hex of a guardian wallet's signer key, read from the keystore, or null
  // when the Playground doesn't hold it. Shown to the user only: never logged,
  // tracked or put in the app state.
  const readSignerKeyHex = async (accountId: string) => {
    if (!client) {
      return null;
    }
    const secretKey = await readSignerKey(client, accountId);
    return secretKey ? signerKeyHex(secretKey) : null;
  };
  const isMultisigSigner = ({ multisig }: Account) => !!multisig?.signerKeyHeld;
  // const syncMultisig = async (accountId: string) => {
  //   const previousAccount = accounts.find(({ id }) => id === accountId);
  //   const multisig = await loadMultisig(accountId);
  //   if (!previousAccount || !multisig || !multisig.account) {
  //     return;
  //   }
  //   dispatch({ type: "SUBMITTING_TRANSACTION" });
  //   const { proposals, state, notes, config } = await multisig.syncAll();
  //   for (const p of proposals) {
  //     console.log(`${p.id}: ${p.status.type}`);
  //   }
  //   console.log("proposals", proposals);
  //   console.log("state", state);
  //   console.log("notes", notes);
  //   const account = wasmAccountToAccount({
  //     wasmAccount: multisig.account,
  //     name: previousAccount.name,
  //     components: previousAccount.components,
  //     multisig: {
  //       config: {
  //         ...config,
  //         vaultBalances: config.vaultBalances.map((vaultBalance) => ({
  //           ...vaultBalance,
  //           amount: vaultBalance.amount.toString(),
  //         })),
  //       },
  //       proposals,
  //     },
  //     networkId,
  //     updatedAt: blockNum,
  //     midenSdk,
  //   });
  //   updateAccount(account);
  //   dispatch({ type: "TRANSACTION_SUBMITTED" });
  // };
  const createConsumeNotesProposal = async ({
    multisig,
    noteIds,
  }: {
    multisig: Multisig;
    noteIds: string[];
  }) => {
    const previousAccount = accounts.find(
      ({ id }) => id === multisig.accountId,
    );
    if (!previousAccount?.multisig) {
      return;
    }
    const { multisig: previousMultisig } = previousAccount;
    await whileSubmitting(async () => {
      await multisig.createConsumeNotesProposal(noteIds);
      updateAccount({
        ...previousAccount,
        multisig: {
          ...previousMultisig,
          proposals: multisig.listProposals(),
        },
      });
    });
  };
  const createP2idProposal = async ({
    multisig,
    recipientId,
    faucetId,
    amount,
  }: {
    multisig: Multisig;
    recipientId: string;
    faucetId: string;
    amount: string;
  }) => {
    const previousAccount = accounts.find(
      ({ id }) => id === multisig.accountId,
    );
    if (!previousAccount?.multisig) {
      return;
    }
    const { multisig: previousMultisig } = previousAccount;
    await whileSubmitting(async () => {
      await multisig.createP2idProposal(recipientId, faucetId, BigInt(amount));
      updateAccount({
        ...previousAccount,
        multisig: {
          ...previousMultisig,
          proposals: multisig.listProposals(),
        },
      });
    });
  };
  const signProposal = async ({
    multisig,
    proposal,
  }: {
    multisig: Multisig;
    proposal: Proposal;
  }) => {
    const previousAccount = accounts.find(
      ({ id }) => id === multisig.accountId,
    );
    if (!previousAccount?.multisig) {
      return;
    }
    const { multisig: previousMultisig } = previousAccount;
    await whileSubmitting(async () => {
      await multisig.signProposal(proposal.id);
      updateAccount({
        ...previousAccount,
        multisig: {
          ...previousMultisig,
          proposals: multisig.listProposals(),
        },
      });
    });
  };
  const executeProposal = async ({
    multisig,
    proposal,
  }: {
    multisig: Multisig;
    proposal: Proposal;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const previousAccount = accounts.find(
      ({ id }) => id === multisig.accountId,
    );
    if (!previousAccount?.multisig) {
      return;
    }
    const { multisig: previousMultisig } = previousAccount;
    await whileSubmitting(async () => {
      await multisig.executeProposal(proposal.id);
      // updateAccount({
      //   ...previousAccount,
      //   multisig: { ...previousAccount.multisig, proposals },
      // });
      const localAccount = await client.getAccount(
        WasmAccountId.fromHex(multisig.accountId),
      );
      if (!localAccount) {
        return;
      }
      const account = wasmAccountToAccount({
        wasmAccount: localAccount,
        name: previousAccount.name,
        components: previousAccount.components,
        multisig: {
          config: previousMultisig.config,
          proposals: multisig.listProposals(),
        },
        updatedAt: lastSyncTime,
      });
      updateAccount(account);
    });
  };
  // Restores the guardian wallets Miden Guardian backs up for a signer key:
  // each one not already in the workspace, named `name`, `name 2`…
  const importMultisig = async ({
    name,
    signerKey,
  }: {
    name: string;
    signerKey: string;
  }) => {
    if (!client) {
      throw new Error("MidenClient not ready");
    }
    const signer = signerFromHex(signerKey);
    return whileSubmitting(async () => {
      const { client: multisigClient } = await multisigScope(
        scopeKey,
        createScopedClient,
      );
      const recovered = await multisigClient.recoverByKey(signer);
      if (recovered.length === 0) {
        throw new Error("No guardian wallet is backed up for this key.");
      }
      const missing = recovered.filter(
        ({ accountId }) =>
          !accounts.some(
            ({ id }) => id.toLowerCase() === accountId.toLowerCase(),
          ),
      );
      if (missing.length === 0) {
        throw new Error(
          "This key's guardian wallet is already in the Playground.",
        );
      }
      const restored: Account[] = [];
      for (const [index, { accountId }] of missing.entries()) {
        const multisig = await multisigClient.load(accountId, signer);
        await multisig.syncState();
        cacheMultisig(scopeKey, multisig.accountId, multisig);
        const account = multisigToAccount(
          multisig,
          index === 0 ? name : `${name} ${index + 1}`,
        );
        dispatch({
          type: "IMPORT_ACCOUNT",
          payload: { account },
        });
        restored.push(account);
      }
      return restored;
    });
  };
  return {
    createMultisig,
    loadMultisig,
    isMultisigSigner,
    readSignerKeyHex,
    // syncMultisig,
    createConsumeNotesProposal,
    createP2idProposal,
    signProposal,
    executeProposal,
    importMultisig,
  };
};

export default useMultisig;
