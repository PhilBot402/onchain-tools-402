import { decodeFunctionData, parseAbiItem, toFunctionSelector, type Hex } from "viem";
import { NextRequest, NextResponse } from "next/server";
import { COMMON_ABI } from "@/lib/abis";
import { accepts, discovery, paid, SERVICE_NAME, SERVICE_TAGS } from "@/lib/x402";

const SELECTORS = new Map(
  COMMON_ABI.map((item) => {
    const signature = `${item.name}(${item.inputs.map((input) => input.type).join(",")})`;
    return [toFunctionSelector(signature), { signature, abi: [item] }] as const;
  }),
);

async function decodeCalldata(data: Hex) {
  const selector = data.slice(0, 10);
  const local = SELECTORS.get(selector as `0x${string}`);
  if (local) {
    try {
      const decoded = decodeFunctionData({ abi: local.abi, data });
      return {
        selector,
        signature: local.signature,
        functionName: decoded.functionName,
        args: serialize(decoded.args ?? []),
        rawData: data,
      };
    } catch {
      return { selector, signature: local.signature, functionName: local.signature.split("(")[0], args: [], rawData: data };
    }
  }

  const lookup = await fetch(
    `https://api.openchain.xyz/signature-database/v1/lookup?function=${selector}&filter=true`,
  ).then((res) => res.json() as Promise<{ result?: { function?: Record<string, Array<{ name: string }>> } }>);
  const signature = lookup.result?.function?.[selector]?.[0]?.name ?? null;
  if (!signature) {
    return { selector, signature: null, functionName: null, args: [], rawData: data };
  }
  try {
    const decoded = decodeFunctionData({ abi: [parseAbiItem(`function ${signature}`)], data });
    return {
      selector,
      signature,
      functionName: decoded.functionName,
      args: serialize(decoded.args ?? []),
      rawData: data,
    };
  } catch {
    return { selector, signature, functionName: signature.split("(")[0], args: [], rawData: data };
  }
}

function serialize(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, serialize(v)]));
  }
  return value;
}

async function readInput(request: NextRequest) {
  if (request.method === "GET") {
    const data = request.nextUrl.searchParams.get("data") ?? "";
    return { data };
  }
  return (await request.json()) as { data?: string; to?: string; value?: string; chain?: string };
}

async function handle(request: NextRequest) {
  const input = await readInput(request);
  const data = input.data?.trim() ?? "";
  if (!/^0x[0-9a-fA-F]*$/.test(data) || data.length < 10) {
    return NextResponse.json({ error: "data must be 0x-prefixed calldata with a 4-byte selector" }, { status: 400 });
  }
  return NextResponse.json(await decodeCalldata(data as Hex));
}

const CALLDATA =
  "0xa9059cbb00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000003e8";

const output = {
  example: {
    selector: "0xa9059cbb",
    signature: "transfer(address,uint256)",
    functionName: "transfer",
    args: ["0x0000000000000000000000000000000000000001", "1000"],
    rawData: CALLDATA,
  },
  schema: {
    type: "object",
    required: ["selector", "signature", "functionName", "args", "rawData"],
    properties: {
      selector: { type: "string", description: "4-byte function selector" },
      signature: { type: ["string", "null"], description: "Resolved function signature, or null if unknown" },
      functionName: { type: ["string", "null"], description: "Function name, or null if unknown" },
      args: { type: "array", description: "Decoded arguments; integers are decimal strings" },
      rawData: { type: "string", description: "Original 0x-prefixed calldata" },
    },
  },
};

export const GET = paid("GET /api/calldata", "/api/calldata", handle, () => ({
  accepts: accepts("$0.0008", "$0.001"),
  description: "Decode EVM calldata into a function selector, signature, and arguments.",
  mimeType: "application/json",
  serviceName: SERVICE_NAME,
  tags: SERVICE_TAGS,
  extensions: discovery({
    input: { data: CALLDATA },
    inputSchema: {
      type: "object",
      properties: {
        data: { type: "string", description: "0x-prefixed calldata with a 4-byte selector" },
      },
      required: ["data"],
    },
    output,
  }),
}));

export const POST = paid("POST /api/calldata", "/api/calldata", handle, () => ({
  accepts: accepts("$0.0008", "$0.001"),
  description: "Decode EVM calldata into a function selector, signature, and arguments.",
  mimeType: "application/json",
  serviceName: SERVICE_NAME,
  tags: SERVICE_TAGS,
  extensions: discovery({
    bodyType: "json",
    input: { data: CALLDATA },
    inputSchema: {
      type: "object",
      properties: {
        data: { type: "string", description: "0x-prefixed calldata with a 4-byte selector" },
      },
      required: ["data"],
    },
    output,
  }),
}));
