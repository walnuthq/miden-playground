import { useMiden } from "@miden-sdk/react";
import { useQuery } from "@tanstack/react-query";
import useNetwork from "@/hooks/use-network";
import useNotes from "@/hooks/use-notes";
import { swapOrder } from "@/lib/utils/swap-order";
import { clientGetSwapOrderLineage } from "@/lib/web-client";

// Where an order stands, from the client's record of it: null while it loads,
// and for an order the client doesn't track (another client's). Read again
// whenever a note of the order enters the app state or changes state (a sync
// advances the lineage when it finds a fill or a cancel).
const useSwapOrderLineage = (orderId: string | undefined) => {
  const { client } = useMiden();
  const { networkId } = useNetwork();
  const { inputNotes } = useNotes();
  const orderNotes = inputNotes
    .filter((inputNote) => swapOrder(inputNote)?.orderId === orderId)
    .map(({ id, state }) => `${id}:${state}`)
    .join(",");
  const { data } = useQuery({
    queryKey: ["swapOrderLineage", networkId, orderId, orderNotes],
    queryFn: () =>
      client && orderId ? clientGetSwapOrderLineage({ client, orderId }) : null,
    enabled: !!client && !!orderId,
  });
  return data ?? null;
};

export default useSwapOrderLineage;
