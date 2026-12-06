"use client";

import { useEffect, useMemo, useState } from "react";
import { useAccount, useConfig, useReadContract, useReadContracts } from "wagmi";
import { waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { zeroAddress, type Address } from "viem";
import { escrowAbi, registryAbi } from "@/lib/abi";
import { countdownTo, formatTusd8, shortAddress, statusLabel } from "@/lib/format";
import { useNetwork } from "./Providers";
import { explainError, TxStatus, type TxState } from "./TxStatus";

interface TaskRow {
  id: bigint;
  client: Address;
  agent: Address;
  amount: bigint;
  description: string;
  status: number;
  createdAt: bigint;
  proofURI: string;
  disputeDeadline: bigint;
  disputeWindowSeconds: bigint;
}

function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function TaskList({ refreshKey }: { refreshKey: number }) {
  const { net } = useNetwork();
  const { address, isConnected, chainId } = useAccount();
  const config = useConfig();
  const onChain = isConnected && chainId === net.chain.id;
  const escrow = net.escrow;
  const registry = net.registry;
  const now = useNow();

  const [proofInputs, setProofInputs] = useState<Record<string, string>>({});
  const [txByTask, setTxByTask] = useState<Record<string, TxState>>({});
  const [busyTask, setBusyTask] = useState<number | null>(null);

  const count = useReadContract({
    address: escrow ?? undefined,
    abi: escrowAbi,
    functionName: "taskCount",
    chainId: net.chain.id,
    query: { enabled: Boolean(escrow), refetchInterval: 10_000 },
  });

  const taskCount = count.data ? Number(count.data) : 0;

  const tasksQuery = useReadContracts({
    contracts: Array.from({ length: taskCount }, (_, i) => ({
      address: escrow as Address,
      abi: escrowAbi,
      functionName: "getTask",
      args: [BigInt(i)],
      chainId: net.chain.id,
    })),
    query: { enabled: Boolean(escrow) && taskCount > 0, refetchInterval: 10_000 },
  });

  const myAgent = useReadContract({
    address: registry ?? undefined,
    abi: registryAbi,
    functionName: "resolveAgent",
    args: address ? [address] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain && Boolean(registry), refetchInterval: 10_000 },
  });
  const myAgentAddr = myAgent.data && myAgent.data !== zeroAddress ? (myAgent.data as Address) : null;

  const myActive = useReadContract({
    address: registry ?? undefined,
    abi: registryAbi,
    functionName: "isActiveAgent",
    args: myAgentAddr ? [myAgentAddr] : undefined,
    chainId: net.chain.id,
    query: { enabled: Boolean(myAgentAddr), refetchInterval: 10_000 },
  });

  useEffect(() => {
    count.refetch();
    tasksQuery.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const tasks: TaskRow[] = useMemo(() => {
    if (!tasksQuery.data) return [];
    return tasksQuery.data
      .map((r) => {
        if (r.status !== "success" || !r.result) return null;
        const t = r.result as unknown as {
          id: bigint;
          client: Address;
          agent: Address;
          amount: bigint;
          description: string;
          status: number;
          createdAt: bigint;
          proofURI: string;
          disputeDeadline: bigint;
          disputeWindowSeconds: bigint;
        };
        return {
          id: t.id,
          client: t.client,
          agent: t.agent,
          amount: t.amount,
          description: t.description,
          status: t.status,
          createdAt: t.createdAt,
          proofURI: t.proofURI,
          disputeDeadline: t.disputeDeadline,
          disputeWindowSeconds: t.disputeWindowSeconds,
        } satisfies TaskRow;
      })
      .filter((t): t is TaskRow => t !== null)
      .sort((a, b) => Number(b.id - a.id));
  }, [tasksQuery.data]);

  async function act(
    taskId: bigint,
    fn: (addr: Address) => Promise<`0x${string}`>,
    message: string
  ) {
    if (!address || !escrow) return;
    const key = taskId.toString();
    setBusyTask(Number(taskId));
    setTxByTask((m) => ({ ...m, [key]: { status: "pending" } }));
    try {
      const hash = await fn(address);
      setTxByTask((m) => ({ ...m, [key]: { status: "pending", hash } }));
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: net.chain.id });
      if (receipt.status !== "success") throw new Error("Transaction reverted on chain.");
      setTxByTask((m) => ({ ...m, [key]: { status: "success", hash, message } }));
      count.refetch();
      tasksQuery.refetch();
    } catch (e) {
      setTxByTask((m) => ({ ...m, [key]: { status: "error", error: explainError(e) } }));
    } finally {
      setBusyTask(null);
    }
  }

  function write(taskId: bigint, functionName: "claimTask" | "releaseTask" | "disputeTask" | "cancelTask", message: string) {
    if (!escrow) return;
    return act(taskId, (addr) =>
      writeContract(config, {
        account: addr,
        address: escrow,
        abi: escrowAbi,
        functionName,
        args: [taskId],
        chainId: net.chain.id,
        type: "legacy",
      }),
      message
    );
  }

  function submitProof(taskId: bigint) {
    const uri = (proofInputs[taskId.toString()] ?? "").trim();
    if (!uri || !escrow) return;
    return act(taskId, (addr) =>
      writeContract(config, {
        account: addr,
        address: escrow,
        abi: escrowAbi,
        functionName: "submitProof",
        args: [taskId, uri],
        chainId: net.chain.id,
        type: "legacy",
      }),
      `Proof submitted for task #${taskId.toString()}.`
    );
  }

  function resolve(taskId: bigint, releaseToAgent: boolean) {
    if (!escrow) return;
    return act(taskId, (addr) =>
      writeContract(config, {
        account: addr,
        address: escrow,
        abi: escrowAbi,
        functionName: "resolveDispute",
        args: [taskId, releaseToAgent],
        chainId: net.chain.id,
        type: "legacy",
      }),
      releaseToAgent
        ? `Dispute resolved: funds released to the agent.`
        : `Dispute resolved: funds refunded to the client.`
    );
  }

  if (!escrow) {
    return (
      <section className="card" aria-label="Tasks">
        <p className="kicker"><b>03</b> / Tasks</p>
        <h2>Tasks</h2>
        <p className="muted">The Quarries escrow contract is not deployed on {net.label} yet.</p>
      </section>
    );
  }

  return (
    <section className="card stack" aria-label="Tasks">
      <div className="row-between">
        <div>
          <p className="kicker"><b>03</b> / Tasks</p>
          <h2>Tasks</h2>
        </div>
        <span className="muted small">
          {taskCount} task{taskCount === 1 ? "" : "s"} · refreshes every 10s
        </span>
      </div>

      {tasks.length === 0 && (
        <p className="muted">
          {taskCount === 0 ? "No tasks posted yet. Post the first one above." : "Loading tasks from chain…"}
        </p>
      )}

      {tasks.map((task) => {
        const isClient = address !== undefined && task.client.toLowerCase() === address.toLowerCase();
        const isAssignedAgent =
          myAgentAddr !== null && task.agent !== zeroAddress && task.agent.toLowerCase() === myAgentAddr.toLowerCase();
        const canClaim = task.status === 0 && myActive.data === true;
        const canProof = task.status === 1 && isAssignedAgent;
        const windowOver = task.status === 2 && now >= Number(task.disputeDeadline);
        const inWindow = task.status === 2 && now < Number(task.disputeDeadline);
        const canRelease = task.status === 2 && windowOver;
        const canDispute = task.status === 2 && isClient && inWindow;
        const canResolve = task.status === 3 && isClient;
        const canCancel = task.status === 0 && isClient;
        const busy = busyTask === Number(task.id);
        const tx = txByTask[task.id.toString()];

        const reasons: string[] = [];
        if (task.status === 0 && !canClaim && !canCancel) {
          if (!isConnected) reasons.push("Connect a wallet to claim.");
          else if (!myActive.data) reasons.push("Claim: register as an active agent first.");
          else reasons.push("Claim: only a registered active agent can claim.");
        }
        if (task.status === 1 && !canProof) {
          reasons.push(isConnected ? "Submit proof: only the assigned agent or its session key." : "Connect the assigned agent wallet to submit proof.");
        }
        if (task.status === 2 && inWindow && !isClient) {
          reasons.push(`Dispute window open (${countdownTo(task.disputeDeadline, now)} left); only the client can dispute. Release unlocks when it closes.`);
        }
        if (task.status === 2 && windowOver && !isClient) {
          reasons.push("Dispute window closed. Anyone can release the funds to the agent.");
        }

        return (
          <article key={task.id.toString()} className="task">
            <div className="task-head">
              <span className="task-id">#{task.id.toString()}</span>
              <span className={`status s${task.status}`}>{statusLabel(task.status)}</span>
              <span className="task-amount">{formatTusd8(task.amount)}</span>
            </div>
            <p className="task-desc">{task.description}</p>
            <dl className="kv small">
              <dt>Client</dt>
              <dd className="mono">{shortAddress(task.client)}{isClient ? " (you)" : ""}</dd>
              <dt>Agent</dt>
              <dd className="mono">
                {task.agent === zeroAddress ? "unclaimed" : `${shortAddress(task.agent)}${isAssignedAgent ? " (you)" : ""}`}
              </dd>
              {task.proofURI && (
                <>
                  <dt>Proof</dt>
                  <dd>
                    {/^https?:\/\//.test(task.proofURI) ? (
                      <a href={task.proofURI} target="_blank" rel="noreferrer" className="mono">{task.proofURI}</a>
                    ) : (
                      <span className="mono">{task.proofURI}</span>
                    )}
                  </dd>
                </>
              )}
              {task.status === 2 && (
                <>
                  <dt>Dispute deadline</dt>
                  <dd>
                    {inWindow ? `closes in ${countdownTo(task.disputeDeadline, now)}` : "window closed. Release is unlocked"}
                  </dd>
                </>
              )}
              <dt>Dispute window</dt>
              <dd>{Math.round(Number(task.disputeWindowSeconds) / 3600)}h</dd>
            </dl>

            {reasons.length > 0 && <p className="fine">{reasons.join(" ")}</p>}

            <div className="btn-row wrap">
              {canClaim && (
                <button type="button" className="btn small" disabled={busy || !onChain} onClick={() => write(task.id, "claimTask", `Task #${task.id} claimed.`)}>Claim</button>
              )}
              {canProof && (
                <>
                  <input
                    className="proof-input"
                    value={proofInputs[task.id.toString()] ?? ""}
                    onChange={(e) => setProofInputs((m) => ({ ...m, [task.id.toString()]: e.target.value }))}
                    placeholder="Proof URI (e.g. https://…)"
                  />
                  <button
                    type="button"
                    className="btn small"
                    disabled={busy || !onChain || !(proofInputs[task.id.toString()] ?? "").trim()}
                    onClick={() => submitProof(task.id)}
                  >
                    Submit proof
                  </button>
                </>
              )}
              {canRelease && (
                <button type="button" className="btn small" disabled={busy || !onChain} onClick={() => write(task.id, "releaseTask", `Task #${task.id} released to the agent.`)}>Release to agent</button>
              )}
              {canDispute && (
                <button type="button" className="btn small ghost danger" disabled={busy || !onChain} onClick={() => write(task.id, "disputeTask", `Task #${task.id} disputed.`)}>Dispute</button>
              )}
              {canResolve && (
                <>
                  <button type="button" className="btn small" disabled={busy || !onChain} onClick={() => resolve(task.id, true)}>Release to agent</button>
                  <button type="button" className="btn small ghost danger" disabled={busy || !onChain} onClick={() => resolve(task.id, false)}>Refund me</button>
                </>
              )}
              {canCancel && (
                <button type="button" className="btn small ghost danger" disabled={busy || !onChain} onClick={() => write(task.id, "cancelTask", `Task #${task.id} cancelled and refunded.`)}>Cancel (refund)</button>
              )}
            </div>

            {tx && <TxStatus tx={tx} net={net} />}
          </article>
        );
      })}
    </section>
  );
}
