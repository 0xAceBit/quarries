"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http, useSwitchChain } from "wagmi";
import { injected } from "@wagmi/core";
import { aevumFork, aevumTestnet, DEFAULT_NETWORK, NETWORKS, type NetworkId } from "@/lib/config";

const queryClient = new QueryClient();

export const wagmiConfig = createConfig({
  chains: [aevumTestnet, aevumFork],
  connectors: [injected()],
  transports: {
    [aevumTestnet.id]: http("https://rpc-test.qday.info"),
    [aevumFork.id]: http("http://127.0.0.1:8555"),
  },
});

interface NetworkCtx {
  networkId: NetworkId;
  setNetworkId: (id: NetworkId) => void;
}

const NetworkContext = createContext<NetworkCtx>({
  networkId: DEFAULT_NETWORK,
  setNetworkId: () => {},
});

export function useNetwork(): NetworkCtx & { net: (typeof NETWORKS)[NetworkId] } {
  const ctx = useContext(NetworkContext);
  return { ...ctx, net: NETWORKS[ctx.networkId] };
}

/** Switches the wallet chain whenever the selected network changes. */
function ChainSync({ networkId }: { networkId: NetworkId }) {
  const { switchChain } = useSwitchChain();
  useEffect(() => {
    switchChain?.({ chainId: NETWORKS[networkId].chain.id });
  }, [networkId, switchChain]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [networkId, setNetworkIdState] = useState<NetworkId>(DEFAULT_NETWORK);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("agent-escrow-network");
      if (saved === "aevum" || saved === "fork") setNetworkIdState(saved);
    } catch {
      /* storage unavailable; keep default */
    }
  }, []);

  const setNetworkId = (id: NetworkId) => {
    setNetworkIdState(id);
    try {
      window.localStorage.setItem("agent-escrow-network", id);
    } catch {
      /* ignore */
    }
  };

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <NetworkContext.Provider value={{ networkId, setNetworkId }}>
          <ChainSync networkId={networkId} />
          {children}
        </NetworkContext.Provider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
