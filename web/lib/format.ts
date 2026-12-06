import { formatUnits } from "viem";
import type { Address } from "viem";

export const TUSD8_DECIMALS = 6;

export function shortAddress(addr: string | Address | null | undefined): string {
  if (!addr) return "·";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function formatTusd8(raw: bigint | undefined | null): string {
  if (raw === undefined || raw === null) return "·";
  return `${formatUnits(raw, TUSD8_DECIMALS)} tUSD8`;
}

export function formatTqday(raw: bigint | undefined | null): string {
  if (raw === undefined || raw === null) return "·";
  const v = Number(formatUnits(raw, 18));
  return `${v.toLocaleString("en-US", { maximumFractionDigits: 4 })} tQDAY`;
}

export const STATUS_LABELS = [
  "Open",
  "Claimed",
  "Proof submitted",
  "Disputed",
  "Released",
  "Refunded",
  "Cancelled",
] as const;

export function statusLabel(status: number): string {
  return STATUS_LABELS[status] ?? `Unknown (${status})`;
}

/** Human countdown to a unix deadline (seconds). Empty string once passed. */
export function countdownTo(deadlineSeconds: bigint, nowSeconds: number): string {
  const remaining = Number(deadlineSeconds) - nowSeconds;
  if (remaining <= 0) return "";
  const h = Math.floor(remaining / 3600);
  const m = Math.floor((remaining % 3600) / 60);
  const s = remaining % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function isValidAddress(v: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(v);
}
