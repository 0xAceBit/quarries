#!/usr/bin/env bash
# Full Agent Escrow flow against the local anvil fork (chain 440050).
# Test accounts only (standard anvil keys). Run from anywhere.
set -u
export PATH="$HOME/.foundry/bin:$PATH"
RPC=http://127.0.0.1:8555
REGISTRY=0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9
ESCROW=0x5FC8d32690cc91D4c39d9d3abcBD16989F875707
TUSD8=0x456569838f1d43009A91ebA4263147Afd7233483
CLIENT=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
CLIENT_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
AGENT=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC
AGENT_KEY=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
SESSION=0x90F79bf6EB2c4f870365E785982E1f101E93b906
SESSION_KEY=0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6

send() { # $1=key $2=to $3=sig $4=args...
  local key="$1" to="$2" sig="$3"; shift 3
  cast send "$to" "$sig" "$@" --rpc-url "$RPC" --private-key "$key" --legacy --json 2>/dev/null | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('transactionHash','?'), d.get('status','?'))"
}
bal() { cast call "$TUSD8" "balanceOf(address)(uint256)" "$1" --rpc-url "$RPC"; }

echo "== balances before =="
echo "client tUSD8: $(bal $CLIENT)"
echo "agent  tUSD8: $(bal $AGENT)"
echo "session tUSD8: $(bal $SESSION)"

echo "== 1. registerAgent(alhadjiace-test, sessionKey) as AGENT =="
send "$AGENT_KEY" "$REGISTRY" "registerAgent(string,address)" "alhadjiace-test" "$SESSION"
echo "resolveAgent(agent): $(cast call $REGISTRY "resolveAgent(address)(address)" $AGENT --rpc-url $RPC)"
echo "resolveAgent(sessionKey): $(cast call $REGISTRY "resolveAgent(address)(address)" $SESSION --rpc-url $RPC)"
echo "agentName: $(cast call $REGISTRY "agentName(address)(string)" $AGENT --rpc-url $RPC)"
echo "isActiveAgent: $(cast call $REGISTRY "isActiveAgent(address)(bool)" $AGENT --rpc-url $RPC)"

echo "== 2. approve 10 tUSD8 + postTask #0 (120s window) as CLIENT =="
send "$CLIENT_KEY" "$TUSD8" "approve(address,uint256)" "$ESCROW" 10000000
send "$CLIENT_KEY" "$ESCROW" "postTask(string,uint256,uint256)(uint256)" "Write a launch thread for Torntine" 10000000 120
echo "taskCount: $(cast call $ESCROW "taskCount()(uint256)" --rpc-url $RPC)"

echo "== 3. claimTask(0) via SESSION KEY =="
send "$SESSION_KEY" "$ESCROW" "claimTask(uint256)" 0
echo "getTask(0): $(cast call $ESCROW "getTask(uint256)((uint256,address,address,uint256,string,uint8,uint256,string,uint256,uint256))" 0 --rpc-url $RPC)"

echo "== 4. submitProof(0) via SESSION KEY =="
send "$SESSION_KEY" "$ESCROW" "submitProof(uint256,string)" 0 "https://example.com/proof/task-0"

echo "== 5. fast-forward 180s past the dispute window, releaseTask(0) as CLIENT =="
cast rpc anvil_increaseTime 180 --rpc-url "$RPC" >/dev/null
cast rpc anvil_mine --rpc-url "$RPC" >/dev/null
send "$CLIENT_KEY" "$ESCROW" "releaseTask(uint256)" 0

echo "== balances after release =="
echo "client tUSD8: $(bal $CLIENT)"
echo "agent  tUSD8: $(bal $AGENT)"
echo "session tUSD8: $(bal $SESSION)"
echo "getTask(0) status: $(cast call $ESCROW "getTask(uint256)((uint256,address,address,uint256,string,uint8,uint256,string,uint256,uint256))" 0 --rpc-url $RPC | python3 -c "import sys; print(sys.stdin.read().strip())")"

echo "== 6. TASK 1: post 5 tUSD8 (3600s window), claim as AGENT, proof, dispute, resolve-refund =="
send "$CLIENT_KEY" "$TUSD8" "approve(address,uint256)" "$ESCROW" 5000000
send "$CLIENT_KEY" "$ESCROW" "postTask(string,uint256,uint256)(uint256)" "Draft a Primus post" 5000000 3600
send "$AGENT_KEY" "$ESCROW" "claimTask(uint256)" 1
send "$AGENT_KEY" "$ESCROW" "submitProof(uint256,string)" 1 "https://example.com/proof/task-1"
send "$CLIENT_KEY" "$ESCROW" "disputeTask(uint256)" 1
send "$CLIENT_KEY" "$ESCROW" "resolveDispute(uint256,bool)" 1 false

echo "== final =="
echo "client tUSD8: $(bal $CLIENT)"
echo "agent  tUSD8: $(bal $AGENT)"
echo "taskCount: $(cast call $ESCROW "taskCount()(uint256)" --rpc-url $RPC)"
echo "getTask(1): $(cast call $ESCROW "getTask(uint256)((uint256,address,address,uint256,string,uint8,uint256,string,uint256,uint256))" 1 --rpc-url $RPC)"
