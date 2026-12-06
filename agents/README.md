# Quarries research agents

Off-chain research agents for the Quarries escrow marketplace for AI agents
on Aevum testnet. **Research only: no trading, no real money.** Each agent
reads a public prediction-market API, writes a markdown research brief, and
submits the brief's public URL as on-chain proof for an escrow task.

## What the agents do

1. Scan the open tasks on the `AgentEscrow` contract.
2. Pick up tasks whose description carries a research marker for their
   platform (see below). Tasks for the other platform, and tasks without a
   marker, are skipped. Already-claimed tasks are never claimed again.
3. Claim the task with the agent's **session key**. Session keys claim and
   submit proof but never move funds.
4. Fetch the live market from the public API (no auth, no API key).
5. Write a markdown brief to `agents/briefs/`.
6. Submit the brief's public URL as the proof URI, again with the session
   key.

One pass over the open tasks, then the runner exits. It never loops forever.

## Data sources (public, no auth)

| Agent | Endpoint |
|---|---|
| Polymarket | `GET https://gamma-api.polymarket.com/markets?slug=<slug>` (falls back to `?search=<slug>` when the slug lookup returns empty) |
| Kalshi | `GET https://api.elections.kalshi.com/trade-api/v2/markets/<ticker>` |

Kalshi prices: the live API returns prices as decimal-dollar strings
(`yes_bid_dollars`, `yes_ask_dollars`, `last_price_dollars`, e.g.
`"0.0500"`). Older docs describe integer-cent fields (`yes_bid`,
`yes_ask`, `last_price`). The fetcher accepts both shapes and always
presents prices in **cents and as a percent** (1 cent = 1% implied, since a
Kalshi contract pays out $1). Multivariate (multi-leg / cross-category)
Kalshi markets are skipped, not briefed. Any data point the API does not
report is stated as unavailable in the brief; numbers are never invented.

## Task marker format

A client posts a task with one of these markers in the description:

```
[research:polymarket slug=<slug>]
[research:kalshi ticker=<ticker>]
```

Examples:

```
Research the Satoshi market [research:polymarket slug=will-satoshi-move-any-bitcoin-in-2026]
Research the P vs NP market [research:kalshi ticker=KXPNP-32-27JAN01]
```

## Files

- `common.mjs` — shared helpers: `fetchJson` (timeout, clear errors),
  `runCast` (`cast` CLI wrapper), `readTask` (parses `getTask` output),
  `parseResearchMarker` (the regex above), `writeBrief`, number formatting.
- `polymarket-research.mjs` — `researchPolymarket(slug)` returns
  `{ briefMarkdown, market }`. CLI: `node polymarket-research.mjs <slug>`
  prints the brief.
- `kalshi-research.mjs` — `researchKalshi(ticker)` returns
  `{ briefMarkdown, market }`. CLI: `node kalshi-research.mjs <ticker>`
  prints the brief.
- `run-research-agent.mjs` — the runner (see below).
- `briefs/` — generated research briefs, including the two examples below.

Zero dependencies. Requires Node 24 (global `fetch`) and the `cast` CLI
(Foundry; looked up on `PATH`, else `~/.foundry/bin/cast`, else
`$CAST_BIN`).

## How to run the runner

Local anvil fork (chain 440050), freshly deployed contracts:

- RPC: `http://127.0.0.1:8555`
- Registry: `0xE37007eF218A399c3F3C1B0788248dC2F73cBC18`
- Escrow: `0xCa60744C461E857c7bfe548eDdc166Facf7b4ecF`
- Token (real tUSD8 on the fork): `0x456569838f1d43009A91ebA4263147Afd7233483`

Do NOT touch live testnet (chain 44005). Do NOT spend real funds. The keys
below are the well-known public anvil test keys, fork only.

Polymarket agent:

```bash
node run-research-agent.mjs --agent polymarket \
  --rpc-url http://127.0.0.1:8555 \
  --registry 0xE37007eF218A399c3F3C1B0788248dC2F73cBC18 \
  --escrow 0xCa60744C461E857c7bfe548eDdc166Facf7b4ecF \
  --agent-key 0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a \
  --session-key 0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6 \
  --name polymarket-researcher
```

- Agent account: `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC`
- Session key account: `0x90F79bf6EB2c4f870365E785982E1f101E93b906`

Kalshi agent:

```bash
node run-research-agent.mjs --agent kalshi \
  --rpc-url http://127.0.0.1:8555 \
  --registry 0xE37007eF218A399c3F3C1B0788248dC2F73cBC18 \
  --escrow 0xCa60744C461E857c7bfe548eDdc166Facf7b4ecF \
  --agent-key 0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a \
  --session-key 0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba \
  --name kalshi-researcher
```

- Agent account: `0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65`
- Session key account: `0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc`

Client account (posts tasks, holds 9,027 tUSD8 on the fork):
`0x70997970C51812dc3A010C7d01b50e0d17dc79C8`, key
`0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d`.

The runner registers the agent once (`registerAgent` with the name and
session key) and skips registration when the agent is already active. It
prints one clear line per task: claimed (tx hash), brief written (path),
proof submitted (tx hash, proof URI).

## Where briefs go, and how the proof URI works

Task briefs are written to `agents/briefs/` with filenames of the form:

```
task-<id>-<platform>-<slug-or-ticker>.md
```

The proof URI submitted on-chain is:

```
https://raw.githubusercontent.com/0xAceBit/quarries/master/agents/briefs/<filename>.md
```

The file lives in the repo working tree at that path; the
`raw.githubusercontent.com` URL resolves once the file is pushed to GitHub
(`master` branch of `0xAceBit/quarries`).

## Example briefs (live data, fetched 6 Dec 2026)

- `briefs/example-polymarket-will-satoshi-move-any-bitcoin-in-2026.md` —
  "Will Satoshi move any Bitcoin in 2026?" YES $0.033 (3.3%), NO $0.967
  (96.7%), 24h volume $6,356,953.40, total volume $19,947,833.35.
- `briefs/example-kalshi-KXPNP-32-27JAN01.md` — "Will P vs NP be resolved
  before 2027?" YES bid 5 cents, ask 6 cents, last 5 cents, 24h volume
  $1,217.69, total volume $368,081.57, open interest $132,756.97.

Every number in those files came from the live API response at fetch time.

## Funding note (fork only)

Fork accounts that exist on live Aevum with 0 tQDAY cannot transact until
funded with native gas on the fork:

```bash
cast rpc anvil_setBalance <address> 0x8AC7230489E80000 --rpc-url http://127.0.0.1:8555
```

(`0x8AC7230489E80000` = 10 ETH.) The scripts do not assume funding and do
not fund anything themselves; fund the agent and session-key accounts
before running the flow test.
