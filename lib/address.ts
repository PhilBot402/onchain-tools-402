import { getAddress, isAddress, namehash, type Address, zeroAddress } from "viem";
import { normalize } from "viem/ens";
import { L2_RESOLVER_ABI } from "./abis";
import { resolveEnsAddress } from "./ens";
import { evmClient } from "./rpc";

const L2_RESOLVER = "0xC6d566A56A1aFf6508b41f6c90ff131615583BCD" as const;

async function resolveBasename(name: string): Promise<Address | null> {
  const address = await evmClient("base")
    .readContract({
      address: L2_RESOLVER,
      abi: L2_RESOLVER_ABI,
      functionName: "addr",
      args: [namehash(normalize(name))],
    })
    .catch(() => null);
  if (address && address.toLowerCase() !== zeroAddress) return getAddress(address);
  return resolveEnsAddress(evmClient("ethereum"), name);
}

export async function resolveEvmAddress(input: string): Promise<Address | null> {
  const value = input.trim();
  if (!value) return null;
  if (isAddress(value)) return getAddress(value);
  const name = value.toLowerCase();
  if (name.endsWith(".base.eth")) return resolveBasename(name);
  if (name.endsWith(".eth")) return resolveEnsAddress(evmClient("ethereum"), name);
  return null;
}
