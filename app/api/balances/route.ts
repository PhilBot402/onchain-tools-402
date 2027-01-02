import { formatUnits } from "viem";
import { NextRequest, NextResponse } from "next/server";
import { setSettlementOverrides } from "@x402/next";
import { ERC20_ABI, MULTICALL3_ABI } from "@/lib/abis";
import { resolveEvmAddress } from "@/lib/address";
import { EVM_CHAINS, evmClient, isEvmChain, type EvmChain } from "@/lib/rpc";
import { NATIVE_SYMBOL, STABLES } from "@/lib/tokens";
import { accepts, discovery, isUptoPayment, paid, SERVICE_NAME, SERVICE_TAGS, usd } from "@/lib/x402";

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
  const addressRaw = request.nextUrl.searchParams.get("address")?.trim() ?? "";
  if (!addressRaw) {
    return NextResponse.json({ error: "address is required" }, { status: 400 });
  }
  const address = await resolveEvmAddress(addressRaw);
  if (!address) {
    return NextResponse.json(
      { error: "address must be an EVM address, ENS name, or Basename" },
      { status: 400 },
    );
  }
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
  if (isUptoPayment(request)) {
    setSettlementOverrides(response, { amount: usd(chains.length * 0.001) });
  }
  return response;
}

export const GET = paid("GET /api/balances", "/api/balances", handle, () => ({
  accepts: accepts("$0.0016", "$0.002", "$0.005"),
  description: "Return native and stablecoin balances for an EVM address, ENS name, or Basename across supported chains.",
  mimeType: "application/json",
  serviceName: SERVICE_NAME,
  tags: SERVICE_TAGS,
  extensions: discovery({
    input: { address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", chains: "base,ethereum" },
    inputSchema: {
      type: "object",
      properties: {
        address: {
          type: "string",
          description: "EVM address, ENS name ending in .eth, or Basename ending in .base.eth",
        },
        chains: {
          type: "string",
          description: "Comma-separated chains: base, ethereum, arbitrum, optimism, polygon. Defaults to all.",
        },
      },
      required: ["address"],
    },
    output: {
      example: {
        address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
        chains: [
          {
            chain: "base",
            native: { symbol: "ETH", balance: "0.0123", raw: "12300000000000000" },
            tokens: [
              {
                symbol: "USDC",
                address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
                decimals: 6,
                balance: "10.5",
                raw: "10500000",
              },
              {
                symbol: "USDT",
                address: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2",
                decimals: 6,
                balance: "0",
                raw: "0",
              },
              {
                symbol: "DAI",
                address: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
                decimals: 18,
                balance: "0",
                raw: "0",
              },
            ],
          },
          {
            chain: "ethereum",
            native: { symbol: "ETH", balance: "1.5", raw: "1500000000000000000" },
            tokens: [
              {
                symbol: "USDC",
                address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
                decimals: 6,
                balance: "25",
                raw: "25000000",
              },
              {
                symbol: "USDT",
                address: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
                decimals: 6,
                balance: "0",
                raw: "0",
              },
              {
                symbol: "DAI",
                address: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
                decimals: 18,
                balance: "0",
                raw: "0",
              },
              {
                symbol: "USDS",
                address: "0xdC035D45d973E3EC169d2276DDab16f1e407384F",
                decimals: 18,
                balance: "0",
                raw: "0",
              },
            ],
          },
        ],
        totals: { nativeBySymbol: { ETH: "1.5123" }, stablecoinsUsd: "35.500000" },
      },
      schema: {
        type: "object",
        required: ["address", "chains", "totals"],
        properties: {
          address: { type: "string", description: "Checksummed EVM address that was queried" },
          chains: {
            type: "array",
            description: "Per-chain native and stablecoin balances",
            items: {
              type: "object",
              required: ["chain", "native", "tokens"],
              properties: {
                chain: {
                  type: "string",
                  enum: ["base", "ethereum", "arbitrum", "optimism", "polygon"],
                },
                native: {
                  type: "object",
                  required: ["symbol", "balance", "raw"],
                  properties: {
                    symbol: { type: "string", enum: ["ETH", "POL"] },
                    balance: { type: "string", description: "Human-readable native balance" },
                    raw: { type: "string", description: "Native balance in wei" },
                  },
                },
                tokens: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["symbol", "address", "decimals", "balance", "raw"],
                    properties: {
                      symbol: { type: "string", enum: ["USDC", "USDT", "DAI", "USDS"] },
                      address: { type: "string" },
                      decimals: { type: "number" },
                      balance: { type: "string" },
                      raw: { type: "string" },
                    },
                  },
                },
              },
            },
          },
          totals: {
            type: "object",
            required: ["nativeBySymbol", "stablecoinsUsd"],
            properties: {
              nativeBySymbol: {
                type: "object",
                additionalProperties: { type: "string" },
                description: "Native balances summed by symbol",
              },
              stablecoinsUsd: { type: "string", description: "Sum of stablecoin balances as a USD decimal string" },
            },
          },
        },
      },
    },
  }),
}));
