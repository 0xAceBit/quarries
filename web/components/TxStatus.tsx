"use client";

import type { Hash } from "viem";
import { txUrl, type NetworkConfig } from "@/lib/config";

export interface TxState {
  status: "idle" | "pending" | "success" | "error";
  hash?: Hash | null;
  error?: string | null;
  message?: string | null;
}

export const IDLE_TX: TxState = { status: "idle" };

export function TxStatus({ tx, net }: { tx: TxState; net: NetworkConfig }) {
  if (tx.status === "idle") return null;
  if (tx.status === "pending") {
    return (
      <p className="notice" role="status">
        Transaction submitted{tx.hash ? <>: <span className="mono">{tx.hash}</span></> : "…"} Waiting for confirmation…
      </p>
    );
  }
  if (tx.status === "error") {
    return (
      <p className="notice bad" role="alert">
        <strong>Transaction failed.</strong> {tx.error ?? "See your wallet for details."}
      </p>
    );
  }
  const url = tx.hash ? txUrl(net, tx.hash) : null;
  return (
    <p className="notice good" role="status">
      <strong>{tx.message ?? "Confirmed."}</strong>{" "}
      {tx.hash && (
        <>
          {url ? (
            <a href={url} target="_blank" rel="noreferrer">
              View on explorer
            </a>
          ) : (
            <span className="mono">tx {tx.hash}</span>
          )}
        </>
      )}
    </p>
  );
}

/** Turn a wagmi/viem error into a short, human-readable line. */
export function explainError(e: unknown): string {
  if (e instanceof Error) {
    const msg = e.message;
    // viem wraps reverts; surface the revert reason when present.
    const revert = msg.match(/reverted with the following reason:\n([^\n]+)/);
    if (revert) return revert[1];
    const short = msg.split("\n")[0];
    return short.length > 200 ? `${short.slice(0, 200)}…` : short;
  }
  return "Unknown error";
}
