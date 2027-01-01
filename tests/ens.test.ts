import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { namehash } from "viem";
import { normalize } from "viem/ens";
import { L2_RESOLVER_ABI } from "../lib/abis.ts";
import { resolveEnsAddress } from "../lib/ens.ts";
import { evmClient } from "../lib/rpc.ts";

const L2_RESOLVER = "0xC6d566A56A1aFf6508b41f6c90ff131615583BCD" as const;

describe("ENS resolution", () => {
  it("resolves vitalik.eth on mainnet", async () => {
    const address = await resolveEnsAddress(evmClient("ethereum"), "vitalik.eth");
    assert.equal(address, "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
  });

  it("resolves jessepollak.eth on mainnet", async () => {
    const address = await resolveEnsAddress(evmClient("ethereum"), "jessepollak.eth");
    assert.equal(address, "0x2211d1D0020DAEA8039E46Cf1367962070d77DA9");
  });

  it("returns null for jesse.eth when the name has no address record", async () => {
    const address = await resolveEnsAddress(evmClient("ethereum"), "jesse.eth");
    assert.equal(address, null);
  });

  it("resolves jesse.base.eth through the Base L2 resolver", async () => {
    const address = await evmClient("base").readContract({
      address: L2_RESOLVER,
      abi: L2_RESOLVER_ABI,
      functionName: "addr",
      args: [namehash(normalize("jesse.base.eth"))],
    });
    assert.equal(address, "0x2211d1D0020DAEA8039E46Cf1367962070d77DA9");
  });
});
