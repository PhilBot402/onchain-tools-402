import { NextRequest, NextResponse } from "next/server";
import { resolveEvmAddress } from "@/lib/address";
import { isEvmChain, type EvmChain } from "@/lib/rpc";
import { accepts, discovery, paid, SERVICE_NAME, SERVICE_TAGS } from "@/lib/x402";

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
  const from = await resolveEvmAddress(body.from);
  const to = await resolveEvmAddress(body.to);
  if (!from || !to) {
    return NextResponse.json(
      { error: "from and to must be an EVM address, ENS name, or Basename" },
      { status: 400 },
    );
  }

  const payload: Record<string, unknown> = {
    network_id: NETWORK_ID[body.chain],
    from,
    to,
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
  description: "Simulate an EVM transaction and return asset changes, logs, state diffs, and a call trace.",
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
        from: { type: "string", description: "Sender EVM address, ENS name, or Basename" },
        to: { type: "string", description: "Contract or recipient EVM address, ENS name, or Basename" },
        data: { type: "string", description: "0x-prefixed calldata; defaults to 0x" },
        value: { type: "string", description: "Optional wei value as a decimal string" },
        gas: { type: "number", description: "Optional gas limit; defaults to 8000000" },
        blockNumber: { type: "number", description: "Optional block number to simulate at" },
        stateOverrides: { type: "object", description: "Optional state overrides keyed by address" },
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
        callTrace: {
          type: "CALL",
          from: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
          to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
          input: "0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045",
          output: "0x00000000000000000000000000000000000000000000000000000000000f4240",
          gasUsed: 23456,
        },
      },
      schema: {
        type: "object",
        required: [
          "success",
          "chain",
          "gasUsed",
          "status",
          "revertReason",
          "assetChanges",
          "stateDiffs",
          "logs",
          "callTrace",
        ],
        properties: {
          success: { type: "boolean", description: "True when the transaction succeeded" },
          chain: { type: "string", description: "Chain that was simulated" },
          gasUsed: { type: ["string", "null"], description: "Gas used as a decimal string, or null" },
          status: { type: "string", enum: ["success", "reverted"], description: "Execution status" },
          revertReason: { type: ["string", "null"], description: "Revert reason, or null on success" },
          assetChanges: { type: "array", description: "Asset balance changes observed during simulation" },
          stateDiffs: { type: "array", description: "Storage and balance state diffs" },
          logs: { type: "array", description: "Event logs emitted during simulation" },
          callTrace: { description: "Nested call trace, or null if unavailable" },
        },
      },
    },
  }),
}));
