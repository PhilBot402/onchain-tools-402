import {
  getAddress,
  namehash,
  zeroAddress,
  type Address,
  type PublicClient,
} from "viem";
import { normalize } from "viem/ens";

const ENS_REGISTRY = "0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e" as const;
const ETH_REGISTRY = "0xf60aba43e1f7f3dab1186ff03b561401c9df85e2" as const;
const ENS_V1_RESOLVER = "0x394D8EB4a4fDF599384DeAb25F31d111d755c398" as const;
const ETH_REGISTRY_ABI = [
  {
    type: "function",
    name: "getResolver",
    stateMutability: "view",
    inputs: [{ name: "label", type: "string" }],
    outputs: [{ type: "address" }],
  },
] as const;
const REGISTRY_ABI = [
  {
    type: "function",
    name: "resolver",
    stateMutability: "view",
    inputs: [{ name: "node", type: "bytes32" }],
    outputs: [{ type: "address" }],
  },
] as const;
const ADDR_ABI = [
  {
    type: "function",
    name: "addr",
    stateMutability: "view",
    inputs: [{ name: "node", type: "bytes32" }],
    outputs: [{ type: "address" }],
  },
] as const;

function checksumOrNull(address: string | null | undefined): Address | null {
  if (!address || address.toLowerCase() === zeroAddress) return null;
  return getAddress(address);
}

async function v1Resolver(client: PublicClient, name: string): Promise<Address | null> {
  const labels = name.split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    const candidate = labels.slice(i).join(".");
    const resolver = await client
      .readContract({
        address: ENS_REGISTRY,
        abi: REGISTRY_ABI,
        functionName: "resolver",
        args: [namehash(candidate)],
      })
      .catch(() => null);
    if (resolver && resolver !== zeroAddress) return getAddress(resolver);
  }
  return null;
}

async function v1FallbackAllowed(client: PublicClient, name: string) {
  if (!name.endsWith(".eth") || name.split(".").length !== 2) return true;
  const resolver = await client
    .readContract({
      address: ETH_REGISTRY,
      abi: ETH_REGISTRY_ABI,
      functionName: "getResolver",
      args: [name.slice(0, -4)],
    })
    .catch(() => null);
  if (!resolver || resolver === zeroAddress) return true;
  return resolver.toLowerCase() === ENS_V1_RESOLVER.toLowerCase();
}

async function resolveEnsAddressV1(client: PublicClient, name: string): Promise<Address | null> {
  if (!(await v1FallbackAllowed(client, name))) return null;
  const resolver = await v1Resolver(client, name);
  if (!resolver) return null;
  const address = await client
    .readContract({
      address: resolver,
      abi: ADDR_ABI,
      functionName: "addr",
      args: [namehash(name)],
    })
    .catch(() => null);
  return checksumOrNull(address);
}

export async function resolveEnsAddress(client: PublicClient, name: string): Promise<Address | null> {
  const normalized = normalize(name);
  const universal = await client.getEnsAddress({ name: normalized }).catch(() => null);
  const fromUniversal = checksumOrNull(universal);
  if (fromUniversal) return fromUniversal;
  return resolveEnsAddressV1(client, normalized);
}
