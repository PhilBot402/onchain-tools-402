import { NextRequest, NextResponse } from "next/server";
import { setSettlementOverrides } from "@x402/next";
import { isRpcChain, rpcCall } from "@/lib/rpc";
import { accepts, discovery, isUptoPayment, paid, SERVICE_NAME, SERVICE_TAGS, usd } from "@/lib/x402";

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
  if (isUptoPayment(request)) {
    setSettlementOverrides(response, { amount: usagePrice(body) });
  }
  return response;
}

export async function POST(request: NextRequest, context: { params: Promise<{ chain: string }> }) {
  const { chain } = await context.params;
  return paid(`POST /api/rpc/${chain}`, "/api/rpc/[chain]", (req) => handle(req, chain), () => ({
    accepts: accepts("$0.0008", "$0.001", "$0.005"),
    description: "Proxy a JSON-RPC request to Base, Ethereum, Arbitrum, Optimism, Polygon, or Solana.",
    mimeType: "application/json",
    serviceName: SERVICE_NAME,
    tags: SERVICE_TAGS,
    extensions: discovery({
      bodyType: "json",
      pathParams: { chain },
      pathParamsSchema: {
        type: "object",
        properties: {
          chain: {
            type: "string",
            enum: ["base", "ethereum", "arbitrum", "optimism", "polygon", "solana"],
            description: "Chain to send the JSON-RPC request to",
          },
        },
        required: ["chain"],
      },
      input: { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] },
      inputSchema: {
        oneOf: [
          {
            type: "object",
            properties: {
              jsonrpc: { type: "string", description: "JSON-RPC version; typically 2.0" },
              id: { description: "Request id echoed in the response" },
              method: { type: "string", description: "JSON-RPC method name" },
              params: { type: "array", description: "JSON-RPC parameters" },
            },
            required: ["method"],
          },
          {
            type: "array",
            description: "Batch of JSON-RPC requests",
            items: {
              type: "object",
              properties: {
                jsonrpc: { type: "string" },
                id: {},
                method: { type: "string" },
                params: { type: "array" },
              },
              required: ["method"],
            },
          },
        ],
      },
      output: {
        example: { jsonrpc: "2.0", id: 1, result: "0x14a3c80" },
        schema: {
          oneOf: [
            {
              type: "object",
              properties: {
                jsonrpc: { type: "string" },
                id: {},
                result: { description: "Method result on success" },
                error: {
                  type: "object",
                  properties: {
                    code: { type: "number" },
                    message: { type: "string" },
                    data: {},
                  },
                },
              },
            },
            {
              type: "array",
              items: { type: "object" },
              description: "Batch JSON-RPC responses",
            },
          ],
        },
      },
    }),
  }))(request);
}
