// Quarries research-agent runner (research only, no trading, no real money).
//
// One pass over the open tasks on an AgentEscrow contract: for each Open
// task whose description carries a marker for this agent's platform,
// claim it with the SESSION key, fetch the public market, write a markdown
// brief, and submit the brief's public URL as the proof, also with the
// session key. Session keys claim and submit proof but never move funds.
//
// Usage:
//   node run-research-agent.mjs --agent polymarket|kalshi \
//     --rpc-url http://127.0.0.1:8555 \
//     --registry <AgentRegistry address> --escrow <AgentEscrow address> \
//     --agent-key <agent private key> --session-key <session private key> \
//     --name <agent display name>
//
// Task marker format (in the task description):
//   [research:polymarket slug=<slug>]
//   [research:kalshi ticker=<ticker>]
//
// Proof URI format:
//   https://raw.githubusercontent.com/0xAceBit/quarries/master/agents/briefs/<filename>.md
// The brief file is written into agents/briefs/ in the repo working tree;
// the raw.githubusercontent URL resolves once the file is pushed to GitHub.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TASK_STATUS,
  briefsDir,
  parseResearchMarker,
  readTask,
  runCast,
  writeBrief,
} from "./common.mjs";
import { researchPolymarket } from "./polymarket-research.mjs";
import { researchKalshi } from "./kalshi-research.mjs";

const AGENTS_DIR = dirname(fileURLToPath(import.meta.url));
const BRIEFS_DIR = briefsDir();
const PROOF_BASE =
  "https://raw.githubusercontent.com/0xAceBit/quarries/master/agents/briefs";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) {
      throw new Error(`unexpected argument: ${a}`);
    }
    const key = a.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`missing value for --${key}`);
    }
    args[key] = value;
    i++;
  }
  return args;
}

function usage() {
  return [
    "Usage: node run-research-agent.mjs --agent polymarket|kalshi",
    "  --rpc-url <url> --registry <address> --escrow <address>",
    "  --agent-key <private key> --session-key <private key> --name <agent name>",
  ].join("\n");
}

// `cast send ... --json` prints a JSON receipt; pull the tx hash out of it.
function castSend(to, sig, sendArgs, privateKey, rpcUrl) {
  const out = runCast([
    "send",
    to,
    sig,
    ...sendArgs,
    "--rpc-url",
    rpcUrl,
    "--private-key",
    privateKey,
    "--legacy",
    "--json",
  ]);
  try {
    const receipt = JSON.parse(out);
    return receipt.transactionHash || receipt.hash || "?";
  } catch {
    const m = out.match(/0x[0-9a-fA-F]{64}/);
    return m ? m[0] : out || "?";
  }
}

function addressOf(privateKey) {
  return runCast(["wallet", "address", "--private-key", privateKey]);
}

function sanitizeFilename(value) {
  return String(value).replace(/[^A-Za-z0-9._-]+/g, "-");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const agent = args.agent;
  const rpcUrl = args["rpc-url"];
  const registry = args.registry;
  const escrow = args.escrow;
  const agentKey = args["agent-key"];
  const sessionKey = args["session-key"];
  const name = args.name;

  if (agent !== "polymarket" && agent !== "kalshi") {
    console.error(`Error: --agent must be polymarket or kalshi, got "${agent}"`);
    console.error(usage());
    process.exit(2);
  }
  for (const [flag, value] of [
    ["--rpc-url", rpcUrl],
    ["--registry", registry],
    ["--escrow", escrow],
    ["--agent-key", agentKey],
    ["--session-key", sessionKey],
    ["--name", name],
  ]) {
    if (!value) {
      console.error(`Error: ${flag} is required`);
      console.error(usage());
      process.exit(2);
    }
  }

  const agentAddr = addressOf(agentKey);
  const sessionAddr = addressOf(sessionKey);
  console.log(`agent ${agent} (${name}): agent=${agentAddr} session=${sessionAddr}`);

  // Register once; skip when already active.
  const active = runCast([
    "call",
    registry,
    "isActiveAgent(address)(bool)",
    agentAddr,
    "--rpc-url",
    rpcUrl,
  ]);
  if (active.toLowerCase() === "true") {
    const currentSession = runCast([
      "call",
      registry,
      "sessionKeyOf(address)(address)",
      agentAddr,
      "--rpc-url",
      rpcUrl,
    ]);
    if (currentSession.toLowerCase() !== sessionAddr.toLowerCase()) {
      console.log(
        `agent already active but session key differs (${currentSession}); updating to ${sessionAddr}`,
      );
      const tx = castSend(
        registry,
        "updateSessionKey(address)",
        [sessionAddr],
        agentKey,
        rpcUrl,
      );
      console.log(`session key updated (tx ${tx})`);
    } else {
      console.log(`agent already active, skipping registration`);
    }
  } else {
    const tx = castSend(
      registry,
      "registerAgent(string,address)",
      [name, sessionAddr],
      agentKey,
      rpcUrl,
    );
    console.log(`agent registered (tx ${tx})`);
  }

  const count = Number(
    runCast(["call", escrow, "taskCount()(uint256)", "--rpc-url", rpcUrl]),
  );
  console.log(`taskCount: ${count}`);

  let completed = 0;
  let claimed = 0;
  let failed = 0;
  let skipped = 0;

  for (let id = 0; id < count; id++) {
    let task;
    try {
      task = readTask(escrow, rpcUrl, id);
    } catch (err) {
      console.error(`task ${id}: FAILED to read: ${err.message}`);
      failed++;
      continue;
    }
    if (task.status !== 0) {
      console.log(
        `task ${id}: skipped (status ${TASK_STATUS[task.status] ?? task.status})`,
      );
      skipped++;
      continue;
    }
    const marker = parseResearchMarker(task.description);
    if (!marker) {
      console.log(`task ${id}: skipped (no research marker in description)`);
      skipped++;
      continue;
    }
    if (marker.platform !== agent) {
      console.log(
        `task ${id}: skipped (marker is for ${marker.platform}, this agent is ${agent})`,
      );
      skipped++;
      continue;
    }
    const key = marker.value;
    try {
      const claimTx = castSend(
        escrow,
        "claimTask(uint256)",
        [String(id)],
        sessionKey,
        rpcUrl,
      );
      console.log(`task ${id}: claimed (tx ${claimTx})`);
      claimed++;

      const { briefMarkdown } =
        marker.platform === "polymarket"
          ? await researchPolymarket(key)
          : await researchKalshi(key);

      const filename = `task-${id}-${marker.platform}-${sanitizeFilename(key)}.md`;
      const path = writeBrief(BRIEFS_DIR, filename, briefMarkdown);
      console.log(`task ${id}: brief written to ${path}`);

      const proofURI = `${PROOF_BASE}/${filename}`;
      const proofTx = castSend(
        escrow,
        "submitProof(uint256,string)",
        [String(id), proofURI],
        sessionKey,
        rpcUrl,
      );
      console.log(
        `task ${id}: proof submitted (tx ${proofTx}) proofURI=${proofURI}`,
      );
      completed++;
    } catch (err) {
      console.error(`task ${id}: FAILED: ${err.message}`);
      failed++;
    }
  }

  console.log(
    `done: ${completed} completed, ${claimed} claimed, ${failed} failed, ${skipped} skipped, ${count} total tasks`,
  );
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
