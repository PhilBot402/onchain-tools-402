import { encodePacked, getAddress, isAddress, keccak256, namehash, toCoinType } from "viem";
import { base } from "viem/chains";
import { normalize } from "viem/ens";
import { NextRequest, NextResponse } from "next/server";
import { L2_RESOLVER_ABI } from "@/lib/abis";
import { evmClient } from "@/lib/rpc";
import { LABELS } from "@/lib/tokens";
import { accepts, discovery, paid, SERVICE_NAME, SERVICE_TAGS } from "@/lib/x402";

const L2_RESOLVER = "0xC6d566A56A1aFf6508b41f6c90ff131615583BCD" as const;
const BASE_REVERSE_NODE = namehash("80002105.reverse");

function basenameReverseNode(address: string) {
  const label = keccak256(encodePacked(["string"], [address.toLowerCase().slice(2)]));
  return keccak256(encodePacked(["bytes32", "bytes32"], [BASE_REVERSE_NODE, label]));
}

async function handle(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("query")?.trim() ?? "";
  if (!query) return NextResponse.json({ error: "query is required" }, { status: 400 });

  const ethereum = evmClient("ethereum");
  const baseClient = evmClient("base");

  if (isAddress(query)) {
    const address = getAddress(query);
    const [ens, basename] = await Promise.all([
      ethereum.getEnsName({ address }).catch(() => null),
      ethereum.getEnsName({ address, coinType: toCoinType(base.id) }).catch(() => null),
    ]);
    let resolvedBasename = basename;
    if (!resolvedBasename) {
      resolvedBasename = await baseClient
        .readContract({
          address: L2_RESOLVER,
          abi: L2_RESOLVER_ABI,
          functionName: "name",
          args: [basenameReverseNode(address)],
        })
        .catch(() => null);
    }
    return NextResponse.json({
      query,
      vm: "evm",
      address,
      ens: ens ?? null,
      basename: resolvedBasename && resolvedBasename.endsWith(".base.eth") ? resolvedBasename : resolvedBasename,
      label: LABELS[address.toLowerCase()] ?? null,
    });
  }

  const name = query.toLowerCase();
  if (name.endsWith(".base.eth")) {
    const address =
      (await baseClient
        .readContract({
          address: L2_RESOLVER,
          abi: L2_RESOLVER_ABI,
          functionName: "addr",
          args: [namehash(normalize(name))],
        })
        .catch(() => null)) ??
      (await ethereum.getEnsAddress({ name: normalize(name) }).catch(() => null));
    return NextResponse.json({
      query,
      vm: "evm",
      address: address && address !== "0x0000000000000000000000000000000000000000" ? getAddress(address) : null,
      ens: null,
      basename: name,
      label: address ? (LABELS[address.toLowerCase()] ?? null) : null,
    });
  }

  if (name.endsWith(".eth")) {
    const address = await ethereum.getEnsAddress({ name: normalize(name) }).catch(() => null);
    return NextResponse.json({
      query,
      vm: "evm",
      address: address ? getAddress(address) : null,
      ens: name,
      basename: null,
      label: address ? (LABELS[address.toLowerCase()] ?? null) : null,
    });
  }

  return NextResponse.json({ error: "query must be an EVM address, ENS name, or Basename" }, { status: 400 });
}

export const GET = paid("GET /api/resolve", "/api/resolve", handle, () => ({
  accepts: accepts("$0.0008", "$0.001"),
  description: "Resolve ENS names, Basenames, and reverse records for EVM addresses.",
  mimeType: "application/json",
  serviceName: SERVICE_NAME,
  tags: SERVICE_TAGS,
  extensions: discovery({
    input: { query: "vitalik.eth" },
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "EVM address, ENS name ending in .eth, or Basename ending in .base.eth",
        },
      },
      required: ["query"],
    },
    output: {
      example: {
        query: "vitalik.eth",
        vm: "evm",
        address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
        ens: "vitalik.eth",
        basename: null,
        label: null,
      },
      schema: {
        type: "object",
        required: ["query", "vm", "address", "ens", "basename", "label"],
        properties: {
          query: { type: "string", description: "Original query string" },
          vm: { type: "string", enum: ["evm"], description: "Virtual machine family" },
          address: { type: ["string", "null"], description: "Checksummed EVM address, or null if unresolved" },
          ens: { type: ["string", "null"], description: "ENS name, or null" },
          basename: { type: ["string", "null"], description: "Basename, or null" },
          label: { type: ["string", "null"], description: "Known contract label, or null" },
        },
      },
    },
  }),
}));
