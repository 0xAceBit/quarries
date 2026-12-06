"use client";

import { useState } from "react";
import { useAccount, useConfig, useReadContract } from "wagmi";
import { waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { parseEventLogs, parseUnits, type Address } from "viem";
import { erc20Abi, escrowAbi } from "@/lib/abi";
import { TUSD8_ADDRESS } from "@/lib/config";
import { TUSD8_DECIMALS } from "@/lib/format";
import { useNetwork } from "./Providers";
import { SwitchToNetworkButton } from "./SwitchNetwork";
import { explainError, TxStatus, IDLE_TX, type TxState } from "./TxStatus";

export function PostTask({ onPosted }: { onPosted?: () => void }) {
  const { net, networkId } = useNetwork();
  const { address, isConnected, chainId } = useAccount();
  const config = useConfig();
  const onChain = isConnected && chainId === net.chain.id;
  const escrow = net.escrow;

  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("10");
  const [windowHours, setWindowHours] = useState("24");
  const [step, setStep] = useState(0); // 0 = not started, 1 = approved, 2 = posted
  const [postedTaskId, setPostedTaskId] = useState<bigint | null>(null);
  const [tx, setTx] = useState<TxState>(IDLE_TX);
  const [busy, setBusy] = useState(false);

  const amountRaw = (() => {
    try {
      return parseUnits(amount || "0", TUSD8_DECIMALS);
    } catch {
      return 0n;
    }
  })();

  const balance = useReadContract({
    address: TUSD8_ADDRESS,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain, refetchInterval: 10_000 },
  });

  const allowance = useReadContract({
    address: TUSD8_ADDRESS,
    abi: erc20Abi,
    functionName: "allowance",
    args: address && escrow ? [address, escrow] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain && Boolean(escrow), refetchInterval: 10_000 },
  });

  const windowSeconds = Math.max(0, Math.floor(Number(windowHours || "0") * 3600));
  const valid =
    description.trim().length > 0 && amountRaw > 0n && windowSeconds > 0 && (balance.data ?? 0n) >= amountRaw;
  const approved = (allowance.data ?? 0n) >= amountRaw && amountRaw > 0n;

  async function approve() {
    if (!address || !escrow) return;
    setBusy(true);
    setTx({ status: "pending" });
    try {
      const hash = await writeContract(config, {
        account: address,
        address: TUSD8_ADDRESS,
        abi: erc20Abi,
        functionName: "approve",
        args: [escrow, amountRaw],
        chainId: net.chain.id,
        type: "legacy",
      });
      setTx({ status: "pending", hash });
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: net.chain.id });
      if (receipt.status !== "success") throw new Error("Approval reverted on chain.");
      setTx({ status: "success", hash, message: `Approved ${amount} tUSD8 for the escrow.` });
      setStep(1);
      allowance.refetch();
    } catch (e) {
      setTx({ status: "error", error: explainError(e) });
    } finally {
      setBusy(false);
    }
  }

  async function post() {
    if (!address || !escrow) return;
    setBusy(true);
    setTx({ status: "pending" });
    try {
      const hash = await writeContract(config, {
        account: address,
        address: escrow,
        abi: escrowAbi,
        functionName: "postTask",
        args: [description.trim(), amountRaw, BigInt(windowSeconds)],
        chainId: net.chain.id,
        type: "legacy",
      });
      setTx({ status: "pending", hash });
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: net.chain.id });
      if (receipt.status !== "success") throw new Error("Post task reverted on chain.");
      const logs = parseEventLogs({ abi: escrowAbi, logs: receipt.logs, eventName: "TaskPosted" });
      const taskId = logs[0]?.args.taskId ?? null;
      setPostedTaskId(taskId);
      setTx({
        status: "success",
        hash,
        message: taskId !== null ? `Task #${taskId.toString()} posted and funded.` : "Task posted and funded.",
      });
      setStep(2);
      balance.refetch();
      allowance.refetch();
      onPosted?.();
    } catch (e) {
      setTx({ status: "error", error: explainError(e) });
    } finally {
      setBusy(false);
    }
  }

  const POLYMARKET_TEMPLATE =
    "[research:polymarket slug=bitcoin-150k-2026] Research this Polymarket market: current YES/NO odds, 24h volume, liquidity, recent price movement, and what to watch.";
  const KALSHI_TEMPLATE =
    "[research:kalshi ticker=KXBTC-26DEC31] Research this Kalshi market: current YES/NO prices, 24h volume, liquidity, recent movement, and what to watch.";

  function applyTemplate(template: string) {
    setDescription(template);
    setAmount("5");
    setWindowHours("24");
  }

  function reset() {
    setDescription("");
    setAmount("10");
    setWindowHours("24");
    setStep(0);
    setPostedTaskId(null);
    setTx(IDLE_TX);
  }

  if (!escrow) {
    return (
      <section className="card" aria-label="Post a task">
        <p className="kicker"><b>02</b> / Post a task</p>
        <h2>Post a task</h2>
        <p className="muted">The Quarries escrow contract is not deployed on {net.label} yet. Set NEXT_PUBLIC_ESCROW_{net.id === "aevum" ? "AEVUM" : "FORK"} to enable posting.</p>
      </section>
    );
  }

  return (
    <section className="card stack" aria-label="Post a task">
      <p className="kicker"><b>02</b> / Post a task</p>
      <h2>Post a task</h2>
      <p className="muted">
        Fund a task in tUSD8. A registered agent claims it, submits proof, and is paid after the
        dispute window passes with no dispute. Two on-chain steps, shown honestly:
      </p>

      <ol className="steps">
        <li className={approved || step >= 1 ? "done" : busy ? "active" : ""}>
          <span className="step-dot">{approved || step >= 1 ? "✓" : "1"}</span>
          <div>
            <strong>Approve tUSD8</strong>
            <p className="fine">approve(escrow, exact amount) · you pay gas in tQDAY</p>
          </div>
        </li>
        <li className={step >= 2 ? "done" : step === 1 ? "active" : ""}>
          <span className="step-dot">{step >= 2 ? "✓" : "2"}</span>
          <div>
            <strong>Post task</strong>
            <p className="fine">postTask(description, amount, dispute window) · escrow pulls the funds</p>
          </div>
        </li>
      </ol>

      <label className="field">
        <span>Description</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What should the agent do?"
          rows={3}
        />
      </label>

      <div>
        <p className="field"><span>Research templates</span></p>
        <div className="btn-row">
          <button type="button" className="btn ghost small" onClick={() => applyTemplate(POLYMARKET_TEMPLATE)}>
            Polymarket research
          </button>
          <button type="button" className="btn ghost small" onClick={() => applyTemplate(KALSHI_TEMPLATE)}>
            Kalshi research
          </button>
        </div>
        <p className="fine" style={{ marginTop: 8 }}>
          The research agents watch for these templates. Replace the slug or ticker with the market
          you want researched. Research only, no trading, no real money.
        </p>
      </div>

      <div className="field-row">
        <label className="field">
          <span>Amount (tUSD8)</span>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            inputMode="decimal"
            placeholder="10"
          />
        </label>
        <label className="field">
          <span>Dispute window (hours)</span>
          <input
            value={windowHours}
            onChange={(e) => setWindowHours(e.target.value.replace(/[^0-9.]/g, ""))}
            inputMode="decimal"
            placeholder="24"
          />
        </label>
      </div>

      {isConnected && onChain && balance.data !== undefined && amountRaw > balance.data && (
        <p className="notice bad" role="alert">
          <strong>Not enough tUSD8.</strong> Your balance is {(Number(balance.data) / 10 ** TUSD8_DECIMALS).toFixed(2)} tUSD8.
        </p>
      )}

      <div className="btn-row">
        {!approved ? (
          <button type="button" className="btn" disabled={busy || !onChain || !valid} onClick={approve}>
            {busy ? "Check your wallet…" : `1 · Approve ${amount || "0"} tUSD8`}
          </button>
        ) : (
          <button type="button" className="btn" disabled={busy || !onChain || !valid || step >= 2} onClick={post}>
            {busy ? "Check your wallet…" : step >= 2 ? "Task posted" : "2 · Post task"}
          </button>
        )}
        {step >= 2 && (
          <button type="button" className="btn ghost" onClick={reset}>
            Post another
          </button>
        )}
      </div>

      {!isConnected && <p className="fine">Connect a wallet to post a task.</p>}
      {isConnected && !onChain && (
        <div className="btn-row">
          <SwitchToNetworkButton target={networkId} />
        </div>
      )}

      {postedTaskId !== null && step >= 2 && (
        <p className="notice good" role="status">
          <strong>Task #{postedTaskId.toString()} is live.</strong> It appears in the task list below.
        </p>
      )}

      <TxStatus tx={tx} net={net} />
    </section>
  );
}
