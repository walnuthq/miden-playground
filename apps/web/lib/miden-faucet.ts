import {
  isStandardPayment,
  type AccountId as WasmAccountId,
  type WebClient as WebClientType,
} from "@miden-sdk/miden-sdk";
import { midenFaucetApiUrl } from "@/lib/constants";
import { solveFaucetPow } from "@/lib/faucet-pow";
import type { NetworkId } from "@/lib/types/network";
import { fromHex } from "@/lib/utils";
import { clientGetAllInputNotes } from "@/lib/web-client";

// The faucet rejects a challenge 30s after issuing it: give up on a challenge after 20s
// of solving, leaving time for the round trips, and request a fresh one.
const POW_SOLVE_WINDOW_MS = 20_000;
const POW_CHALLENGE_ATTEMPTS = 3;

// Every request asks for this many whole tokens rather than the faucet's `base_amount`
// (testnet: 100). It is plenty to pay transaction fees, and the faucet sets the PoW
// difficulty proportional to `amount / base_amount + 1`, so staying below `base_amount`
// halves the work compared to requesting it.
export const FAUCET_REQUEST_TOKENS = 10;

// Finds a nonce solving the faucet's PoW challenge, or returns `null` if none is found
// before the challenge is about to expire.
// https://github.com/0xMiden/miden-faucet/blob/next/bin/faucet/frontend/app.js does
// the same with one `crypto.subtle.digest` call per attempt, which is too slow to beat
// the challenge lifetime once the faucet is under load.
export const findValidNonce = ({
  challenge,
  target,
}: {
  challenge: string;
  target: number;
}) =>
  solveFaucetPow({
    challenge: fromHex(challenge),
    target: BigInt(target),
    deadline: Date.now() + POW_SOLVE_WINDOW_MS,
  });

export const getMetadata = async (backendUrl: string) => {
  const response = await fetch(`${backendUrl}/get_metadata`);
  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Failed to get metadata: ${message}`);
  }
  const result = await response.json();
  // Since 0.17 the faucet owns no account: `id` is the node's funding service account
  // the notes are sent from, and `balance` is what it has left (absent when the funding
  // service is unreachable).
  const {
    version,
    id,
    decimals,
    explorer_url: explorerUrl,
    pow_load_difficulty: powLoadDifficulty,
    base_amount: baseAmount,
    balance,
  } = result as {
    version: string;
    id: string;
    decimals: number;
    explorer_url: string | null;
    pow_load_difficulty: number;
    base_amount: number;
    balance: number | null;
  };
  return {
    version,
    id,
    decimals,
    explorerUrl,
    powLoadDifficulty,
    baseAmount,
    balance,
  };
};

export const getPowChallenge = async ({
  backendUrl,
  recipient,
  amount,
}: {
  backendUrl: string;
  recipient: string;
  amount: string;
}) => {
  const response = await fetch(
    `${backendUrl}/pow?${new URLSearchParams({ amount, account_id: recipient })}`,
  );
  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Failed to get PoW challenge: ${message}`);
  }
  const result = await response.json();
  const { challenge, target } = result as {
    challenge: string;
    target: number;
  };
  return { challenge, target };
};

export const getTokens = async ({
  backendUrl,
  challenge,
  nonce,
  recipient,
  amount,
}: {
  backendUrl: string;
  challenge: string;
  nonce: bigint;
  recipient: string;
  amount: string;
}) => {
  const response = await fetch(
    `${backendUrl}/get_tokens?${new URLSearchParams({
      account_id: recipient,
      asset_amount: amount,
      challenge,
      nonce: nonce.toString(),
    })}`,
  );
  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Failed to receive tokens: ${message}`);
  }
  // The faucet forwards the request to the node's funding service, which creates a public
  // P2ID note and includes it in its next funding transaction: there is no faucet
  // transaction, hence no transaction id.
  const result = await response.json();
  const { note_id: noteId } = result as { note_id: string };
  return { noteId };
};

// Requests `amount` base units for `recipient`, defaulting to `FAUCET_REQUEST_TOKENS`
// whole tokens.
export const requestTokens = async ({
  networkId,
  recipient,
  amount: requestedAmount,
}: {
  networkId: NetworkId;
  recipient: string;
  amount?: number;
}) => {
  const backendUrl = midenFaucetApiUrl(networkId);
  const amount =
    requestedAmount ??
    FAUCET_REQUEST_TOKENS * 10 ** (await getMetadata(backendUrl)).decimals;
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error(
      `Invalid faucet amount ${String(amount)}; expected a positive safe integer`,
    );
  }
  for (let attempt = 0; attempt < POW_CHALLENGE_ATTEMPTS; attempt += 1) {
    const { challenge, target } = await getPowChallenge({
      backendUrl,
      recipient,
      amount: amount.toString(),
    });
    const nonce = await findValidNonce({ challenge, target });
    if (nonce === null) {
      continue;
    }
    return getTokens({
      backendUrl,
      challenge,
      nonce,
      recipient,
      amount: amount.toString(),
    });
  }
  throw new Error(
    `Could not solve the faucet's proof of work within ${POW_CHALLENGE_ATTEMPTS} challenges`,
  );
};

export const requestFundingNote = ({
  networkId,
  recipient,
  requestedAmount,
}: {
  networkId: NetworkId;
  recipient: WasmAccountId;
  requestedAmount?: number;
}) => {
  const configuredAmount = import.meta.env.VITE_MIDEN_FEE_AMOUNT?.trim();
  return requestTokens({
    networkId,
    recipient: recipient.toString(),
    amount:
      requestedAmount ??
      (configuredAmount ? Number(configuredAmount) : undefined),
  });
};

// The funding service batches requests into its next funding transaction, so the note
// can take a while to be committed: wait up to 5 minutes like the faucet frontend does.
// A funding note is looked for once a second, for 5 minutes. Each look syncs
// first, as the SDK's `waitForCommit` does: left to the client's auto-sync,
// every 5 s, a note already on chain would wait up to that long to be seen.
const FUNDING_NOTE_POLL_ATTEMPTS = 300;
const FUNDING_NOTE_POLL_INTERVAL_MS = 1000;

// A sync that fails (the node didn't answer) isn't the funding's failure: the
// next look syncs again.
const syncForFundingNote = (sync: () => Promise<unknown>) =>
  sync().catch((error: unknown) => {
    console.warn("Sync failed while waiting for a funding note", error);
  });

export const waitForFundingNote = async ({
  client,
  sync,
  networkId,
  noteId,
  expectedFaucet,
}: {
  client: WebClientType;
  // Syncs the client with the node.
  sync: () => Promise<unknown>;
  networkId: NetworkId;
  noteId: string;
  expectedFaucet: WasmAccountId;
}) => {
  for (let attempt = 0; attempt < FUNDING_NOTE_POLL_ATTEMPTS; attempt += 1) {
    await syncForFundingNote(sync);
    const notes = await clientGetAllInputNotes({ client, networkId });
    const note = notes.find((n) => n.id()?.toString() === noteId);
    if (note?.inclusionProof()) {
      // The faucet metadata no longer names the issuing faucet, so check the note
      // actually carries the chain's native fee asset.
      const carriesFeeAsset = note
        .details()
        .assets()
        .fungibleAssets()
        .some(
          (asset) => asset.faucetId().toString() === expectedFaucet.toString(),
        );
      if (!carriesFeeAsset) {
        throw new Error(
          `Fee-funding note ${noteId} does not carry ${networkId}'s native fee asset ${expectedFaucet}`,
        );
      }
      return note;
    }
    if (attempt < FUNDING_NOTE_POLL_ATTEMPTS - 1) {
      await new Promise((resolve) =>
        setTimeout(resolve, FUNDING_NOTE_POLL_INTERVAL_MS),
      );
    }
  }
  throw new Error(
    `Fee-funding note ${noteId} was not found after ${FUNDING_NOTE_POLL_ATTEMPTS} sync attempts`,
  );
};

// Waits for a committed note to the account carrying the chain's native fee
// asset, for funding that doesn't come with a note id (mainnet: a P2ID sent
// from Bread Wallet). Only a P2ID or P2IDE
// note counts: `getConsumableNotes` also lists any note the account could
// consume, such as another trader's public PSWAP order offering the fee asset,
// and consuming that one would fill the order from this account's vault.
export const waitForConsumableFeeNote = async ({
  client,
  sync,
  accountId,
  expectedFaucet,
}: {
  client: WebClientType;
  // Syncs the client with the node.
  sync: () => Promise<unknown>;
  accountId: WasmAccountId;
  expectedFaucet: WasmAccountId;
}) => {
  for (let attempt = 0; attempt < FUNDING_NOTE_POLL_ATTEMPTS; attempt += 1) {
    await syncForFundingNote(sync);
    const consumableNotes = await client.getConsumableNotes(accountId);
    const note = consumableNotes
      .filter((consumableNote) => isStandardPayment(consumableNote))
      .map((consumableNote) => consumableNote.inputNoteRecord())
      .find((inputNote) =>
        inputNote
          .details()
          .assets()
          .fungibleAssets()
          .some(
            (asset) =>
              asset.faucetId().toString() === expectedFaucet.toString(),
          ),
      );
    if (note) {
      return note;
    }
    if (attempt < FUNDING_NOTE_POLL_ATTEMPTS - 1) {
      await new Promise((resolve) =>
        setTimeout(resolve, FUNDING_NOTE_POLL_INTERVAL_MS),
      );
    }
  }
  throw new Error(
    `No funding note for ${accountId} was found after ${FUNDING_NOTE_POLL_ATTEMPTS} sync attempts`,
  );
};
