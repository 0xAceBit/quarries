// Shared helpers for the Quarries off-chain research agents.
// Research only: no trading, no real money, public market data only.
// Chain access goes through the `cast` CLI (Foundry) as a subprocess.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Matches EXACTLY: [research:polymarket slug=<slug>]
//                or [research:kalshi ticker=<ticker>]
export const RESEARCH_MARKER_RE =
  /\[research:(polymarket|kalshi)\s+(slug|ticker)=([^\]\s]+)\]/;

// TaskStatus enum from AgentEscrow.sol, in order.
export const TASK_STATUS = [
  "Open",
  "Claimed",
  "ProofSubmitted",
  "Disputed",
  "Released",
  "Refunded",
  "Cancelled",
];

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

/** Fetch JSON with a timeout and clear, actionable errors. */
export async function fetchJson(url, { timeoutMs = 20000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`fetch timed out after ${timeoutMs}ms: ${url}`);
    }
    throw new Error(`fetch failed for ${url}: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
  }
  try {
    return await res.json();
  } catch (err) {
    throw new Error(`invalid JSON from ${url}: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// cast CLI
// ---------------------------------------------------------------------------

function findCast() {
  if (process.env.CAST_BIN) return process.env.CAST_BIN;
  const which = spawnSync("which", ["cast"], { encoding: "utf8" });
  if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  // Foundry's default install location.
  return join(process.env.HOME || "", ".foundry", "bin", "cast");
}

/**
 * Run `cast` with the given args. Returns trimmed stdout.
 * Throws with the command's stderr on any non-zero exit.
 */
export function runCast(args, { timeoutMs = 120000 } = {}) {
  const cast = findCast();
  const result = spawnSync(cast, args, { encoding: "utf8", timeout: timeoutMs });
  if (result.error) {
    throw new Error(`failed to run cast (${cast}): ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "").trim();
    throw new Error(`cast ${args.join(" ")} failed (exit ${result.status}): ${detail}`);
  }
  return (result.stdout || "").trim();
}

// ---------------------------------------------------------------------------
// cast call output parsing
// ---------------------------------------------------------------------------

// Split a comma-separated list, respecting double-quoted strings and
// nested parens/brackets. Used for cast's tuple output:
//   (0, 0x7099..., 0x0000..., 10000000, "description", 0, 123, "", 0, 120)
function splitTopLevel(s) {
  const parts = [];
  let cur = "";
  let inStr = false;
  let escaped = false;
  let depth = 0;
  for (const ch of s) {
    if (inStr) {
      cur += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      cur += ch;
      continue;
    }
    if (ch === "(" || ch === "[") depth += 1;
    if (ch === ")" || ch === "]") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim() !== "") parts.push(cur.trim());
  return parts;
}

function parseScalar(text) {
  const t = text.trim();
  if (t.startsWith('"') && t.endsWith('"')) {
    try {
      return JSON.parse(t);
    } catch {
      return t.slice(1, -1);
    }
  }
  return t;
}

/**
 * Parse cast's printed form of a tuple return value into an array of
 * values (strings stay strings, everything else stays its printed form).
 * Handles both the parenthesised one-line form and a one-value-per-line
 * fallback.
 */
export function parseCastTuple(text) {
  const trimmed = (text || "").trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
    return splitTopLevel(trimmed.slice(1, -1)).map(parseScalar);
  }
  const lines = trimmed
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length > 1) return lines.map(parseScalar);
  return splitTopLevel(trimmed).map(parseScalar);
}

// ---------------------------------------------------------------------------
// Escrow reads
// ---------------------------------------------------------------------------

const GET_TASK_SIG =
  // NOTE: getTask returns a single Task struct, so the return type must be
  // written as one tuple: ((uint256,...)). The flat form decodes as a
  // buffer overrun on this cast version.
  "getTask(uint256)((uint256,address,address,uint256,string,uint8,uint256,string,uint256,uint256))";

/**
 * Read one task from the AgentEscrow contract.
 * Returns { id, client, agent, amount, description, status, createdAt,
 * proofURI, disputeDeadline, disputeWindowSeconds }.
 * `amount` is kept as a string (uint256); counts/timestamps are Numbers.
 */
export function readTask(escrow, rpcUrl, taskId) {
  const out = runCast([
    "call",
    escrow,
    GET_TASK_SIG,
    String(taskId),
    "--rpc-url",
    rpcUrl,
  ]);
  const v = parseCastTuple(out);
  if (v.length !== 10) {
    throw new Error(`unexpected getTask output for task ${taskId}: ${out}`);
  }
  return {
    id: Number(v[0]),
    client: v[1],
    agent: v[2],
    amount: String(v[3]),
    description: v[4],
    status: Number(v[5]),
    createdAt: Number(v[6]),
    proofURI: v[7],
    disputeDeadline: Number(v[8]),
    disputeWindowSeconds: Number(v[9]),
  };
}

// ---------------------------------------------------------------------------
// Task description markers
// ---------------------------------------------------------------------------

/**
 * Parse a research marker out of a task description.
 * Returns { platform: "polymarket"|"kalshi", field: "slug"|"ticker",
 * value } or null when the description carries no marker.
 */
export function parseResearchMarker(description) {
  if (typeof description !== "string") return null;
  const m = description.match(RESEARCH_MARKER_RE);
  if (!m) return null;
  return { platform: m[1], field: m[2], value: m[3] };
}

// ---------------------------------------------------------------------------
// Briefs
// ---------------------------------------------------------------------------

/** Directory this module lives in (agents/). */
export function agentsDir() {
  return dirname(fileURLToPath(import.meta.url));
}

/** The briefs directory (agents/briefs/). */
export function briefsDir() {
  return join(agentsDir(), "briefs");
}

/** Write a markdown brief, creating the directory if needed. Returns the full path. */
export function writeBrief(dir, filename, markdown) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, filename);
  writeFileSync(path, markdown, "utf8");
  return path;
}

// ---------------------------------------------------------------------------
// Number formatting (display only; never invents values)
// ---------------------------------------------------------------------------

/** Format a number as US dollars, or null when the value is missing. */
export function formatUsd(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return `$${n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Format a 0-1 price as an implied percent with one decimal, or null. */
export function formatImpliedPct(price) {
  if (price === null || price === undefined || price === "") return null;
  const n = Number(price);
  if (!Number.isFinite(n)) return null;
  return `${(n * 100).toFixed(1)}%`;
}

/** Render a value or a plain "not reported" note when it is unavailable. */
export function orUnavailable(value) {
  return value === null || value === undefined
    ? "Not reported by the API"
    : String(value);
}
