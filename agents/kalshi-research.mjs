// Kalshi research agent (research only, no trading, no real money).
// Public data only, no auth: Kalshi Trade API v2.
//   GET https://api.elections.kalshi.com/trade-api/v2/markets/<ticker>
//
// Price note: the live API returns prices as decimal-dollar strings
// (yes_bid_dollars, yes_ask_dollars, last_price_dollars, e.g. "0.0500").
// Older docs describe integer-cent fields (yes_bid, yes_ask, last_price).
// This module accepts both and always presents prices in cents and as a
// percent (1 cent = 1% implied, since a Kalshi contract pays out $1).
import { fetchJson, formatUsd, orUnavailable } from "./common.mjs";

const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2/markets";

// Convert one price field to integer cents, or null when missing.
// Prefers an integer-cent field; falls back to a decimal-dollar field.
function priceCents(market, centField, dollarField) {
  const cent = market[centField];
  if (cent !== null && cent !== undefined && cent !== "") {
    const n = Number(cent);
    if (Number.isFinite(n)) return Math.round(n);
  }
  const dollars = market[dollarField];
  if (dollars !== null && dollars !== undefined && dollars !== "") {
    const n = Number(dollars);
    if (Number.isFinite(n)) return Math.round(n * 100);
  }
  return null;
}

// Volume / open interest: prefer the `_fp` dollar-float fields; fall back
// to the legacy integer fields (reported as-is, units as given by the API).
function moneyField(market, fpField, legacyField) {
  const fp = market[fpField];
  if (fp !== null && fp !== undefined && fp !== "") {
    const n = Number(fp);
    if (Number.isFinite(n)) return formatUsd(n);
  }
  const legacy = market[legacyField];
  if (legacy !== null && legacy !== undefined && legacy !== "") {
    const n = Number(legacy);
    if (Number.isFinite(n)) return String(n);
  }
  return null;
}

function centsLine(label, cents) {
  if (cents === null) return `- ${label}: not reported by the API`;
  return `- ${label}: ${cents} cents (${cents}% implied)`;
}

// Multivariate (multi-leg / cross-category) markets bundle many legs into
// one title, e.g. "yes Minnesota, yes Cincinnati, ...". They are not
// single-question binary markets, so the research agent skips them.
export function isMultivariate(market) {
  const ticker = market.ticker || "";
  if (/MVECROSSCATEGORY/i.test(ticker)) return true;
  if (market.mve_collection_ticker) return true;
  if (market.market_type && market.market_type !== "binary") return true;
  const title = market.title || "";
  const legs = (title.match(/\b(yes|no)\s+\S/gi) || []).length;
  if (legs >= 3) return true;
  return false;
}

function firstSentences(text, maxLen = 500) {
  if (!text) return null;
  const flat = String(text).replace(/\s+/g, " ").trim();
  if (!flat) return null;
  const sentences = flat.match(/[^.!?]+[.!?]/g) || [flat];
  let out = sentences.slice(0, 2).join(" ").trim();
  if (out.length > maxLen) out = `${out.slice(0, maxLen).trimEnd()}...`;
  return out;
}

function buildBrief(market) {
  const ticker = market.ticker || "unknown-ticker";
  const title = market.title || "Unknown market";
  const fetchedAt = new Date().toISOString();
  const sourceUrl = `${KALSHI_BASE}/${encodeURIComponent(ticker)}`;

  const yesBid = priceCents(market, "yes_bid", "yes_bid_dollars");
  const yesAsk = priceCents(market, "yes_ask", "yes_ask_dollars");
  const last = priceCents(market, "last_price", "last_price_dollars");
  const noBid = priceCents(market, "no_bid", "no_bid_dollars");
  const noAsk = priceCents(market, "no_ask", "no_ask_dollars");

  const volume24h = moneyField(market, "volume_24h_fp", "volume24h");
  const volume = moneyField(market, "volume_fp", "volume");
  const openInterest = moneyField(market, "open_interest_fp", "open_interest");

  // Order-book depth as a liquidity proxy, when the API reports it.
  const bidSize = market.yes_bid_size_fp ?? market.yes_bid_size ?? null;
  const askSize = market.yes_ask_size_fp ?? market.yes_ask_size ?? null;
  let liquidity = null;
  if (bidSize !== null && bidSize !== "" && askSize !== null && askSize !== "") {
    const b = Number(bidSize);
    const a = Number(askSize);
    if (Number.isFinite(b) && Number.isFinite(a)) {
      liquidity = `YES bid size ${formatUsd(b)}, YES ask size ${formatUsd(a)} (order-book depth)`;
    }
  }

  const closeTime = market.close_time || null;
  const expectedExpiration = market.expected_expiration_time || null;
  const status = market.status || "Status not reported by the API";
  const rules = market.rules_primary || null;

  const watch = [];
  const criteria = firstSentences(rules);
  if (criteria) watch.push(`- Resolves Yes if: ${criteria}`);
  if (closeTime) {
    watch.push(`- Market closes ${closeTime}; odds usually move fastest near the close.`);
  }
  if (market.can_close_early) {
    watch.push("- This market can close early if the payout condition occurs before the close time.");
  }
  if (last !== null) {
    watch.push(
      `- Last YES price is ${last} cents (${last}% implied); a move in the YES price is the signal to re-check, not any single headline.`,
    );
  }
  if (watch.length === 0) {
    watch.push("- No resolution details were reported by the API for this market.");
  }

  return `# Research brief: ${title}

- **Source:** Kalshi Trade API v2 — ${sourceUrl}
- **Market ticker:** \`${ticker}\`
- **Fetched at:** ${fetchedAt}
- **Status:** ${status}

## Market

**Title:** ${title}

## Current YES price

${centsLine("YES bid", yesBid)}
${centsLine("YES ask", yesAsk)}
${centsLine("YES last", last)}

NO side, for reference:

${centsLine("NO bid", noBid)}
${centsLine("NO ask", noAsk)}

## Volume, liquidity and open interest

- 24h volume: ${orUnavailable(volume24h)}
- Total volume: ${orUnavailable(volume)}
- Liquidity: ${orUnavailable(liquidity)}
- Open interest: ${orUnavailable(openInterest)}

## Timing

- Close time: ${orUnavailable(closeTime)}
- Expected expiration: ${orUnavailable(expectedExpiration)}

## What to watch

${watch.join("\n")}

${
  rules
    ? `## Resolution criteria (from the market rules)\n\n${rules.trim()}\n`
    : "## Resolution criteria\n\nNot reported by the API for this market.\n"
}
---
*Research only. Prices are public market data from Kalshi at fetch time; they are not investment advice and no trade was placed.*
`;
}

/**
 * Fetch a Kalshi market by ticker and build a markdown research brief.
 * Throws on multivariate markets and on markets the API does not return.
 * Returns { briefMarkdown, market }.
 */
export async function researchKalshi(ticker) {
  if (!ticker || typeof ticker !== "string") {
    throw new Error("researchKalshi: a market ticker is required");
  }
  const data = await fetchJson(
    `${KALSHI_BASE}/${encodeURIComponent(ticker)}`,
  );
  const market = data && data.market ? data.market : null;
  if (!market) {
    throw new Error(`Kalshi: no market found for ticker "${ticker}"`);
  }
  if (isMultivariate(market)) {
    throw new Error(
      `Kalshi: market "${ticker}" is multivariate (multi-leg), skipping`,
    );
  }
  return { briefMarkdown: buildBrief(market), market };
}

// CLI: node kalshi-research.mjs <ticker>
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const ticker = process.argv[2];
  if (!ticker) {
    console.error("Usage: node kalshi-research.mjs <ticker>");
    process.exit(2);
  }
  researchKalshi(ticker)
    .then(({ briefMarkdown }) => process.stdout.write(briefMarkdown))
    .catch((err) => {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    });
}
