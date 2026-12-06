// Mirrors the UI's read path (TaskList + ActivityFeed) against the fork.
const { createPublicClient, http, parseAbi } = require("viem");

const escrowAbi = parseAbi([
  "function getTask(uint256 taskId) view returns ((uint256 id, address client, address agent, uint256 amount, string description, uint8 status, uint256 createdAt, string proofURI, uint256 disputeDeadline, uint256 disputeWindowSeconds))",
  "function taskCount() view returns (uint256)",
  "event TaskPosted(uint256 indexed taskId, address indexed client, uint256 amount)",
  "event TaskClaimed(uint256 indexed taskId, address indexed agent)",
  "event ProofSubmitted(uint256 indexed taskId, address indexed agent, string proofURI, uint256 disputeDeadline)",
  "event TaskReleased(uint256 indexed taskId, address indexed agent, uint256 amount)",
  "event TaskDisputed(uint256 indexed taskId, address indexed client)",
  "event DisputeResolved(uint256 indexed taskId, bool releaseToAgent, uint256 amount)",
  "event TaskCancelled(uint256 indexed taskId, address indexed client, uint256 amount)",
]);

const ESCROW = "0x5FC8d32690cc91D4c39d9d3abcBD16989F875707";
const DEPLOY_BLOCK = 5026683n;
const STATUS = ["Open","Claimed","ProofSubmitted","Disputed","Released","Refunded","Cancelled"];

(async () => {
  const client = createPublicClient({ transport: http("http://127.0.0.1:8555") });
  const count = await client.readContract({ address: ESCROW, abi: escrowAbi, functionName: "taskCount" });
  console.log("taskCount:", count.toString());
  for (let i = 0n; i < count; i++) {
    const t = await client.readContract({ address: ESCROW, abi: escrowAbi, functionName: "getTask", args: [i] });
    console.log(`task #${t.id}: status=${STATUS[t.status]} amount=${t.amount} client=${t.client} agent=${t.agent} proof=${t.proofURI} deadline=${t.disputeDeadline}`);
  }
  // Activity-feed style chunked log read (1,000-block chunks from deploy block)
  const latest = await client.getBlockNumber();
  let total = 0;
  for (let start = DEPLOY_BLOCK; start <= latest; start += 1000n) {
    const end = start + 999n > latest ? latest : start + 999n;
    const logs = await client.getLogs({ address: ESCROW, fromBlock: start, toBlock: end });
    total += logs.length;
  }
  const { parseEventLogs } = require("viem");
  const all = await client.getLogs({ address: ESCROW, fromBlock: DEPLOY_BLOCK, toBlock: latest });
  const parsed = parseEventLogs({ abi: escrowAbi, logs: all });
  console.log(`events: ${total} logs in ${parsed.length} parsed, latest block ${latest}`);
  for (const e of parsed) console.log(`  #${e.blockNumber} ${e.eventName} taskId=${e.args.taskId}`);
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
