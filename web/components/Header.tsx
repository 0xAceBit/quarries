"use client";

import { useEffect } from "react";
import { useAccount, useBalance, useConnect, useDisconnect, useReadContract } from "wagmi";
import { erc20Abi } from "@/lib/abi";
import { aevumFork, aevumTestnet, NETWORKS, TUSD8_ADDRESS, type NetworkId } from "@/lib/config";
import { formatTqday, formatTusd8, shortAddress } from "@/lib/format";
import { useNetwork } from "./Providers";
import { SwitchToNetworkButton } from "./SwitchNetwork";

export function Header() {
  const { networkId, setNetworkId, net } = useNetwork();
  const { address, isConnected, chainId } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();

  const onChain = isConnected && chainId === net.chain.id;
  const injectedConnector = connectors.find((c) => c.id === "injected") ?? connectors[0];

  // The app follows the wallet: if the user switches chains in their wallet,
  // select the matching network here instead of fighting it.
  useEffect(() => {
    if (!isConnected || chainId === undefined) return;
    if (chainId === aevumTestnet.id && networkId !== "aevum") setNetworkId("aevum");
    if (chainId === aevumFork.id && networkId !== "fork") setNetworkId("fork");
  }, [chainId, isConnected, networkId, setNetworkId]);

  const native = useBalance({
    address,
    chainId: net.chain.id,
    query: { enabled: onChain, refetchInterval: 10_000 },
  });

  const tusd8 = useReadContract({
    address: TUSD8_ADDRESS,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain, refetchInterval: 10_000 },
  });

  return (
    <header className="header">
      <a className="brand" href="/">
        <img src="/logo.svg" alt="Quarries" className="brand-logo" />
        <span>
          <strong>Quarries</strong>
          <span className="brand-sub">QDay Agent Marketplace</span>
        </span>
      </a>

      <div className="header-right">
        <div className="network-switch" role="group" aria-label="Network">
          {(Object.keys(NETWORKS) as NetworkId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={networkId === id ? "active" : ""}
              onClick={() => setNetworkId(id)}
            >
              {NETWORKS[id].label}
            </button>
          ))}
        </div>

        {isConnected && !onChain && <SwitchToNetworkButton target={networkId} />}

        {isConnected && address ? (
          <div className="wallet">
            <span className="mono">{shortAddress(address)}</span>
            <span className="balances" title="tUSD8 / tQDAY balances on the selected network">
              {formatTusd8(tusd8.data)} · {formatTqday(native.data?.value)}
            </span>
            <button type="button" className="btn small ghost" onClick={() => disconnect()}>
              Disconnect
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={isPending || !injectedConnector}
            onClick={() => injectedConnector && connect({ connector: injectedConnector })}
          >
            {isPending ? "Connecting…" : "Connect wallet"}
          </button>
        )}
      </div>
    </header>
  );
}
