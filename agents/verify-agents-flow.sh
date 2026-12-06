#!/usr/bin/env bash
# Full research-agent flow on the local anvil fork (chain 440050).
# Test accounts only (standard anvil keys + fresh fork deployer pattern).
# Fork contracts (redeployed 6 Dec 2026): registry 0xE37007eF218A399c3F3C1B0788248dC2F73cBC18,
# escrow 0xCa60744C461E857c7bfe548eDdc166Facf7b4ecF. Run from anywhere.
set -u
export PATH="$HOME/.foundry/bin:$PATH"
RPC=http://127.0.0.1:8555
REGISTRY=0xE37007eF218A399c3F3C1B0788248dC2F73cBC18
ESCROW=0xCa60744C461E857c7bfe548eDdc166Facf7b4ecF
TUSD8=0x456569838f1d43009A91ebA4263147Afd7233483
AGENTS_DIR="$HOME/workspace/agent-escrow/agents"

CLIENT=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
CLIENT_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
POLY_AGENT=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC
POLY_AGENT_KEY=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
POLY_SESSION=0x90F79bf6EB2c4f870365E785982E1f101E93b906
POLY_SESSION_KEY=0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6
KALSHI_AGENT=0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65
KALSHI_AGENT_KEY=0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a
KALSHI_SESSION=0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc
KALSHI_SESSION_KEY=0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba

send() { # $1=key $2=to $3=sig $4=args...
  local key="$1" to="$2" sig="$3"; shift 3
  cast send "$to" "$sig" "$@" --rpc-url "$RPC" --private-key "$key" --legacy --json 2>/dev/null | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('transactionHash','?'), d.get('status','?'))"
}
bal() { cast call "$TUSD8" "balanceOf(address)(uint256)" "$1" --rpc-url "$RPC"; }

echo "== 0. fund fork accounts with tQDAY (live balances are 0, so fork txs would revert) =="
for a in $CLIENT $POLY_AGENT $POLY_SESSION $KALSHI_AGENT $KALSHI_SESSION; do
  cast rpc anvil_setBalance "$a" 0x8AC7230489E80000 --rpc-url "$RPC" >/dev/null
done
BASE=$(cast call $ESCROW "taskCount()(uint256)" --rpc-url $RPC)
echo "tasks already on fork: $BASE (new tasks will be #$BASE and #$((BASE+1)))"
echo "client tUSD8: $(bal $CLIENT)"
echo "poly agent tUSD8: $(bal $POLY_AGENT)"
echo "kalshi agent tUSD8: $(bal $KALSHI_AGENT)"

echo "== 1. post research task #$BASE (Polymarket) as CLIENT: approve 5 + postTask =="
send "$CLIENT_KEY" "$TUSD8" "approve(address,uint256)" "$ESCROW" 5000000
send "$CLIENT_KEY" "$ESCROW" "postTask(string,uint256,uint256)(uint256)" "[research:polymarket slug=will-satoshi-move-any-bitcoin-in-2026] Research this Polymarket market: current YES/NO odds, 24h volume, liquidity, recent price movement, and what to watch." 5000000 120

echo "== 2. post research task #$((BASE+1)) (Kalshi) as CLIENT: approve 5 + postTask =="
send "$CLIENT_KEY" "$TUSD8" "approve(address,uint256)" "$ESCROW" 5000000
send "$CLIENT_KEY" "$ESCROW" "postTask(string,uint256,uint256)(uint256)" "[research:kalshi ticker=KXPNP-32-27JAN01] Research this Kalshi market: current YES/NO prices, 24h volume, liquidity, recent movement, and what to watch." 5000000 120
echo "taskCount: $(cast call $ESCROW "taskCount()(uint256)" --rpc-url $RPC)"

echo "== 3. run Polymarket research agent (register, claim, research, proof) =="
node "$AGENTS_DIR/run-research-agent.mjs" --agent polymarket --rpc-url "$RPC" --registry "$REGISTRY" --escrow "$ESCROW" --agent-key "$POLY_AGENT_KEY" --session-key "$POLY_SESSION_KEY" --name polymarket-research

echo "== 4. run Kalshi research agent (register, claim, research, proof) =="
node "$AGENTS_DIR/run-research-agent.mjs" --agent kalshi --rpc-url "$RPC" --registry "$REGISTRY" --escrow "$ESCROW" --agent-key "$KALSHI_AGENT_KEY" --session-key "$KALSHI_SESSION_KEY" --name kalshi-research

echo "== 5. tasks after agents ran =="
echo "task $BASE: $(cast call $ESCROW "getTask(uint256)((uint256,address,address,uint256,string,uint8,uint256,string,uint256,uint256))" $BASE --rpc-url $RPC)"
echo "task $((BASE+1)): $(cast call $ESCROW "getTask(uint256)((uint256,address,address,uint256,string,uint8,uint256,string,uint256,uint256))" $((BASE+1)) --rpc-url $RPC)"
echo "briefs written:"; ls -la "$AGENTS_DIR/briefs/"

echo "== 6. fast-forward 180s past the 120s dispute window, release both as CLIENT =="
cast rpc anvil_increaseTime 180 --rpc-url "$RPC" >/dev/null
cast rpc anvil_mine --rpc-url "$RPC" >/dev/null
send "$CLIENT_KEY" "$ESCROW" "releaseTask(uint256)" $BASE
send "$CLIENT_KEY" "$ESCROW" "releaseTask(uint256)" $((BASE+1))

echo "== final balances (each agent should be +5 tUSD8 = 5000000 over its starting balance, session keys untouched) =="
echo "client tUSD8: $(bal $CLIENT)"
echo "poly agent tUSD8: $(bal $POLY_AGENT)"
echo "poly session tUSD8: $(bal $POLY_SESSION)"
echo "kalshi agent tUSD8: $(bal $KALSHI_AGENT)"
echo "kalshi session tUSD8: $(bal $KALSHI_SESSION)"
echo "escrow tUSD8: $(bal $ESCROW)"
echo "task $BASE status: $(cast call $ESCROW "getTask(uint256)((uint256,address,address,uint256,string,uint8,uint256,string,uint256,uint256))" $BASE --rpc-url $RPC | python3 -c "import sys; print(sys.stdin.read().strip())")"
echo "task $((BASE+1)) status: $(cast call $ESCROW "getTask(uint256)((uint256,address,address,uint256,string,uint8,uint256,string,uint256,uint256))" $((BASE+1)) --rpc-url $RPC | python3 -c "import sys; print(sys.stdin.read().strip())")"
