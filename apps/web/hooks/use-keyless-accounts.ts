import { AccountId, Word } from "@miden-sdk/miden-sdk";
import { useMiden } from "@miden-sdk/react";
import { useEffect, useMemo, useState } from "react";
import useAccounts from "@/hooks/use-accounts";
import { enqueueSimulation } from "@/lib/simulation/simulation-client";
import type { Account } from "@/lib/types/account";

// The authentication components whose transactions need no signature.
const SIGNATURE_FREE_AUTH = ["auth-no-auth", "auth-network-account"];

const needsSignature = ({ components }: Pick<Account, "components">) =>
  !SIGNATURE_FREE_AUTH.some((id) => components.includes(id));

// Whether the client's keystore holds a key of the account: false for a
// wallet whose key is in Bread or Para, or an account imported by address.
// Undefined when the store can't say, which keeps the account offered.
const keyHeld = async (
  client: NonNullable<ReturnType<typeof useMiden>["client"]>,
  accountId: string,
) => {
  let commitments;
  try {
    commitments = await client.getPublicKeyCommitmentsOfAccount(
      AccountId.fromHex(accountId),
    );
  } catch {
    return undefined;
  }
  for (const commitment of commitments) {
    try {
      await client.getAccountAuthByPubKeyCommitment(commitment);
      return true;
    } catch {
      // Not in the keystore: try the next one.
    }
  }
  return false;
};

// The sandbox's accounts whose transactions can't be simulated: their auth
// procedure asks the keystore for a signature it doesn't have
// (`miden::protocol::auth::request`), so every run on them fails. Checked on
// the app's client, once per account and client.
const useKeylessAccounts = () => {
  const { client } = useMiden();
  const { accounts } = useAccounts();
  // By account id, for the current client.
  const [held, setHeld] = useState(() => new Map<string, boolean>());
  // On `client`: a new client has its own keystore.
  useEffect(() => setHeld(new Map()), [client]);
  const pending = accounts.filter(
    ({ id, components }) => needsSignature({ components }) && !held.has(id),
  );
  const pendingKey = pending.map(({ id }) => id).join();
  useEffect(() => {
    if (!client || pending.length === 0) {
      return;
    }
    let cancelled = false;
    // Queued with the simulations: they share the app's client.
    enqueueSimulation(async () => {
      const checked = new Map<string, boolean>();
      for (const { id } of pending) {
        if (cancelled) {
          return;
        }
        // Unknown counts as held: the run's hint still explains a failure.
        checked.set(id, (await keyHeld(client, id)) ?? true);
      }
      if (!cancelled) {
        setHeld((previous) => new Map([...previous, ...checked]));
      }
    });
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `pendingKey` stands for `pending`.
  }, [client, pendingKey]);
  return useMemo(
    () =>
      new Set(
        accounts
          .filter(
            ({ id, components }) =>
              needsSignature({ components }) && held.get(id) === false,
          )
          .map(({ id }) => id),
      ),
    [accounts, held],
  );
};

export default useKeylessAccounts;

// Whether the keystore holds the key whose commitment is `publicKey`, the one
// in force for an account (Single Sig's `pub_key` slot): undefined until the
// store answers, and without a commitment. Unlike `useKeylessAccounts`, any
// key of the account isn't enough: a key changed without the Playground (a
// note calling `set_public_key`) leaves the account's keys in the keystore,
// none of which signs.
export const useSigningKeyHeld = (publicKey: string | undefined) => {
  const { client } = useMiden();
  const [held, setHeld] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    setHeld(undefined);
    if (!client || !publicKey) {
      return;
    }
    let cancelled = false;
    // Queued with the simulations: they share the app's client.
    enqueueSimulation(async () => {
      if (cancelled) {
        return;
      }
      let result: boolean;
      try {
        await client.getAccountAuthByPubKeyCommitment(Word.fromHex(publicKey));
        result = true;
      } catch {
        result = false;
      }
      if (!cancelled) {
        setHeld(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client, publicKey]);
  return held;
};
