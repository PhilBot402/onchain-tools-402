import { decodeErrorResult, type Hex } from "viem";
import { NextRequest, NextResponse } from "next/server";
import { evmClient, isEvmChain } from "@/lib/rpc";
import { accepts, discovery, paid, SERVICE_NAME, SERVICE_TAGS } from "@/lib/x402";

function decodeRevert(data: Hex | undefined) {
  if (!data || data === "0x") return null;
  try {
    const decoded = decodeErrorResult({ data });
    if (decoded.errorName === "Error") return String(decoded.args?.[0] ?? "Error");
    if (decoded.errorName === "Panic") return `Panic(${decoded.args?.[0]})`;
    return decoded.errorName;
  } catch {
    if (data.startsWith("0x08c379a2")) {
      try {
        return decodeErrorResult({
          data,
          abi: [{ type: "error", name: "Error", inputs: [{ type: "string", name: "message" }] }],
        }).args?.[0] as string;
      } catch {
        return data;
      }
    }
    return data;
  }
}

async function handle(request: NextRequest) {
  const body = (await request.json()) as {
    chain?: string;
    from?: string;
    to?: string;
    data?: string;
    value?: string;
    blockTag?: "latest" | "pending" | "safe" | "finalized";
  };
  if (!body.chain || !isEvmChain(body.chain) || !body.to) {
    return NextResponse.json({ error: "chain and to are required" }, { status: 400 });
  }
  const client = evmClient(body.chain);
  const tx = {
    account: body.from as Hex | undefined,
    to: body.to as Hex,
    data: (body.data ?? "0x") as Hex,
    value: body.value ? BigInt(body.value) : undefined,
    blockTag: body.blockTag ?? "latest",
  };
  const [call, gas] = await Promise.allSettled([client.call(tx), client.estimateGas(tx)]);
  if (call.status === "fulfilled") {
    return NextResponse.json({
      success: true,
      chain: body.chain,
      gasUsed: gas.status === "fulfilled" ? gas.value.toString() : null,
      returnData: call.value.data ?? "0x",
      revertReason: null,
    });
  }
  const err = call.reason as { data?: Hex; cause?: { data?: Hex }; shortMessage?: string };
  const revertData = err.data ?? err.cause?.data;
  return NextResponse.json({
    success: false,
    chain: body.chain,
    gasUsed: gas.status === "fulfilled" ? gas.value.toString() : null,
    returnData: revertData ?? "0x",
    revertReason: decodeRevert(revertData) ?? err.shortMessage ?? "execution reverted",
  });
}

export const POST = paid("POST /api/simulate", "/api/simulate", handle, () => ({
  accepts: accepts("$0.0016", "$0.002"),
  description: "Simulate an EVM contract call, estimate gas, and decode revert reasons.",
  mimeType: "application/json",
  serviceName: SERVICE_NAME,
  tags: SERVICE_TAGS,
  extensions: discovery({
    bodyType: "json",
    input: {
      chain: "base",
      from: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      data: "0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045",
    },
    inputSchema: {
      type: "object",
      properties: {
        chain: {
          type: "string",
          enum: ["base", "ethereum", "arbitrum", "optimism", "polygon"],
          description: "EVM chain to simulate against",
        },
        from: { type: "string", description: "Optional sender address" },
        to: { type: "string", description: "Contract or recipient address" },
        data: { type: "string", description: "0x-prefixed calldata; defaults to 0x" },
        value: { type: "string", description: "Optional wei value as a decimal string" },
        blockTag: {
          type: "string",
          enum: ["latest", "pending", "safe", "finalized"],
          description: "Block tag for the simulation; defaults to latest",
        },
      },
      required: ["chain", "to"],
    },
    output: {
      example: {
        success: true,
        chain: "base",
        gasUsed: "23456",
        returnData: "0x00000000000000000000000000000000000000000000000000000000000f4240",
        revertReason: null,
      },
      schema: {
        type: "object",
        required: ["success", "chain", "gasUsed", "returnData", "revertReason"],
        properties: {
          success: { type: "boolean", description: "True when the call did not revert" },
          chain: { type: "string", description: "Chain that was simulated" },
          gasUsed: { type: ["string", "null"], description: "Estimated gas as a decimal string, or null" },
          returnData: { type: "string", description: "0x-prefixed return or revert data" },
          revertReason: { type: ["string", "null"], description: "Decoded revert reason, or null on success" },
        },
      },
    },
  }),
}));
