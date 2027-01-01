import { decodeErrorResult, type Abi, type Hex } from "viem";

const ERROR_ABI = [
  { type: "error", name: "Error", inputs: [{ type: "string", name: "message" }] },
  { type: "error", name: "Panic", inputs: [{ type: "uint256", name: "code" }] },
] as const;

function asHex(value: unknown): Hex | undefined {
  if (typeof value === "string" && value.startsWith("0x")) return value as Hex;
  if (value && typeof value === "object" && "data" in value) {
    return asHex((value as { data?: unknown }).data);
  }
  return undefined;
}

export function extractRevertData(error: unknown): Hex | undefined {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const data = asHex((current as { data?: unknown }).data);
    if (data) return data;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

function formatDecoded(errorName: string, args: readonly unknown[] | undefined) {
  if (errorName === "Error") return String(args?.[0] ?? "Error");
  if (errorName === "Panic") return `Panic(${args?.[0]})`;
  if (!args?.length) return errorName;
  return `${errorName}(${args.map((arg) => String(arg)).join(", ")})`;
}

export function decodeRevert(data: Hex | undefined, abi?: Abi): string | null {
  if (!data || data === "0x") return null;
  try {
    const decoded = decodeErrorResult({ data, abi: ERROR_ABI });
    return formatDecoded(decoded.errorName, decoded.args);
  } catch {
    if (!abi) return data;
  }
  if (abi) {
    try {
      const decoded = decodeErrorResult({ data, abi });
      return formatDecoded(decoded.errorName, decoded.args);
    } catch {
      return data;
    }
  }
  return data;
}

export function revertReason(error: unknown, abi?: Abi): { returnData: Hex; revertReason: string } {
  const returnData = extractRevertData(error) ?? "0x";
  return {
    returnData,
    revertReason: decodeRevert(returnData, abi) ?? "execution reverted",
  };
}
