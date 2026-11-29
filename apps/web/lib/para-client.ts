import type { ParaWeb, Wallet } from "@getpara/web-sdk";
import {
  AccountBuilder,
  AccountComponent,
  AccountStorageMode,
  AuthScheme,
  MidenClient,
} from "@miden-sdk/miden-sdk";
import {
  evmPkToCommitment,
  getUncompressedPublicKeyFromWallet,
  resolveEvmWallets,
  signCb,
} from "@miden-sdk/para";
import { networks, noteTransportUrls, provers } from "@/lib/miden-client";
import type { NetworkId } from "@/lib/types/network";

export type ParaClient = {
  client: MidenClient;
  accountId: string;
  // Returns and clears the error the last Para signature failed with (e.g. the
  // user dismissing Para's confirmation modal): the transaction executor
  // reports it as a generic auth event failure, dropping its message.
  takeSignError: () => unknown;
};

// A MidenClient signing through Para, with the public Miden account derived
// from the EVM wallet's key set up in it. Same account as @miden-sdk/para's
// createParaMidenClient (all-zero seed, so the id is the same for a given
// wallet), but built here to set proverUrl, which proves on the network's
// remote prover rather than locally. The worker relays the sign callback and
// waits for it without a limit, so Para's confirmation modal can take its time.
// No storeName: it shares MidenProvider's store (MidenClientDB_<network>), so
// the app's own client reads the account and transactions it writes, and
// keeps that store synced: this client doesn't sync itself, as its syncs would
// queue behind the app client's on the store's sync lock.
export const createParaClient = async ({
  para,
  wallet,
  networkId,
}: {
  para: ParaWeb;
  wallet: Wallet;
  networkId: NetworkId;
}): Promise<ParaClient> => {
  const [evmWallet = wallet] = resolveEvmWallets(para, [wallet]);
  const publicKey = await getUncompressedPublicKeyFromWallet(para, evmWallet);
  const paraSign = signCb(para, evmWallet, true);
  let signError: unknown = null;
  const client = await MidenClient.create({
    rpcUrl: networks[networkId],
    noteTransportUrl: noteTransportUrls[networkId],
    proverUrl: provers[networkId],
    keystore: {
      getKey: async () => undefined,
      insertKey: async () => {},
      sign: async (publicKeyCommitment, signingInputs) => {
        try {
          return await paraSign(publicKeyCommitment, signingInputs);
        } catch (error) {
          signError = error;
          throw error;
        }
      },
    },
  });
  const commitment = await evmPkToCommitment(publicKey);
  const { account } = new AccountBuilder(new Uint8Array(32))
    .withAuthComponent(
      AccountComponent.createAuthComponentFromCommitment(
        commitment,
        AuthScheme.ECDSA,
      ),
    )
    .storageMode(AccountStorageMode.public())
    .withBasicWalletComponent()
    .build();
  try {
    // Picks up the deployed account and its current state.
    await client.accounts.import(account.id());
  } catch {
    // Not on chain yet: tracked locally until its first transaction.
  }
  if (!(await client.accounts.get(account.id()))) {
    await client.accounts.insert({ account });
  }
  return {
    client,
    accountId: account.id().toString(),
    takeSignError: () => {
      const error = signError;
      signError = null;
      return error;
    },
  };
};
