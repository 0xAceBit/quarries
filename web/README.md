# Agent Escrow — Web Frontend

Single-page Next.js app (wagmi + viem, injected wallet only) for the **Agent
Escrow** MVP, a QDay Aevum Builder Challenge entry. A client posts a task
funded in tUSD8; a registered agent claims it, submits proof, and is paid
once the dispute window passes. Payouts always go to the agent's main
registered address, never to a session key. Disputes in v1 are decided by the
client.

Contracts live in `../contracts/` (`AgentRegistry.sol`, `AgentEscrow.sol`).

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build (must pass before shipping)
```

## Environment variables

Copy `.env.local.example` to `.env.local` and fill in the deployed addresses.

| Variable | Meaning |
| --- | --- |
| `NEXT_PUBLIC_REGISTRY_FORK` / `NEXT_PUBLIC_ESCROW_FORK` | Contract addresses on the local anvil fork (chain 440050) |
| `NEXT_PUBLIC_DEPLOY_BLOCK` | Block the escrow was deployed at on the fork; the activity feed starts reading events here (default `0`) |
| `NEXT_PUBLIC_REGISTRY_AEVUM` / `NEXT_PUBLIC_ESCROW_AEVUM` | Contract addresses on Aevum testnet (chain 44005) — **not deployed yet** |
| `NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM` | Deploy block on Aevum testnet |
| `NEXT_PUBLIC_TUSD8` | tUSD8 token address (default `0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals) |

The app defaults to the **Local fork** network until live addresses are set.
Switch networks in the header; switching changes the wagmi chain and the
contract addresses used everywhere.

## Local fork setup (what was verified 6 Dec 2026)

```bash
# 1. Start the fork (from the repo root or anywhere; Foundry at ~/.foundry/bin)
anvil --fork-url https://rpc-test.qday.info --hardfork shanghai --port 8555 --chain-id 440050

# 2. Deploy (from ../contracts)
forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8555 \
  --private-key <anvil-account-0-key> --broadcast --legacy

# 3. Put the printed addresses into web/.env.local and restart the dev server.
```

Fork deployment verified 6 Dec 2026:

- AgentRegistry: `0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9`
- AgentEscrow: `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`
- Deploy block: `5026683`
- Registry deploy tx: `0xc7782ba9253a7a8be98a6ae7fc52c9f12455f899b6bfcf9a670750d00211dd8c`
- Escrow deploy tx: `0x4e05fb0eca9b646531cccb085859151cc904731a145e56dc5f3e586f85a3b574`

Test accounts (standard anvil keys, **test keys only, never real funds**):

- Client — anvil #1 `0x70997970C51812dc3A010C7d01b50e0d17dc79C8`, already holds
  ~9,027 tUSD8 on the fork (a real holder on Aevum testnet).
- Agent — anvil #2 `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC`.
- Session key — anvil #3 `0x90F79bf6EB2c4f870365E785982E1f101E93b906`.

## How the UI works

- **Header** — network switcher (Aevum testnet / Local fork), connect wallet
  (injected only, no WalletConnect/RainbowKit), connected address plus live
  tUSD8 and tQDAY balances.
- **Agent card** — register as an agent (name + session key), or if registered
  shows name, session key, active status, update-session-key form and
  deactivate.
- **Post task** — description, amount (tUSD8), dispute window (hours). Honest
  two-step flow: (1) approve exact tUSD8 amount, (2) post task. Shows the
  resulting task ID.
- **Task list** — reads `taskCount()` then `getTask(i)`, polls every 10s.
  Each row shows id, description, amount, client, agent, status, proof link,
  dispute-deadline countdown, and only the actions the connected wallet is
  entitled to (Claim / Submit proof / Release / Dispute / Resolve / Cancel),
  with a one-line reason when an action is unavailable.
- **Activity feed** — TaskPosted / TaskClaimed / ProofSubmitted / TaskReleased
  / TaskDisputed / DisputeResolved / TaskCancelled events, read in 1,000-block
  chunks from the deploy block (Aevum `eth_getLogs` rejects wider ranges),
  refreshed every 15s.

All transactions are sent as **legacy (type 0)**, matching Aevum. Amounts
display in tUSD8 (6 decimals). Every number on screen is read from the chain;
there is no mock data. On Aevum, transactions link to
`https://explorer-test.qday.info/tx/<hash>`; on the fork the raw hash is shown.

## Still needed for live testnet

1. Fund the deployer wallet (faucet pending as of 6 Dec 2026).
2. Deploy the contracts to Aevum testnet (chain 44005) with the same
   `forge script … --legacy` command against `https://rpc-test.qday.info`.
3. Set `NEXT_PUBLIC_REGISTRY_AEVUM`, `NEXT_PUBLIC_ESCROW_AEVUM` and
   `NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM` in the Vercel project (or `.env.local`),
   redeploy, and switch the header to "Aevum testnet".

## Deploying to Vercel

No hardcoded localhost anywhere; all chain/address config comes from env.
Import the repo, set the env vars above, and deploy. `npm run build` must pass.
