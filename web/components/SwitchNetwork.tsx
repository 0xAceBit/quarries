"use client";

import { useSwitchChain } from "wagmi";
import { NETWORKS, type NetworkId } from "@/lib/config";
import { useNetwork } from "./Providers";

/**
 * One-click wallet network switch. Sets the app's own network state first,
 * then asks the connected wallet to switch chains. Defaults to Aevum Testnet.
 */
export function SwitchToNetworkButton({
  target = "aevum",
  className = "btn",
}: {
  target?: NetworkId;
  className?: string;
}) {
  const { setNetworkId } = useNetwork();
  const { switchChain, isPending } = useSwitchChain();
  const net = NETWORKS[target];

  return (
    <button
      type="button"
      className={className}
      disabled={isPending}
      onClick={() => {
        setNetworkId(target);
        switchChain?.({ chainId: net.chain.id });
      }}
    >
      {isPending ? "Switching…" : `Switch to ${net.chain.name}`}
    </button>
  );
}
