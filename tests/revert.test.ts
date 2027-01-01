import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeErrorResult, encodeFunctionData, parseAbi } from "viem";
import { decodeRevert, extractRevertData, revertReason } from "../lib/revert.ts";
import { evmClient } from "../lib/rpc.ts";

describe("extractRevertData", () => {
  it("reads revert bytes from a nested viem call error", () => {
    const data = "0x08c379a2";
    const error = {
      name: "CallExecutionError",
      cause: {
        name: "ExecutionRevertedError",
        cause: {
          name: "RpcRequestError",
          data,
        },
      },
    };
    assert.equal(extractRevertData(error), data);
  });
});

describe("decodeRevert", () => {
  it("decodes Error(string)", () => {
    const data = encodeErrorResult({
      abi: parseAbi(["error Error(string)"]),
      errorName: "Error",
      args: ["insufficient balance"],
    });
    assert.equal(decodeRevert(data), "insufficient balance");
  });

  it("decodes Panic(uint256)", () => {
    const data = encodeErrorResult({
      abi: parseAbi(["error Panic(uint256)"]),
      errorName: "Panic",
      args: [0x11n],
    });
    assert.equal(decodeRevert(data), "Panic(17)");
  });

  it("decodes a custom error when the ABI is provided", () => {
    const abi = parseAbi(["error InsufficientBalance(uint256 available, uint256 required)"]);
    const data = encodeErrorResult({
      abi,
      errorName: "InsufficientBalance",
      args: [1n, 2n],
    });
    assert.equal(decodeRevert(data, abi), "InsufficientBalance(1, 2)");
  });

  it("returns raw hex when the revert cannot be decoded", () => {
    assert.equal(decodeRevert("0xdeadbeef"), "0xdeadbeef");
  });
});

describe("revertReason", () => {
  it("does not surface viem's unknown-reason message for empty revert data", () => {
    const error = {
      shortMessage: "Execution reverted for an unknown reason.",
      cause: { cause: { data: "0x" } },
    };
    assert.deepEqual(revertReason(error), {
      returnData: "0x",
      revertReason: "execution reverted",
    });
  });
});

describe("live simulate revert extraction", () => {
  it("extracts WETH withdraw revert data instead of dropping it", async () => {
    const client = evmClient("ethereum");
    const data = encodeFunctionData({
      abi: parseAbi(["function withdraw(uint256 wad)"]),
      functionName: "withdraw",
      args: [1n],
    });
    try {
      await client.call({
        account: "0x0000000000000000000000000000000000000001",
        to: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
        data,
      });
      assert.fail("expected WETH withdraw from 0x1 to revert");
    } catch (error) {
      const decoded = revertReason(error);
      assert.equal(decoded.returnData.startsWith("0x"), true);
      assert.notEqual(decoded.revertReason, "Execution reverted for an unknown reason.");
      assert.notEqual(decoded.revertReason, "unknown reason");
    }
  });
});
