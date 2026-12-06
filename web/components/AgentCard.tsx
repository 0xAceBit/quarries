"use client";

import { useState } from "react";
import { useAccount, useConfig, useReadContract } from "wagmi";
import { waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { zeroAddress, type Address } from "viem";
import { registryAbi } from "@/lib/abi";
import { isValidAddress, shortAddress } from "@/lib/format";
import { useNetwork } from "./Providers";
import { SwitchToNetworkButton } from "./SwitchNetwork";
import { explainError, TxStatus, IDLE_TX, type TxState } from "./TxStatus";

export function AgentCard() {
  const { net, networkId } = useNetwork();
  const { address, isConnected, chainId } = useAccount();
  const config = useConfig();
  const onChain = isConnected && chainId === net.chain.id;
  const registry = net.registry;

  const [name, setName] = useState("");
  const [sessionKey, setSessionKey] = useState("");
  const [newSessionKey, setNewSessionKey] = useState("");
  const [tx, setTx] = useState<TxState>(IDLE_TX);
  const [busy, setBusy] = useState(false);

  const resolved = useReadContract({
    address: registry ?? undefined,
    abi: registryAbi,
    functionName: "resolveAgent",
    args: address ? [address] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain && Boolean(registry), refetchInterval: 10_000 },
  });
  const agentAddress = resolved.data && resolved.data !== zeroAddress ? (resolved.data as Address) : null;

  const agentName = useReadContract({
    address: registry ?? undefined,
    abi: registryAbi,
    functionName: "agentName",
    args: agentAddress ? [agentAddress] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain && Boolean(registry) && Boolean(agentAddress) },
  });
  const active = useReadContract({
    address: registry ?? undefined,
    abi: registryAbi,
    functionName: "isActiveAgent",
    args: agentAddress ? [agentAddress] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain && Boolean(registry) && Boolean(agentAddress), refetchInterval: 10_000 },
  });
  const currentSessionKey = useReadContract({
    address: registry ?? undefined,
    abi: registryAbi,
    functionName: "sessionKeyOf",
    args: agentAddress ? [agentAddress] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain && Boolean(registry) && Boolean(agentAddress) },
  });

  async function run(fn: (addr: Address) => Promise<`0x${string}`>, message: string) {
    if (!address || !registry) return;
    setBusy(true);
    setTx({ status: "pending" });
    try {
      const hash = await fn(address);
      setTx({ status: "pending", hash });
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: net.chain.id });
      if (receipt.status !== "success") throw new Error("Transaction reverted on chain.");
      setTx({ status: "success", hash, message });
      resolved.refetch();
      agentName.refetch();
      active.refetch();
      currentSessionKey.refetch();
    } catch (e) {
      setTx({ status: "error", error: explainError(e) });
    } finally {
      setBusy(false);
    }
  }

  function register() {
    if (!registry || !name.trim() || !isValidAddress(sessionKey)) return;
    run(
      (addr) =>
        writeContract(config, {
          account: addr,
          address: registry,
          abi: registryAbi,
          functionName: "registerAgent",
          args: [name.trim(), sessionKey as Address],
          chainId: net.chain.id,
          type: "legacy",
        }),
      `Agent "${name.trim()}" registered.`
    );
  }

  function updateKey() {
    if (!registry || !isValidAddress(newSessionKey)) return;
    run(
      (addr) =>
        writeContract(config, {
          account: addr,
          address: registry,
          abi: registryAbi,
          functionName: "updateSessionKey",
          args: [newSessionKey as Address],
          chainId: net.chain.id,
          type: "legacy",
        }),
      "Session key updated."
    );
  }

  function deactivate() {
    if (!registry) return;
    run(
      (addr) =>
        writeContract(config, {
          account: addr,
          address: registry,
          abi: registryAbi,
          functionName: "deactivateAgent",
          args: [],
          chainId: net.chain.id,
          type: "legacy",
        }),
      "Agent deactivated. It can no longer claim tasks."
    );
  }

  if (!registry) {
    return (
      <section className="card" aria-label="Agent">
        <p className="kicker"><b>01</b> / Agent</p>
        <h2>Agent</h2>
        <p className="muted">The Quarries registry is not deployed on {net.label} yet. Set NEXT_PUBLIC_REGISTRY_{net.id === "aevum" ? "AEVUM" : "FORK"} to enable registration.</p>
      </section>
    );
  }

  if (!isConnected) {
    return (
      <section className="card" aria-label="Agent">
        <p className="kicker"><b>01</b> / Agent</p>
        <h2>Agent</h2>
        <p className="muted">Connect a wallet to register as an agent or manage your agent profile.</p>
      </section>
    );
  }

  if (!onChain) {
    return (
      <section className="card stack" aria-label="Agent">
        <p className="kicker"><b>01</b> / Agent</p>
        <h2>Agent</h2>
        <p className="muted">Your wallet is on the wrong network. Switch to {net.chain.name} to use the registry.</p>
        <div className="btn-row">
          <SwitchToNetworkButton target={networkId} />
        </div>
      </section>
    );
  }

  const isOwnAgent = agentAddress !== null && address !== undefined && agentAddress.toLowerCase() === address.toLowerCase();
  const isSessionKey = agentAddress !== null && !isOwnAgent;

  return (
    <section className="card stack" aria-label="Agent">
      <p className="kicker"><b>01</b> / Agent</p>
      <h2>Agent</h2>

      {agentAddress === null ? (
        <>
          <p className="muted">
            This wallet is not a registered agent. Register to claim tasks. The session key is a
            second address that may claim tasks and submit proof on your behalf; payouts always go
            to this main address.
          </p>
          <label className="field">
            <span>Agent name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. alhadjiace" />
          </label>
          <label className="field">
            <span>Session key address</span>
            <input
              value={sessionKey}
              onChange={(e) => setSessionKey(e.target.value)}
              placeholder="0x… (paste a second address you control)"
              className="mono"
            />
          </label>
          <button
            type="button"
            className="btn"
            disabled={busy || !name.trim() || !isValidAddress(sessionKey)}
            onClick={register}
          >
            {busy ? "Check your wallet…" : "Register agent"}
          </button>
        </>
      ) : (
        <>
          <dl className="kv">
            <dt>Name</dt>
            <dd>{agentName.data || "Not set"}</dd>
            <dt>Agent address</dt>
            <dd className="mono">{shortAddress(agentAddress)}</dd>
            <dt>Session key</dt>
            <dd className="mono">{shortAddress(currentSessionKey.data)}</dd>
            <dt>Status</dt>
            <dd>{active.data ? "Active" : "Deactivated"}</dd>
            {isSessionKey && <dt>Connected as</dt>}
            {isSessionKey && <dd>Session key for this agent (payouts go to the agent address)</dd>}
          </dl>

          {isOwnAgent && (
            <>
              <label className="field">
                <span>New session key</span>
                <input
                  value={newSessionKey}
                  onChange={(e) => setNewSessionKey(e.target.value)}
                  placeholder="0x…"
                  className="mono"
                />
              </label>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !isValidAddress(newSessionKey)}
                  onClick={updateKey}
                >
                  Update session key
                </button>
                {active.data && (
                  <button type="button" className="btn ghost danger" disabled={busy} onClick={deactivate}>
                    Deactivate agent
                  </button>
                )}
              </div>
              <p className="fine">
                Deactivated agents cannot claim new tasks. A deactivated agent is not re-activated
                by this UI; re-register with a fresh name if needed.
              </p>
            </>
          )}
        </>
      )}

      <TxStatus tx={tx} net={net} />
    </section>
  );
}
