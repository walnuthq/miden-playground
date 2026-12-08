import {
  AccountId as WasmAccountId,
  NoteType as WasmNoteType,
  TransactionFilter as WasmTransactionFilter,
} from "@miden-sdk/miden-sdk";
import { useMiden, useTransaction } from "@miden-sdk/react";
import { useEffect, useSyncExternalStore } from "react";
import useGlobalContext from "@/components/global-context/hook";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import { asMockClient, proveMockBlock } from "@/lib/mock-chain";
import { trackWorkspaceWork } from "@/lib/utils/workspace-guard";
import { wasmAccountToAccount } from "@/lib/web-client";

// The accounts a MockChain tutorial starts with, built by the Playground once
// the tutorial's workspace is open: a mock chain is created empty, and a
// tutorial's `starter` runs before the switch, without a client. Tutorial 1
// gets its MDN Faucet here; tutorial 2 that faucet, a Wallet A holding
// 1,000 MDN and an empty Wallet B.
//
// A run is keyed by `tutorialRunId` and kept outside React: every step mounts
// its own hook, and the setup has to outlive them. It's tracked as workspace
// work, so a switch or a save waits for its end (lib/utils/workspace-guard.ts):
// the store and the chain are never cut between two of its transactions.

const MDN_FAUCET = "MDN Faucet";
const WALLET_A = "Wallet A";
const WALLET_B = "Wallet B";
// 1,000 MDN, at the faucet's 6 decimals.
const WALLET_A_FUNDS = 1000000000n;
// The tutorials that also get the two wallets.
const WALLET_TUTORIALS = ["transfer-assets-between-wallets"];

// The runs being set up, and those whose setup failed, until retried. A run
// that ended isn't kept: a setup interrupted by a reload, or resumed from a
// snapshot taken before its account reached the app state, runs again.
const running = new Set<string>();
const failed = new Set<string>();
const listeners = new Set<() => void>();

const setFailed = (runId: string, value: boolean) => {
  if (value) {
    failed.add(runId);
  } else {
    failed.delete(runId);
  }
  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const useTutorialSetup = () => {
  const { networkId } = useNetwork();
  const { client, sync } = useMiden();
  const { execute } = useTransaction();
  const { nextState, tutorialId, tutorialRunId } = useGlobalContext();
  const {
    faucets,
    wallets,
    newFaucet,
    newWallet,
    updateAccount,
    deleteAccount,
  } = useAccounts();
  const hasFailed = useSyncExternalStore(subscribe, () =>
    failed.has(tutorialRunId),
  );
  const withWallets = WALLET_TUTORIALS.includes(tutorialId);
  const faucet = faucets.find(({ name }) => name === MDN_FAUCET);
  const walletA = wallets.find(({ name }) => name === WALLET_A);
  const walletB = wallets.find(({ name }) => name === WALLET_B);
  // The last account the setup creates: with it, the setup is over.
  const ready = withWallets ? !!walletB : !!faucet;
  // Not during the import that opens the workspace: the store is being
  // replaced, and the accounts are still the previous workspace's.
  const workspaceReady = nextState === null && networkId === "mmck" && !!client;
  useEffect(() => {
    // The live sets, not what this render saw: several steps' components run
    // this hook.
    if (
      !workspaceReady ||
      !client ||
      ready ||
      hasFailed ||
      running.has(tutorialRunId) ||
      failed.has(tutorialRunId)
    ) {
      return;
    }
    running.add(tutorialRunId);
    // One sequence, which never waits for the app state: each account is the
    // one the app state has (a reload or a resume in the middle) or a new
    // one, and what's left to do for Wallet A is read from the client's
    // store. Its transactions are executed here and not through
    // `submitNewTransaction`, whose record needs the accounts of the render
    // that created it: so the Transactions page starts empty.
    const run = async () => {
      // The accounts of an earlier run whose last transaction was lost: a
      // reload between a transaction's execution and the save of its block
      // leaves a chain without it and a store where it stays pending, with
      // its account ahead of the chain. That account's next transaction
      // panics the mock client, so it's replaced. After a sync, a pending
      // transaction is a lost one: nothing else runs yet.
      const lostAccountIds = async () => {
        await sync();
        const records = await client.getTransactions(
          WasmTransactionFilter.uncommitted(),
        );
        return new Set(records.map((record) => record.accountId().toString()));
      };
      const lost =
        faucet || walletA ? await lostAccountIds() : new Set<string>();
      const replaced = async (account: { id: string }) => {
        await deleteAccount(account.id);
        return undefined;
      };
      const keptFaucet =
        faucet && lost.has(faucet.id) ? await replaced(faucet) : faucet;
      // `newFaucet` commits the faucet in a block of its own.
      const mdn =
        keptFaucet ??
        (await newFaucet({
          name: MDN_FAUCET,
          storageMode: "public",
          tokenSymbol: "MDN",
          decimals: 6,
          maxSupply: 100000000000000000n,
        }));
      if (!withWallets) {
        return;
      }
      const mockClient = await asMockClient(client);
      if (!mockClient) {
        throw new Error("MidenClient not ready");
      }
      // With a new faucet, a new Wallet A too: the old one may be listed a
      // note of the lost mint.
      const keptWalletA =
        walletA && (!keptFaucet || lost.has(walletA.id))
          ? await replaced(walletA)
          : walletA;
      const a =
        keptWalletA ??
        (await newWallet({ name: WALLET_A, storageMode: "public" }));
      // A wasm object is consumed by the call it's passed to: one per call.
      const aId = () => WasmAccountId.fromHex(a.id);
      const mdnId = () => WasmAccountId.fromHex(mdn.id);
      const storedWalletA = async () => {
        const account = await client.getAccount(aId());
        if (!account) {
          throw new Error("Account not found");
        }
        return account;
      };
      const consumable = async () =>
        (await client.getConsumableNotes(aId())).map((record) =>
          record.inputNoteRecord().toNote(),
        );
      // A block per transaction: nothing else produces one on a mock chain.
      const commit = async () => {
        await proveMockBlock(mockClient);
        await sync();
      };
      if ((await storedWalletA()).vault().fungibleAssets().length === 0) {
        if ((await consumable()).length === 0) {
          await execute({
            accountId: mdnId(),
            request: await client.newMintTransactionRequest(
              aId(),
              mdnId(),
              WasmNoteType.Public,
              WALLET_A_FUNDS,
            ),
          });
          await commit();
        }
        await execute({
          accountId: aId(),
          request: await client.newConsumeTransactionRequest(
            await consumable(),
            aId(),
          ),
        });
        await commit();
      }
      // Wallet A's record is the one of its creation: the next state sync
      // would give it its tokens, up to 2.5 s after step 1 shows its link.
      updateAccount(
        wasmAccountToAccount({
          wasmAccount: await storedWalletA(),
          name: a.name,
          updatedAt: a.updatedAt,
        }),
      );
      // Off chain until its first transaction: its nonce is 0.
      await newWallet({ name: WALLET_B, storageMode: "public", fund: false });
    };
    trackWorkspaceWork(run())
      .catch((error) => {
        console.error("ERROR: tutorial setup", error);
        setFailed(tutorialRunId, true);
      })
      .finally(() => {
        running.delete(tutorialRunId);
      });
  }, [
    workspaceReady,
    client,
    ready,
    hasFailed,
    tutorialRunId,
    withWallets,
    faucet,
    walletA,
    sync,
    execute,
    newFaucet,
    newWallet,
    updateAccount,
    deleteAccount,
  ]);
  return {
    // The tutorial's accounts exist: its first step can be left.
    ready,
    failed: hasFailed,
    retry: () => setFailed(tutorialRunId, false),
  };
};

export default useTutorialSetup;
