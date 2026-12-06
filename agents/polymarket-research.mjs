// Polymarket research agent (research only, no trading, no real money).
// Public data only, no auth: Polymarket Gamma API.
//   GET https://gamma-api.polymarket.com/markets?slug=<slug>
//   (falls back to ?search=<slug> when the slug lookup returns empty)
import { fetchJson, formatImpliedPct, formatUsd, orUnavailable } from "./common.mjs";

const GAMMA_BASE = "https://gamma-api.polymarket.com/markets";

function firstSentence(text, maxLen = 400) {
  if (!text) return null;
  const flat = String(text).replace(/\s+/g, " ").trim();
  if (!flat) return null;
  const m = flat.match(/^[^.!?]+[.!?]/);
  const sentence = (m ? m[0] : flat).trim();
  return sentence.length > maxLen
    ? `${sentence.slice(0, maxLen).trimEnd()}...`
    : sentence;
}

function buildBrief(market) {
  const slug = market.slug || "unknown-slug";
  const question = market.question || "Unknown question";
  const fetchedAt = new Date().toISOString();
  const sourceUrl = `${GAMMA_BASE}?slug=${encodeURIComponent(slug)}`;

  // Outcomes and prices come back as JSON-encoded strings, e.g.
  // outcomes: ["Yes","No"], outcomePrices: ["0.033","0.967"]
  let outcomes = [];
  let prices = [];
  try {
    outcomes = JSON.parse(market.outcomes || "[]");
  } catch {
    outcomes = [];
  }
  try {
    prices = JSON.parse(market.outcomePrices || "[]");
  } catch {
    prices = [];
  }
  const priceOf = (name) => {
    const i = outcomes.findIndex(
      (o) => String(o).toLowerCase() === name.toLowerCase(),
    );
    if (i < 0 || prices[i] === undefined) return null;
    const n = Number(prices[i]);
    return Number.isFinite(n) ? n : null;
  };
  const yesPrice = priceOf("Yes");
  const noPrice = priceOf("No");

  const oddsLines =
    outcomes.length > 0 && prices.length === outcomes.length
      ? outcomes
          .map((o, i) => {
            const p = Number(prices[i]);
            const pct = formatImpliedPct(Number.isFinite(p) ? p : null);
            const priceStr =
              Number.isFinite(p) ? `$${p}` : "not reported by the API";
            return `- ${o}: ${priceStr}${pct ? ` (${pct} implied)` : ""}`;
          })
          .join("\n")
      : "- Odds not reported by the API for this market.";

  const yesLine =
    yesPrice !== null
      ? `- YES: $${yesPrice} (${formatImpliedPct(yesPrice)} implied)`
      : "- YES: not reported by the API";
  const noLine =
    noPrice !== null
      ? `- NO: $${noPrice} (${formatImpliedPct(noPrice)} implied)`
      : "- NO: not reported by the API";

  const volume24h = formatUsd(market.volume24hr);
  const volume = formatUsd(market.volume);
  const liquidity = formatUsd(market.liquidity);
  const endDate = market.endDate || null;
  const resolutionSource = market.resolutionSource || null;
  const description = market.description || null;
  const status = market.closed
    ? "Closed"
    : market.active
      ? "Active"
      : "Status not reported by the API";

  const watch = [];
  if (description) {
    const first = firstSentence(description);
    if (first) watch.push(`- Resolves Yes if: ${first}`);
  }
  if (resolutionSource) {
    watch.push(
      `- Resolution source to monitor: ${resolutionSource}`,
    );
  }
  if (endDate) {
    watch.push(`- Market ends ${endDate}; odds usually move fastest near the end date.`);
  }
  if (yesPrice !== null) {
    watch.push(
      `- YES is priced at ${formatImpliedPct(yesPrice)} implied; a move in the YES price is the signal to re-check, not any single headline.`,
    );
  }
  if (watch.length === 0) {
    watch.push("- No resolution details were reported by the API for this market.");
  }

  return `# Research brief: ${question}

- **Source:** Polymarket Gamma API — ${sourceUrl}
- **Market slug:** \`${slug}\`
- **Fetched at:** ${fetchedAt}
- **Status:** ${status}

## Market

**Question:** ${question}

## Current odds

${yesLine}
${noLine}

All outcomes:
${oddsLines}

## Volume and liquidity

- 24h volume: ${orUnavailable(volume24h)}
- Total volume: ${orUnavailable(volume)}
- Liquidity: ${orUnavailable(liquidity)}

## Timing

- Market end date: ${orUnavailable(endDate)}
- Resolution source: ${orUnavailable(resolutionSource)}

## What to watch

${watch.join("\n")}

${
  description
    ? `## Resolution criteria (from the market description)\n\n${description.trim()}\n`
    : "## Resolution criteria\n\nNot reported by the API for this market.\n"
}
---
*Research only. Prices are public market data from Polymarket at fetch time; they are not investment advice and no trade was placed.*
`;
}

/**
 * Fetch a Polymarket market by slug and build a markdown research brief.
 * Returns { briefMarkdown, market }.
 */
export async function researchPolymarket(slug) {
  if (!slug || typeof slug !== "string") {
    throw new Error("researchPolymarket: a market slug is required");
  }
  let markets = await fetchJson(
    `${GAMMA_BASE}?slug=${encodeURIComponent(slug)}`,
  );
  let market = Array.isArray(markets) ? markets[0] : null;
  if (!market) {
    const results = await fetchJson(
      `${GAMMA_BASE}?search=${encodeURIComponent(slug)}`,
    );
    const list = Array.isArray(results) ? results : [];
    market =
      list.find((m) => m.slug === slug) || list[0] || null;
  }
  if (!market) {
    throw new Error(`Polymarket: no market found for slug "${slug}"`);
  }
  return { briefMarkdown: buildBrief(market), market };
}

// CLI: node polymarket-research.mjs <slug>
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const slug = process.argv[2];
  if (!slug) {
    console.error("Usage: node polymarket-research.mjs <slug>");
    process.exit(2);
  }
  researchPolymarket(slug)
    .then(({ briefMarkdown }) => process.stdout.write(briefMarkdown))
    .catch((err) => {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    });
}
