import {
  AccountId as WasmAccountId,
  NoteType as WasmNoteType,
  TransactionFilter as WasmTransactionFilter,
} from "@miden-sdk/miden-sdk";
import { useMiden, useTransaction } from "@miden-sdk/react";
import { useEffect, useSyncExternalStore } from "react";
import useGlobalContext from "@/components/global-context/hook";
// The accounts' names, shared with the tutorials that find them (SDK-free).
import {
  GLD_FAUCET,
  MDN_FAUCET,
  WALLET_A,
  WALLET_B,
  WALLET_C,
} from "@/components/tutorials/swap-assets/orders";
import useAccounts from "@/hooks/use-accounts";
import useNetwork from "@/hooks/use-network";
import { asMockClient, proveMockBlock } from "@/lib/mock-chain";
import { underMockSyncLock } from "@/lib/mock-sync-lock";
import type { Account } from "@/lib/types/account";
import type { TutorialId } from "@/lib/types/tutorial";
import { trackWorkspaceWork } from "@/lib/utils/workspace-guard";
import { isSwapOrderRecord, wasmAccountToAccount } from "@/lib/web-client";

// The accounts a MockChain tutorial starts with, built by the Playground once
// the tutorial's workspace is open: a mock chain is created empty, and a
// tutorial's `starter` runs before the switch, without a client. Tutorial 1
// gets its MDN Faucet here; tutorial 2 that faucet, a Wallet A holding
// 1,000 MDN and an empty Wallet B; tutorial 15 two faucets, MDN and GLD, a
// Wallet A holding 1,000 MDN, a Wallet B holding 1,000 GLD and an empty,
// committed Wallet C.
//
// A run is keyed by `tutorialRunId` and kept outside React: every step mounts
// its own hook, and the setup has to outlive them. It's tracked as workspace
// work, so a switch or a save waits for its end (lib/utils/workspace-guard.ts):
// the store and the chain are never cut between two of its transactions.

type SetupFaucet = { name: string; symbol: string };
type SetupWallet = {
  name: string;
  // Funded with 1,000 tokens of this faucet (a mint, then a consume).
  funds?: string;
  // Committed when created (an empty transaction), else off chain (nonce 0)
  // until its first transaction.
  committed: boolean;
};
type Setup = { faucets: SetupFaucet[]; wallets: SetupWallet[] };

const MDN: SetupFaucet = { name: MDN_FAUCET, symbol: "MDN" };
const GLD: SetupFaucet = { name: GLD_FAUCET, symbol: "GLD" };
// 1,000 tokens, at the faucets' 6 decimals.
const WALLET_FUNDS = 1000000000n;
// Tutorial 1's, and any other tutorial's that calls the hook.
const DEFAULT_SETUP: Setup = { faucets: [MDN], wallets: [] };
const SETUPS: Partial<Record<TutorialId, Setup>> = {
  "transfer-assets-between-wallets": {
    faucets: [MDN],
    wallets: [
      { name: WALLET_A, funds: MDN_FAUCET, committed: true },
      { name: WALLET_B, committed: false },
    ],
  },
  "swap-assets": {
    faucets: [MDN, GLD],
    wallets: [
      { name: WALLET_A, funds: MDN_FAUCET, committed: true },
      { name: WALLET_B, funds: GLD_FAUCET, committed: true },
      { name: WALLET_C, committed: true },
    ],
  },
};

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
  const setup = SETUPS[tutorialId] ?? DEFAULT_SETUP;
  // The setup's accounts the app state has, by name.
  const listedFaucets = setup.faucets.map(({ name }) =>
    faucets.find((faucet) => faucet.name === name),
  );
  const listedWallets = setup.wallets.map(({ name }) =>
    wallets.find((wallet) => wallet.name === name),
  );
  // The last account the setup creates: with it, the setup is over.
  const ready = !!(setup.wallets.length > 0
    ? listedWallets.at(-1)
    : listedFaucets.at(-1));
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
      // The client's own sync, then the SDK's: `sync()` alone returns at once
      // while the 5 s auto-sync runs, and the setup would read a store that
      // hasn't seen the block it just proved.
      const syncStore = async () => {
        await client.syncState();
        await sync();
      };
      // The accounts of an earlier run whose last transaction was lost: the
      // run failed between a transaction's execution and its block, which
      // leaves a chain without it and a store where it stays pending, with
      // its account ahead of the chain. That account's next transaction
      // panics the mock client, so it's replaced. After a sync, a pending
      // transaction is a lost one: nothing else runs yet. One lost by a
      // reload was discarded when the client was created (lib/mock-chain.ts).
      const accountIdsAheadOfChain = async () => {
        await syncStore();
        const records = await client.getTransactions(
          WasmTransactionFilter.uncommitted(),
        );
        return new Set(records.map((record) => record.accountId().toString()));
      };
      const aheadOfChain = [...listedFaucets, ...listedWallets].some(Boolean)
        ? await accountIdsAheadOfChain()
        : new Set<string>();
      // Unlists an account that can't be used: a new one takes its name.
      const unlist = async (account: Account) => {
        await deleteAccount(account.id);
        return undefined;
      };
      // Each faucet: the listed one, or a new one in place of a missing or
      // unusable one. `newFaucet` commits the faucet in a block of its own.
      const setupFaucets = new Map<string, Account>();
      const newFaucetNames = new Set<string>();
      for (const [index, { name, symbol }] of setup.faucets.entries()) {
        const listed = listedFaucets[index];
        const usable =
          listed && aheadOfChain.has(listed.id) ? await unlist(listed) : listed;
        if (!usable) {
          newFaucetNames.add(name);
        }
        setupFaucets.set(
          name,
          usable ??
            (await newFaucet({
              name,
              storageMode: "public",
              tokenSymbol: symbol,
              decimals: 6,
              maxSupply: 100000000000000000n,
            })),
        );
      }
      if (setup.wallets.length === 0) {
        return;
      }
      const mockClient = await asMockClient(client);
      if (!mockClient) {
        throw new Error("MidenClient not ready");
      }
      // A block per transaction: nothing else produces one on a mock chain.
      const commit = async () => {
        await proveMockBlock(mockClient, underMockSyncLock);
        await syncStore();
      };
      // Gives `wallet` 1,000 tokens of `faucet`, unless its vault holds some
      // already: a mint, unless a note is waiting (a mint whose consume was
      // cut), then the consume. Read from the client's store.
      const fund = async (wallet: Account, faucet: Account) => {
        // A wasm object is consumed by the call it's passed to: one per call.
        const walletId = () => WasmAccountId.fromHex(wallet.id);
        const faucetId = () => WasmAccountId.fromHex(faucet.id);
        const storedWallet = async () => {
          const account = await client.getAccount(walletId());
          if (!account) {
            throw new Error("Account not found");
          }
          return account;
        };
        // Never a swap order: anyone's consume fills it (spec/dex-tutorial.md).
        const consumable = async () =>
          (await client.getConsumableNotes(walletId()))
            .filter((record) => !isSwapOrderRecord(record.inputNoteRecord()))
            .map((record) => record.inputNoteRecord().toNote());
        if ((await storedWallet()).vault().fungibleAssets().length === 0) {
          if ((await consumable()).length === 0) {
            await execute({
              accountId: faucetId(),
              request: await client.newMintTransactionRequest(
                walletId(),
                faucetId(),
                WasmNoteType.Public,
                WALLET_FUNDS,
              ),
            });
            await commit();
          }
          await execute({
            accountId: walletId(),
            request: await client.newConsumeTransactionRequest(
              await consumable(),
              walletId(),
            ),
          });
          await commit();
        }
        // The wallet's record is the one of its creation: the next state sync
        // would give it its tokens, up to 2.5 s after step 1 shows its link.
        updateAccount(
          wasmAccountToAccount({
            wasmAccount: await storedWallet(),
            name: wallet.name,
            updatedAt: wallet.updatedAt,
          }),
        );
      };
      for (const [
        index,
        { name, funds, committed },
      ] of setup.wallets.entries()) {
        const listed = listedWallets[index];
        // With a new faucet, a new wallet too: the old one may be listed a
        // note of the lost mint.
        const usable =
          listed &&
          (aheadOfChain.has(listed.id) ||
            (funds !== undefined && newFaucetNames.has(funds)))
            ? await unlist(listed)
            : listed;
        const wallet =
          usable ??
          (await newWallet({ name, storageMode: "public", fund: committed }));
        const faucet =
          funds === undefined ? undefined : setupFaucets.get(funds);
        if (faucet) {
          await fund(wallet, faucet);
        }
      }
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
    setup,
    listedFaucets,
    listedWallets,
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
