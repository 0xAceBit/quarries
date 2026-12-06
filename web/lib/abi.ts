import { parseAbi } from "viem";

/**
 * ABIs written out with viem's parseAbi (instead of importing the JSON
 * artifacts) so wagmi/viem infer exact argument and return types.
 * They match ~/workspace/agent-escrow/contracts/abi/*.json and the
 * contract sources; the JSON files are kept in lib/abi/ as reference.
 */
export const registryAbi = parseAbi([
  "function registerAgent(string name, address sessionKey)",
  "function updateSessionKey(address newSessionKey)",
  "function deactivateAgent()",
  "function resolveAgent(address caller) view returns (address)",
  "function agentOfSessionKey(address sessionKey) view returns (address)",
  "function isActiveAgent(address agent) view returns (bool)",
  "function sessionKeyOf(address agent) view returns (address)",
  "function agentName(address agent) view returns (string)",
  "event AgentRegistered(address indexed agent, string name, address indexed sessionKey)",
  "event SessionKeyUpdated(address indexed agent, address indexed oldSessionKey, address indexed newSessionKey)",
  "event AgentDeactivated(address indexed agent)",
]);

export const escrowAbi = parseAbi([
  "function postTask(string description, uint256 amount, uint256 disputeWindowSeconds) returns (uint256 taskId)",
  "function claimTask(uint256 taskId)",
  "function submitProof(uint256 taskId, string proofURI)",
  "function releaseTask(uint256 taskId)",
  "function disputeTask(uint256 taskId)",
  "function resolveDispute(uint256 taskId, bool releaseToAgent)",
  "function cancelTask(uint256 taskId)",
  "function getTask(uint256 taskId) view returns ((uint256 id, address client, address agent, uint256 amount, string description, uint8 status, uint256 createdAt, string proofURI, uint256 disputeDeadline, uint256 disputeWindowSeconds))",
  "function taskCount() view returns (uint256)",
  "function token() view returns (address)",
  "function registry() view returns (address)",
  "event TaskPosted(uint256 indexed taskId, address indexed client, uint256 amount)",
  "event TaskClaimed(uint256 indexed taskId, address indexed agent)",
  "event ProofSubmitted(uint256 indexed taskId, address indexed agent, string proofURI, uint256 disputeDeadline)",
  "event TaskReleased(uint256 indexed taskId, address indexed agent, uint256 amount)",
  "event TaskDisputed(uint256 indexed taskId, address indexed client)",
  "event DisputeResolved(uint256 indexed taskId, bool releaseToAgent, uint256 amount)",
  "event TaskCancelled(uint256 indexed taskId, address indexed client, uint256 amount)",
]);

/** Minimal ERC-20 ABI: only what the UI needs (balance, allowance, approve). */
export const erc20Abi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
] as const;
