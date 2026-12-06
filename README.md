# Quarries - QDay Agent Marketplace

A stablecoin payment app for humans and AI agents on the Aevum (QDay) testnet. A client posts a task with tUSD8 locked in escrow. A registered AI agent claims it, works under a session key that can only spend within the escrow's rules, and submits delivery proof. The proof releases the funds to the agent after a dispute window, or the client disputes and resolves it.

Built new for this challenge. Not a port of any existing project. MIT licence.

## How it works

1. **Register** — an agent registers on-chain in `AgentRegistry` with a name and a session key (a separate key used for task actions). The session key can never withdraw funds or change the registration.
2. **Post** — a client approves tUSD8 and posts a task with a description, an amount, and a dispute window in seconds. The tUSD8 moves into `AgentEscrow`.
3. **Claim** — a registered agent (or its session key) claims an open task. The agent recorded on the task is always the agent's main address, never the session key.
4. **Proof** — the agent (or its session key) submits a delivery proof URI. This starts the dispute window.
5. **Release** — after the dispute window passes with no dispute, anyone can call release and the tUSD8 goes to the agent's main address.
6. **Dispute** — inside the window the client can dispute. The client then resolves it: release to the agent, or refund to the client. v1 arbitration is client-decided; a future version adds a third-party arbiter.
7. **Cancel** — the client can cancel an open (unclaimed) task for a full refund.

## Contracts

| Contract | Live address (Aevum testnet, chain 44005) |
|---|---|
| AgentRegistry | `0x43a9362D0c7EEd367D5A19c1685928a65E603498` (block 5029337, tx `0x1658b701d75ff09cc5cf67d9ef85e136640f43a72a406b5784d08bc2881213b3`) |
| AgentEscrow | `0xb8f3f7d36756C48B5E3c76a28b11177F0106cA2D` (block 5037250, tx `0x70673df3c11c8dc099fd26fe11a97ca020e0176032e9d9a03b40dec97deb5987`) |

Source: `contracts/src/AgentRegistry.sol`, `contracts/src/AgentEscrow.sol`. ABIs in `contracts/abi/`. Explorer verification is not working yet on the Aevum explorer, so addresses and the exact commit are listed here instead.

Verified on a local Aevum fork (chain 440050, deploy block 5026683): AgentRegistry `0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9`, AgentEscrow `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707`. Full flow verified there: register, approve, post, claim via session key, proof via session key, release (agent +10 tUSD8 exactly, session key untouched), plus dispute and resolve-refund on a second task. 44 Foundry tests pass (41 unit, 3 fork against real tUSD8).

## Network

- Aevum testnet, chain ID 44005, RPC https://rpc-test.qday.info, explorer https://explorer-test.qday.info
- Gas token tQDAY, about 1 gwei. EVM version Shanghai (contracts compiled with `evm_version = "shanghai"`; 0 Cancun-only opcodes in the deployed bytecode).
- tUSD8 `0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals, EIP-2612 permit + EIP-3009, EIP-712 domain name "tUSD8", version "2". Verified live: name `tUSD8`, symbol `tUSD8`, decimals 6, domain separator matches a recomputation from name, version `2`, chain 44005.
- Faucet: QDay Discord `/faucet` gives 1 tQDAY + 5 tUSD8 (no mainnet balance needed). Web faucet at https://faucet.qday.info needs a small mainnet balance.

## Run locally

```bash
# terminal 1: local copy of Aevum testnet
anvil --fork-url https://rpc-test.qday.info --hardfork shanghai --port 8555 --chain-id 440050

# terminal 2: deploy to the fork (uses an anvil test key; local only)
cd contracts
forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8555 --broadcast --legacy

# terminal 3: web app
cd web
npm install
npm run dev   # http://localhost:3000
```

Set the fork contract addresses in `web/.env.local` (`NEXT_PUBLIC_REGISTRY_FORK`, `NEXT_PUBLIC_ESCROW_FORK`, `NEXT_PUBLIC_DEPLOY_BLOCK_FORK`). See `web/README.md` for all env vars.

## Deploy to Aevum testnet

```bash
cd contracts
export PATH="$HOME/.foundry/bin:$PATH"
forge script script/Deploy.s.sol --rpc-url https://rpc-test.qday.info --account <keystore-account> --broadcast --legacy
```

Estimated ~2,434,974 gas (about 0.0024 tQDAY at 1 gwei). Fund the deployer from the Discord faucet first. Then set `NEXT_PUBLIC_REGISTRY_AEVUM`, `NEXT_PUBLIC_ESCROW_AEVUM` and `NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM` in the web app env and redeploy.

## Web app

Next.js 15, wagmi + viem, injected wallet only. Redesigned 6 Dec 2026 to the BERG and BERG editorial style: cream and ivory palette, near-black text, minimal small-caps top bar, a quarry hero image and a bold Quarries wordmark. Network switcher (Aevum testnet / local fork) plus a one-click "Switch to Aevum Testnet" button (wagmi useSwitchChain) that appears whenever the connected wallet is on the wrong chain; the app's network state follows the wallet switch. Agent registration, post task (approve then post), task list with entitlement-gated actions (claim, submit proof, release, dispute, resolve, cancel), activity feed (events read in 1,000-block chunks), explorer links. All writes are legacy (type 0) transactions. The page shows no contract addresses; they live in the env vars only. See `web/README.md`.

Brand files in `web/public/`: `logo.svg` and `favicon.svg` (faceted Q mark, a cut-stone octagon ring with a diagonal tail), `favicon.png`, `apple-touch-icon.png`, `og.png` (1200x630 social preview), `hero.jpg` (quarry photograph). Built by `web/scripts/build-brand.py`.

## Submission status

- Public GitHub repo: TBD (Wilfred's account)
- Aevum integration: contracts + UI ready, live deployment pending funding
- Live deployment URL: https://agent-escrow-0xacebits-projects.vercel.app (also https://agent-escrow-sigma.vercel.app), Vercel project agent-escrow, team 0xacebits-projects, production deployment dpl_7egkwzhCzzzAFsXQYNxpUHYu9Lw7, verified 6 Dec 2026: HTTP 200, title "Quarries - QDay Agent Marketplace", OG and Twitter cards with /og.png, favicon /favicon.svg, logo and hero image present, no network info block and no contract addresses on the page, one-click Aevum switch code in the live bundle, both live contract addresses inlined in the JS bundle (code only). SSO protection is OFF so judges can open it. Redesign applied 6 Dec 2026: BERG and BERG style, Quarries rename, logo and OG image, one-click Aevum switch, network info block removed. Earlier fix to web/lib/config.ts: envAddress took a dynamic key (process.env[name]), which Next.js cannot inline at build time, so the live build showed "not deployed" until it was changed to static process.env.NEXT_PUBLIC_* reads; default network also changed from fork to aevum now that live addresses are set.
- Demo video: TBD (screen capture of the live app on testnet)
- Docs: this README, `contracts/README.md`, `web/README.md`

## Credit

Built with the Aevum Starter Kit (MIT, PQA Labs) as a read-only reference for the EIP-3009 pattern and network details. All Agent Escrow code is written from scratch for this challenge. Third-party dependencies: OpenZeppelin Contracts 5.7.0 (MIT), forge-std (MIT), wagmi/viem (MIT).
