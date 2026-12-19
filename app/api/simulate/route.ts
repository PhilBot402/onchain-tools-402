import { decodeErrorResult, type Hex } from "viem";
import { NextRequest, NextResponse } from "next/server";
import { evmClient, isEvmChain } from "@/lib/rpc";
import { accepts, discovery, paid } from "@/lib/x402";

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
  description: "Simulate an EVM call and estimate gas with revert decoding.",
  mimeType: "application/json",
  serviceName: "onchainTools402",
  tags: ["onchain", "evm", "utilities", "simulate"],
  extensions: discovery({
    bodyType: "json",
    input: {
      chain: "base",
      to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      data: "0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045",
    },
    inputSchema: {
      properties: {
        chain: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
        data: { type: "string" },
        value: { type: "string" },
        blockTag: { type: "string" },
      },
      required: ["chain", "to"],
    },
    output: {
      example: {
        success: true,
        chain: "base",
        gasUsed: "23456",
        returnData: "0x",
        revertReason: null,
      },
      schema: {
        type: "object",
        properties: {
          success: { type: "boolean" },
          chain: { type: "string" },
          gasUsed: { type: ["string", "null"] },
          returnData: { type: "string" },
          revertReason: { type: ["string", "null"] },
        },
      },
    },
  }),
}));
