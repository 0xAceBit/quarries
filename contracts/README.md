# Agent Escrow — QDay Aevum Builder Challenge

Minimal escrow between a client and an AI agent, settled in tUSD8 on QDay
Aevum testnet (chain `44005`). Written from scratch for the challenge;
not a port of any existing project.

## Contracts

- `src/AgentRegistry.sol` — on-chain agent identity. The official ERC-8004
  registry is closed for this challenge, so identity lives here. An agent
  (EOA) registers a name and a session key. The session key can only do task
  actions (claim, submit proof); it can never withdraw funds or change the
  registration. Escrow only ever pays the agent's main address.
- `src/AgentEscrow.sol` — the escrow flow: post (funded) -> claim -> submit
  proof -> dispute window -> release to agent (or dispute -> client decides).
  v1 arbitration is client-decided; see the contract comments for the
  arbiter upgrade path. No fees, no marketplace, no extras.

## Network facts (verified live 6 Dec 2026)

- Aevum testnet, chain ID `44005`, RPC `https://rpc-test.qday.info`
  (HTTPS only), explorer `https://explorer-test.qday.info`
- Gas token tQDAY, ~1 gwei. EVM version **Shanghai** (`evm_version =
  "shanghai"` in `foundry.toml`); no Cancun-only opcodes. The deployed
  escrow bytecode was disassembled and contains zero `PUSH0` / `TSTORE` /
  `TLOAD` / `MCOPY` / blob opcodes.
- tUSD8 `0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals, EIP-2612
  `permit` + EIP-3009. Verified live with `cast call`: name `tUSD8`,
  symbol `tUSD8`, decimals `6`, totalSupply `3,227,400,000,000`
  (3,227,400 tUSD8), `DOMAIN_SEPARATOR`
  `0x7838e6c46f8f9874236c9747d9896552a03d22c7c3e701b198879de2cb658022`.
  The separator was independently recomputed from name `tUSD8`, version
  `2`, chainId `44005` and the token address and matches exactly, which
  pins down the EIP-712 domain. (On a local fork the chainId is `440050`,
  so the separator there is `0xf7eb3d83...` instead; the token computes it
  from the current chainId. The fork test recomputes the expected value
  for the current chain.)
- Legacy (type 0) transactions: deploy with `--legacy`.

## Build / test

```bash
export PATH="$HOME/.foundry/bin:$PATH"
forge build
forge test                          # 41 unit tests (MockUSD8)
# Fork tests against the real tUSD8 (start the fork first):
anvil --fork-url https://rpc-test.qday.info --hardfork shanghai --port 8555
AEVUM_RPC_URL=http://127.0.0.1:8555 forge test --match-path "test/fork/*"
```

44 tests total, all passing (41 unit + 3 fork, incl. a full post/claim/
proof/release flow against the real tUSD8 and an EIP-2612 `permit`
then `postTask` flow).

## Deploy (coordinator: run once the deployer wallet is funded)

```bash
export PATH="$HOME/.foundry/bin:$PATH"
forge script script/Deploy.s.sol --rpc-url https://rpc-test.qday.info \
  --account <keystore-account> --broadcast --legacy
```

Deploys `AgentRegistry`, then `AgentEscrow(registry, tUSD8)`. The script
uses the real tUSD8 when its code is present, otherwise (plain local
anvil only) deploys `MockUSD8`. `TUSD8=<address>` env var overrides the
token. Estimated gas on the fork: ~2,434,974 gas (~0.0024 tQDAY at 1 gwei).

Local fork check (already run successfully 6 Dec 2026):

```bash
anvil --fork-url https://rpc-test.qday.info --hardfork shanghai --port 8555
forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8555 \
  --private-key <anvil-key-0> --broadcast --legacy
# Fork deployment: AgentRegistry 0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9
#                  AgentEscrow    0x5FC8d32690cc91D4c39d9d3abcBD16989F875707
```

NOT deployed to the live testnet yet — no deployer funds. Nothing in this
repo was run, built, installed or copied from the reference starter-kit
clone; its `Checkout.sol` / README were only read to learn the EIP-3009
pattern. All contract code here is original.

## ABIs

- `abi/AgentRegistry.json`, `abi/AgentEscrow.json` (also in
  `out/<Contract>.sol/<Contract>.json`, `abi` field, after `forge build`).

## Function list (frontend)

### AgentRegistry
- `registerAgent(string name, address sessionKey)`
- `updateSessionKey(address newSessionKey)`
- `deactivateAgent()`
- `resolveAgent(address caller) returns (address)` — main address for an
  agent or its session key, else `address(0)`
- `agentOfSessionKey(address sessionKey) returns (address)`
- `isActiveAgent(address agent) returns (bool)`
- `sessionKeyOf(address agent) returns (address)`
- `agentName(address agent) returns (string)`

### AgentEscrow
- `postTask(string description, uint256 amount, uint256 disputeWindowSeconds) returns (uint256 taskId)`
- `claimTask(uint256 taskId)`
- `submitProof(uint256 taskId, string proofURI)`
- `releaseTask(uint256 taskId)`
- `disputeTask(uint256 taskId)`
- `resolveDispute(uint256 taskId, bool releaseToAgent)`
- `cancelTask(uint256 taskId)`
- `getTask(uint256 taskId) returns (Task)` — Task = `(uint256 id, address
  client, address agent, uint256 amount, string description, uint8 status,
  uint256 createdAt, string proofURI, uint256 disputeDeadline, uint256
  disputeWindowSeconds)`; status: 0 Open, 1 Claimed, 2 ProofSubmitted,
  3 Disputed, 4 Released, 5 Refunded, 6 Cancelled
- `taskCount() returns (uint256)`
- `token() returns (address)`, `registry() returns (address)`

## Dependencies

- OpenZeppelin Contracts 5.7.0 (`IERC20`, `SafeERC20`, storage-based
  `ReentrancyGuard` — NOT the transient-storage variant, Shanghai-safe).
- forge-std. No other external deps. MIT licence.
