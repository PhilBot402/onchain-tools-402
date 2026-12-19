import { NextRequest, NextResponse } from "next/server";
import { isEvmChain, type EvmChain } from "@/lib/rpc";
import { accepts, discovery, paid } from "@/lib/x402";

const NETWORK_ID: Record<EvmChain, string> = {
  ethereum: "1",
  optimism: "10",
  polygon: "137",
  base: "8453",
  arbitrum: "42161",
};

function configured() {
  return Boolean(
    process.env.TENDERLY_ACCESS_KEY?.trim() &&
      process.env.TENDERLY_ACCOUNT?.trim() &&
      process.env.TENDERLY_PROJECT?.trim(),
  );
}

async function handle(request: NextRequest) {
  if (!configured()) {
    return NextResponse.json({ error: "Deep simulation provider not configured" }, { status: 503 });
  }
  const body = (await request.json()) as {
    chain?: string;
    from?: string;
    to?: string;
    data?: string;
    value?: string;
    gas?: number;
    blockNumber?: number;
    stateOverrides?: Record<string, unknown>;
  };
  if (!body.chain || !isEvmChain(body.chain) || !body.from || !body.to) {
    return NextResponse.json({ error: "chain, from, and to are required" }, { status: 400 });
  }

  const payload: Record<string, unknown> = {
    network_id: NETWORK_ID[body.chain],
    from: body.from,
    to: body.to,
    input: body.data ?? "0x",
    value: body.value ?? "0",
    gas: body.gas ?? 8_000_000,
    save: false,
    save_if_fails: false,
    simulation_type: "full",
  };
  if (typeof body.blockNumber === "number") payload.block_number = body.blockNumber;
  if (body.stateOverrides) payload.state_objects = body.stateOverrides;

  const res = await fetch(
    `https://api.tenderly.co/api/v1/account/${process.env.TENDERLY_ACCOUNT}/project/${process.env.TENDERLY_PROJECT}/simulate`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Access-Key": process.env.TENDERLY_ACCESS_KEY ?? "",
      },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    return NextResponse.json({ error: "Deep simulation failed" }, { status: 502 });
  }
  const json = (await res.json()) as {
    transaction?: {
      status?: boolean;
      error_message?: string;
      gas_used?: number;
      transaction_info?: {
        asset_changes?: unknown;
        state_diff?: unknown;
        logs?: unknown;
        call_trace?: unknown;
      };
      call_trace?: unknown;
    };
  };
  const tx = json.transaction ?? {};
  const info = tx.transaction_info ?? {};
  return NextResponse.json({
    success: Boolean(tx.status),
    chain: body.chain,
    gasUsed: tx.gas_used != null ? String(tx.gas_used) : null,
    status: tx.status ? "success" : "reverted",
    revertReason: tx.status ? null : (tx.error_message ?? "execution reverted"),
    assetChanges: info.asset_changes ?? [],
    stateDiffs: info.state_diff ?? [],
    logs: info.logs ?? [],
    callTrace: info.call_trace ?? tx.call_trace ?? null,
  });
}

export const POST = paid("POST /api/trace", "/api/trace", handle, () => ({
  accepts: accepts("$0.008", "$0.01"),
  description: "Deep-simulate an EVM transaction and return traces, logs, and state diffs.",
  mimeType: "application/json",
  serviceName: "onchainTools402",
  tags: ["onchain", "evm", "utilities", "trace"],
  extensions: discovery({
    bodyType: "json",
    input: {
      chain: "base",
      from: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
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
        gas: { type: "number" },
        blockNumber: { type: "number" },
        stateOverrides: { type: "object" },
      },
      required: ["chain", "from", "to"],
    },
    output: {
      example: {
        success: true,
        chain: "base",
        gasUsed: "23456",
        status: "success",
        revertReason: null,
        assetChanges: [],
        stateDiffs: [],
        logs: [],
        callTrace: {},
      },
      schema: {
        type: "object",
        properties: {
          success: { type: "boolean" },
          chain: { type: "string" },
          gasUsed: { type: ["string", "null"] },
          status: { type: "string" },
          revertReason: { type: ["string", "null"] },
          assetChanges: { type: "array" },
          stateDiffs: { type: "array" },
          logs: { type: "array" },
          callTrace: {},
        },
      },
    },
  }),
}));
