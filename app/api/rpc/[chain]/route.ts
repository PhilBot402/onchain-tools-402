import { NextRequest, NextResponse } from "next/server";
import { setSettlementOverrides } from "@x402/next";
import { isRpcChain, rpcCall } from "@/lib/rpc";
import { accepts, discovery, paid, usd } from "@/lib/x402";

const HEAVY = /^(eth_getLogs|eth_call|eth_estimateGas|debug_|trace_)/;

function usagePrice(body: unknown) {
  const calls = Array.isArray(body) ? body : [body];
  let amount = 0;
  for (const call of calls) {
    const method = typeof call === "object" && call && "method" in call ? String(call.method) : "";
    amount += HEAVY.test(method) ? 0.002 : 0.001;
  }
  if (calls.length > 1) amount = Math.max(amount, 0.001 * calls.length);
  return usd(amount);
}

async function handle(request: NextRequest, chain: string) {
  if (!isRpcChain(chain)) {
    return NextResponse.json({ error: "unsupported chain" }, { status: 400 });
  }
  const body = await request.json();
  const result = await rpcCall(chain, body);
  const response = NextResponse.json(result);
  setSettlementOverrides(response, { amount: usagePrice(body) });
  return response;
}

export async function POST(request: NextRequest, context: { params: Promise<{ chain: string }> }) {
  const { chain } = await context.params;
  return paid(`POST /api/rpc/${chain}`, "/api/rpc/[chain]", (req) => handle(req, chain), () => ({
    accepts: accepts("$0.0008", "$0.001", "$0.005"),
    description: "Proxy a JSON-RPC request to the selected chain.",
    mimeType: "application/json",
    serviceName: "onchainTools402",
    tags: ["onchain", "evm", "solana", "utilities", "rpc"],
    extensions: discovery({
      bodyType: "json",
      pathParams: { chain },
      pathParamsSchema: { properties: { chain: { type: "string" } }, required: ["chain"] },
      input: { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] },
      inputSchema: {
        properties: {
          jsonrpc: { type: "string" },
          id: {},
          method: { type: "string" },
          params: { type: "array" },
        },
        required: ["method"],
      },
      output: {
        example: { jsonrpc: "2.0", id: 1, result: "0x14a3c80" },
        schema: { type: "object" },
      },
    }),
  }))(request);
}
