import { defineChain, type Chain } from "viem";
import type { Address } from "viem";

/** Aevum testnet (live). Chain ID 44005, HTTPS-only RPC, legacy txs. */
export const aevumTestnet = defineChain({
  id: 44005,
  name: "Aevum Testnet",
  nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc-test.qday.info"] } },
  blockExplorers: {
    default: { name: "Aevum Explorer", url: "https://explorer-test.qday.info" },
  },
});

/** Local anvil fork of Aevum testnet. Chain ID 440050. */
export const aevumFork = defineChain({
  id: 440050,
  name: "Aevum Local Fork",
  nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8555"] } },
  blockExplorers: { default: { name: "Fork (no explorer)", url: "" } },
});

export type NetworkId = "aevum" | "fork";

export interface NetworkConfig {
  id: NetworkId;
  label: string;
  chain: Chain;
  registry: Address | null;
  escrow: Address | null;
  /** Block the escrow was deployed at; event reads start here. */
  deployBlock: bigint;
  hasExplorer: boolean;
}

function envAddress(v: string | undefined): Address | null {
  if (!v || v === "") return null;
  return v as Address;
}

export const TUSD8_ADDRESS: Address = (process.env.NEXT_PUBLIC_TUSD8 ??
  "0x456569838f1d43009A91ebA4263147Afd7233483") as Address;

export const NETWORKS: Record<NetworkId, NetworkConfig> = {
  aevum: {
    id: "aevum",
    label: "Aevum testnet",
    chain: aevumTestnet,
    registry: envAddress(process.env.NEXT_PUBLIC_REGISTRY_AEVUM),
    escrow: envAddress(process.env.NEXT_PUBLIC_ESCROW_AEVUM),
    deployBlock: BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM ?? "0"),
    hasExplorer: true,
  },
  fork: {
    id: "fork",
    label: "Local fork",
    chain: aevumFork,
    registry: envAddress(process.env.NEXT_PUBLIC_REGISTRY_FORK),
    escrow: envAddress(process.env.NEXT_PUBLIC_ESCROW_FORK),
    deployBlock: BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK ?? "0"),
    hasExplorer: false,
  },
};

/** Default network: the live Aevum testnet now that its addresses are set. */
export const DEFAULT_NETWORK: NetworkId = "aevum";

export function txUrl(network: NetworkConfig, hash: string): string | null {
  if (!network.hasExplorer) return null;
  const url = network.chain.blockExplorers?.default.url;
  if (!url) return null;
  return `${url}/tx/${hash}`;
}
