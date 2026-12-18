import { Badge } from "@workspace/ui/components/badge";
import { Link } from "react-router";
import AccountAddress from "@/components/lib/account-address";
import DecodedNoteStorageTable from "@/components/note/decoded-note-storage-table";
import useAccounts from "@/hooks/use-accounts";
import useFaucetTokens from "@/hooks/use-faucet-tokens";
import useSwapOrderLineage from "@/hooks/use-swap-order-lineage";
import type { InputNote } from "@/lib/types/note";
import { formatId } from "@/lib/utils";
import { formatAmount } from "@/lib/utils/asset";
import { type SwapOrder, swapOrderStatus } from "@/lib/utils/swap-order";
import { accountAddress } from "@/lib/web-client";

// An account the app may or may not hold: its name and a link when it does.
const OrderAccount = ({ id }: { id: string }) => {
  const { accounts } = useAccounts();
  const account = accounts.find((account) => account.id === id);
  return (
    <AccountAddress
      account={{ name: account?.name ?? "", address: accountAddress(id) }}
      withName={!!account}
      withLink={!!account}
      wrap
    />
  );
};

// A swap order's decoded storage (spec/dex-tutorial.md, "The note page of an
// order"), and where the order stands when the client tracks it. A
// remainder's Sender is the account that filled its parent: Creator names the
// order's owner.
const SwapOrderInformation = ({
  inputNote,
  order,
}: {
  inputNote: InputNote;
  order: SwapOrder;
}) => {
  const { faucets } = useAccounts();
  const tokens = useFaucetTokens([
    order.offeredFaucetId,
    order.requestedFaucetId,
  ]);
  const lineage = useSwapOrderLineage(order.orderId);
  // An amount with its token's symbol, or in base units with the faucet's id
  // when the token can't be read.
  const formatAsset = ({
    faucetId,
    amount,
  }: {
    faucetId: string;
    amount: bigint;
  }) => {
    const faucet = faucets.find(({ id }) => id === faucetId);
    const token = tokens[faucetId];
    const known = faucet ?? (token?.status === "ready" ? token : undefined);
    return known
      ? `${formatAmount({ amount: amount.toString(), decimals: known.decimals })} ${known.symbol}`
      : `${amount} (${formatId(faucetId)})`;
  };
  return (
    <div className="flex flex-col gap-2">
      <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
        Decoded Note Storage
      </h4>
      <DecodedNoteStorageTable
        storage={[
          { key: "Creator", value: <OrderAccount id={order.creatorId} /> },
          {
            key: "Offers",
            value: formatAsset({
              faucetId: order.offeredFaucetId,
              amount: order.offeredAmount,
            }),
          },
          {
            key: "Asks for",
            value: formatAsset({
              faucetId: order.requestedFaucetId,
              amount: order.requestedAmount,
            }),
          },
          {
            key: "Order ID",
            value: <span className="break-all">{order.orderId}</span>,
          },
          { key: "Fill round", value: order.depth },
          {
            key: "Payback note type",
            value: (
              <Badge
                variant={
                  order.paybackType === "public" ? "default" : "destructive"
                }
                className="capitalize"
              >
                {order.paybackType}
              </Badge>
            ),
          },
        ]}
      />
      {lineage && (
        <p
          className="text-muted-foreground text-sm"
          data-testid="swap-order-status"
        >
          {swapOrderStatus(order, lineage, formatAsset)}
          {lineage.tipNoteId !== inputNote.id && (
            <>
              {" "}
              (
              <Link
                className="text-primary font-medium underline underline-offset-4"
                to={`/notes/${lineage.tipNoteId}`}
              >
                {lineage.state === "open" ? "current note" : "last note"}
              </Link>
              )
            </>
          )}
        </p>
      )}
    </div>
  );
};

export default SwapOrderInformation;
