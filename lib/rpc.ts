import {
  createPublicClient,
  fallback,
  http,
  type Chain,
  type PublicClient,
} from "viem";
import { arbitrum, base, mainnet, optimism, polygon } from "viem/chains";

export const EVM_CHAINS = ["base", "ethereum", "arbitrum", "optimism", "polygon"] as const;
export const CHAINS = [...EVM_CHAINS, "solana"] as const;
export type EvmChain = (typeof EVM_CHAINS)[number];
export type RpcChain = (typeof CHAINS)[number];

const VIEM_CHAIN: Record<EvmChain, Chain> = {
  base,
  ethereum: mainnet,
  arbitrum,
  optimism,
  polygon,
};

const PUBLIC_RPC: Record<RpcChain, string> = {
  base: "https://mainnet.base.org",
  ethereum: "https://ethereum-rpc.publicnode.com",
  arbitrum: "https://arb1.arbitrum.io/rpc",
  optimism: "https://mainnet.optimism.io",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  solana: "https://api.mainnet-beta.solana.com",
};

const ENV_PREFIX: Record<RpcChain, string> = {
  base: "BASE",
  ethereum: "ETHEREUM",
  arbitrum: "ARBITRUM",
  optimism: "OPTIMISM",
  polygon: "POLYGON",
  solana: "SOLANA",
};

export function isEvmChain(value: string): value is EvmChain {
  return (EVM_CHAINS as readonly string[]).includes(value);
}

export function isRpcChain(value: string): value is RpcChain {
  return (CHAINS as readonly string[]).includes(value);
}

export function rpcUrls(chain: RpcChain): string[] {
  const prefix = ENV_PREFIX[chain];
  const urls = [
    process.env[`RPC_${prefix}_PRIMARY`],
    process.env[`RPC_${prefix}_SECONDARY`],
    PUBLIC_RPC[chain],
  ]
    .map((url) => url?.trim())
    .filter((url): url is string => Boolean(url));
  return [...new Set(urls)];
}

export function evmClient(chain: EvmChain): PublicClient {
  return createPublicClient({
    chain: VIEM_CHAIN[chain],
    transport: fallback(
      rpcUrls(chain).map((url, i) => http(url, { timeout: i === rpcUrls(chain).length - 1 ? 10_000 : 5_000 })),
    ),
  });
}

export async function rpcCall(chain: RpcChain, body: unknown): Promise<unknown> {
  const urls = rpcUrls(chain);
  let lastError: unknown;
  for (let i = 0; i < urls.length; i++) {
    const timeout = i === urls.length - 1 ? 10_000 : 5_000;
    try {
      const res = await fetch(urls[i], {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      const json = (await res.json()) as { error?: { code?: number } } | Array<{ error?: { code?: number } }>;
      if (!Array.isArray(json) && json?.error && isTransportRpcError(json.error.code)) {
        lastError = json.error;
        continue;
      }
      return json;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("RPC request failed");
}

function isTransportRpcError(code: number | undefined) {
  return code === -32000 || code === -32002 || code === -32005 || code === -32603;
}
