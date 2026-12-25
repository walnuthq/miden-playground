import type { ParaWeb, Wallet } from "@getpara/web-sdk";
import { ParaSignerProvider, useParaSigner } from "@miden-sdk/para-react";
import { SignerSlot } from "@miden-sdk/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import AppShell from "@/components/lib/app-shell";
import { ParaWalletContext } from "@/components/providers/para-wallet-context";
import useNetwork from "@/hooks/use-network";
import { createParaClient, type ParaClient } from "@/lib/para-client";

// Creates the Para MidenClient once per mount (see lib/para-client.ts); it's
// remounted (keyed) for a new wallet, network or reset, and terminates its
// client when unmounted.
const ParaClientLoader = ({
  para,
  wallet,
  onReady,
}: {
  para: ParaWeb;
  wallet: Wallet;
  onReady: (paraClient: ParaClient | null) => void;
}) => {
  const { networkId } = useNetwork();
  const [initialProps] = useState({ para, wallet, networkId });
  useEffect(() => {
    let cancelled = false;
    let paraClient: ParaClient | null = null;
    createParaClient(initialProps)
      .then((createdParaClient) => {
        if (cancelled) {
          createdParaClient.client.terminate();
          return;
        }
        paraClient = createdParaClient;
        onReady(createdParaClient);
      })
      .catch((error) => console.error("ERROR: createParaClient", error));
    return () => {
      cancelled = true;
      if (paraClient) {
        onReady(null);
        paraClient.client.terminate();
      }
    };
  }, [initialProps, onReady]);
  return null;
};

const ParaWalletBridge = ({ children }: { children: ReactNode }) => {
  const { para, wallet } = useParaSigner();
  const { networkId } = useNetwork();
  const [paraClient, setParaClient] = useState<ParaClient | null>(null);
  const [epoch, setEpoch] = useState(0);
  const resetClient = useCallback(() => setEpoch((epoch) => epoch + 1), []);
  const paraWallet = useMemo(
    () => ({
      address: wallet?.address ?? null,
      client: paraClient?.client ?? null,
      accountId: paraClient?.accountId ?? null,
      takeSignError: paraClient?.takeSignError ?? (() => null),
      resetClient,
    }),
    [wallet?.address, paraClient, resetClient],
  );
  return (
    <ParaWalletContext value={paraWallet}>
      {/* Para isn't offered on mainnet (Bread Wallet only). */}
      {wallet && networkId !== "mm" && (
        <ParaClientLoader
          key={`${wallet.id}:${networkId}:${epoch}`}
          para={para}
          wallet={wallet}
          onReady={setParaClient}
        />
      )}
      {children}
    </ParaWalletContext>
  );
};

const paraApiKey = import.meta.env.VITE_PARA_API_KEY;

// Mounted inside MidenProvider rather than around it: as an ancestor it would
// become MidenProvider's external keystore, holding the client back until Para
// connects and moving it to a per-wallet store. Para only drives the wallet
// connection here, registered with MultiSignerProvider through <SignerSlot />.
// Above MidenClientGate: it stays mounted while the client re-initializes.
const ParaProvider = ({ children }: { children: ReactNode }) => {
  // The app's query client (OuterProviders), shared with Para.
  const queryClient = useQueryClient();
  return paraApiKey ? (
    <ParaSignerProvider
      apiKey={paraApiKey}
      environment={import.meta.env.VITE_PARA_ENVIRONMENT ?? "BETA"}
      appName="Miden Playground"
      queryClient={queryClient}
      paraProviderConfig={{
        // Only Para's embedded wallets count as connected, so external
        // wallets are turned off; with no partner list Para would load every
        // connector.
        externalWalletConfig: { wallets: [] },
        // Para would hold its children back until its client is ready, which
        // takes as long as its API does to answer: about a second on each
        // load, and with no end when Para is slow or out of reach. Nothing on
        // the page needs it before a wallet is picked, and its modal opens
        // once it's there.
        waitForReady: false,
        // Still shown for the first frames, until Para has created its client
        // object: the app shell, as MidenClientGate shows next, not an empty
        // page between the two.
        fallback: <AppShell />,
      }}
    >
      <SignerSlot />
      {children}
    </ParaSignerProvider>
  ) : (
    children
  );
};

export default ParaProvider;

// The connected Para wallet's MidenClient, for the page (ParaWalletContext).
// Below MidenClientGate: the client is created once the Miden client is ready,
// and again with the page after a network switch (ParaClientLoader's key).
export const ParaWalletProvider = ({ children }: { children: ReactNode }) =>
  paraApiKey ? <ParaWalletBridge>{children}</ParaWalletBridge> : children;
