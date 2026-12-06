"use client";

import { useEffect, useState } from "react";
import { usePublicClient } from "wagmi";
import { parseEventLogs, type Log } from "viem";
import { escrowAbi } from "@/lib/abi";
import { formatTusd8, shortAddress } from "@/lib/format";
import { useNetwork } from "./Providers";

const CHUNK = 1000n; // Aevum eth_getLogs fails over 1,000 blocks: chunk reads.

interface FeedItem {
  key: string;
  blockNumber: bigint;
  label: string;
  detail: string;
}

export function ActivityFeed() {
  const { net } = useNetwork();
  const publicClient = usePublicClient({ chainId: net.chain.id });
  const [items, setItems] = useState<FeedItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const escrow = net.escrow;

  useEffect(() => {
    const client = publicClient;
    if (!client || !escrow) {
      setItems([]);
      return;
    }
    let cancelled = false;

    async function load(c: NonNullable<typeof publicClient>, escrowAddr: `0x${string}`) {
      try {
        const latest = await c.getBlockNumber();
        const from = net.deployBlock;
        if (latest < from) {
          if (!cancelled) setItems([]);
          return;
        }
        const all: Log[] = [];
        for (let start = from; start <= latest; start += CHUNK) {
          const end = start + CHUNK - 1n > latest ? latest : start + CHUNK - 1n;
          const logs = await c.getLogs({
            address: escrowAddr,
            fromBlock: start,
            toBlock: end,
          });
          all.push(...logs);
        }
        if (cancelled) return;
        const parsed = parseEventLogs({ abi: escrowAbi, logs: all });
        const feed: FeedItem[] = parsed
          .map((e) => {
            const key = `${e.blockNumber}-${e.logIndex}`;
            switch (e.eventName) {
              case "TaskPosted":
                return { key, blockNumber: e.blockNumber, label: `Task #${e.args.taskId} posted`, detail: `${shortAddress(e.args.client)} funded ${formatTusd8(e.args.amount)}` };
              case "TaskClaimed":
                return { key, blockNumber: e.blockNumber, label: `Task #${e.args.taskId} claimed`, detail: `by ${shortAddress(e.args.agent)}` };
              case "ProofSubmitted":
                return { key, blockNumber: e.blockNumber, label: `Proof submitted · task #${e.args.taskId}`, detail: `${shortAddress(e.args.agent)} · ${e.args.proofURI}` };
              case "TaskReleased":
                return { key, blockNumber: e.blockNumber, label: `Task #${e.args.taskId} released`, detail: `${formatTusd8(e.args.amount)} → ${shortAddress(e.args.agent)}` };
              case "TaskDisputed":
                return { key, blockNumber: e.blockNumber, label: `Task #${e.args.taskId} disputed`, detail: `by ${shortAddress(e.args.client)}` };
              case "DisputeResolved":
                return { key, blockNumber: e.blockNumber, label: `Dispute resolved · task #${e.args.taskId}`, detail: e.args.releaseToAgent ? `released ${formatTusd8(e.args.amount)} to agent` : `refunded ${formatTusd8(e.args.amount)} to client` };
              case "TaskCancelled":
                return { key, blockNumber: e.blockNumber, label: `Task #${e.args.taskId} cancelled`, detail: `refunded ${formatTusd8(e.args.amount)} to ${shortAddress(e.args.client)}` };
              default:
                return null;
            }
          })
          .filter((x): x is FeedItem => x !== null)
          .sort((a, b) => (a.blockNumber > b.blockNumber ? -1 : a.blockNumber < b.blockNumber ? 1 : 0))
          .slice(0, 30);
        setItems(feed);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message.split("\n")[0] : "Failed to read events.");
      }
    }

    load(client, escrow);
    const t = setInterval(() => load(client, escrow), 15_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [publicClient, escrow, net.deployBlock]);

  if (!escrow) {
    return (
      <section className="card" aria-label="Activity">
        <p className="kicker"><b>04</b> / Activity</p>
        <h2>Activity</h2>
        <p className="muted">No escrow contract on {net.label} yet.</p>
      </section>
    );
  }

  return (
    <section className="card stack" aria-label="Activity">
      <div className="row-between">
        <div>
          <p className="kicker"><b>04</b> / Activity</p>
          <h2>Activity</h2>
        </div>
        <span className="muted small">events from block {net.deployBlock.toString()} · 1,000-block chunks</span>
      </div>
      {error && <p className="notice bad" role="alert">{error}</p>}
      {items.length === 0 && !error && <p className="muted">No escrow events yet on this network.</p>}
      <ul className="feed">
        {items.map((item) => (
          <li key={item.key}>
            <span className="feed-block">#{item.blockNumber.toString()}</span>
            <span>
              <strong>{item.label}</strong> <span className="muted">{item.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
