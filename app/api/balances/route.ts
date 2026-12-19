import { formatUnits, getAddress, isAddress } from "viem";
import { NextRequest, NextResponse } from "next/server";
import { setSettlementOverrides } from "@x402/next";
import { ERC20_ABI, MULTICALL3_ABI } from "@/lib/abis";
import { EVM_CHAINS, evmClient, isEvmChain, type EvmChain } from "@/lib/rpc";
import { NATIVE_SYMBOL, STABLES } from "@/lib/tokens";
import { accepts, discovery, paid, usd } from "@/lib/x402";

const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

function parseChains(raw: string | null): EvmChain[] {
  if (!raw) return [...EVM_CHAINS];
  const chains = raw
    .split(",")
    .map((item) => item.trim())
    .filter(isEvmChain);
  return chains.length ? [...new Set(chains)] : [...EVM_CHAINS];
}

async function chainBalances(chain: EvmChain, address: `0x${string}`) {
  const client = evmClient(chain);
  const stables = STABLES[chain];
  const [nativeResults, tokenResults] = await Promise.all([
    client.multicall({
      multicallAddress: MULTICALL3,
      allowFailure: true,
      contracts: [{ address: MULTICALL3, abi: MULTICALL3_ABI, functionName: "getEthBalance", args: [address] }],
    }),
    client.multicall({
      multicallAddress: MULTICALL3,
      allowFailure: true,
      contracts: stables.map((token) => ({
        address: token.address,
        abi: ERC20_ABI,
        functionName: "balanceOf" as const,
        args: [address],
      })),
    }),
  ]);

  const nativeRaw = nativeResults[0]?.status === "success" ? nativeResults[0].result : 0n;
  const tokens = stables.map((token, i) => {
    const raw = tokenResults[i]?.status === "success" ? tokenResults[i].result : 0n;
    return {
      symbol: token.symbol,
      address: token.address,
      decimals: token.decimals,
      balance: formatUnits(raw, token.decimals),
      raw: raw.toString(),
    };
  });
  return {
    chain,
    native: {
      symbol: NATIVE_SYMBOL[chain],
      balance: formatUnits(nativeRaw, 18),
      raw: nativeRaw.toString(),
    },
    tokens,
  };
}

async function handle(request: NextRequest) {
  const addressRaw = request.nextUrl.searchParams.get("address") ?? "";
  if (!isAddress(addressRaw)) {
    return NextResponse.json({ error: "address is required" }, { status: 400 });
  }
  const address = getAddress(addressRaw);
  const chains = parseChains(request.nextUrl.searchParams.get("chains"));
  const results = await Promise.all(chains.map((chain) => chainBalances(chain, address)));

  const nativeBySymbol: Record<string, string> = {};
  let stablecoinsUsd = 0;
  for (const result of results) {
    nativeBySymbol[result.native.symbol] = (
      Number(nativeBySymbol[result.native.symbol] ?? 0) + Number(result.native.balance)
    ).toString();
    for (const token of result.tokens) stablecoinsUsd += Number(token.balance);
  }

  const response = NextResponse.json({
    address,
    chains: results,
    totals: { nativeBySymbol, stablecoinsUsd: stablecoinsUsd.toFixed(6) },
  });
  setSettlementOverrides(response, { amount: usd(chains.length * 0.001) });
  return response;
}

export const GET = paid("GET /api/balances", "/api/balances", handle, () => ({
  accepts: accepts("$0.0016", "$0.002", "$0.005"),
  description: "Fetch native and stablecoin balances across EVM chains.",
  mimeType: "application/json",
  serviceName: "onchainTools402",
  tags: ["onchain", "evm", "utilities", "balances"],
  extensions: discovery({
    input: { address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", chains: "base,ethereum" },
    inputSchema: {
      properties: {
        address: { type: "string" },
        chains: { type: "string" },
      },
      required: ["address"],
    },
    output: {
      example: {
        address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
        chains: [{ chain: "base", native: { symbol: "ETH", balance: "1.0", raw: "1000000000000000000" }, tokens: [] }],
        totals: { nativeBySymbol: { ETH: "1.0" }, stablecoinsUsd: "0.000000" },
      },
      schema: {
        type: "object",
        properties: {
          address: { type: "string" },
          chains: { type: "array" },
          totals: { type: "object" },
        },
      },
    },
  }),
}));
