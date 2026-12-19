"use client";

import { useState } from "react";

type Scheme = "batch" | "exact" | "upto";

const ENDPOINTS: Array<{
  method: "GET" | "POST";
  path: string;
  description: string;
  chains: Array<"base" | "evm" | "solana">;
  prices: Array<{ scheme: Scheme; label: string }>;
  curl: string;
}> = [
  {
    method: "POST",
    path: "/api/calldata",
    description: "Decode calldata via local ABIs and signature lookup.",
    chains: ["evm"],
    prices: [
      { scheme: "batch", label: "$0.0008" },
      { scheme: "exact", label: "$0.001" },
    ],
    curl: `curl -i http://localhost:3000/api/calldata \\
  -H 'content-type: application/json' \\
  -d '{"data":"0xa9059cbb0000000000000000000000000000000000000000000000000000000000000001"}'`,
  },
  {
    method: "POST",
    path: "/api/simulate",
    description: "eth_call + eth_estimateGas with revert decoding.",
    chains: ["evm"],
    prices: [
      { scheme: "batch", label: "$0.0016" },
      { scheme: "exact", label: "$0.002" },
    ],
    curl: `curl -i http://localhost:3000/api/simulate \\
  -H 'content-type: application/json' \\
  -d '{"chain":"base","to":"0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913","data":"0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045"}'`,
  },
  {
    method: "POST",
    path: "/api/trace",
    description: "Deep simulation with decoded traces, logs, and state diffs.",
    chains: ["evm"],
    prices: [
      { scheme: "batch", label: "$0.008" },
      { scheme: "exact", label: "$0.01" },
    ],
    curl: `curl -i http://localhost:3000/api/trace \\
  -H 'content-type: application/json' \\
  -d '{"chain":"base","from":"0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045","to":"0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913","data":"0x70a08231"}'`,
  },
  {
    method: "GET",
    path: "/api/resolve",
    description: "ENS, Basename, and reverse resolution for EVM addresses.",
    chains: ["base", "evm"],
    prices: [
      { scheme: "batch", label: "$0.0008" },
      { scheme: "exact", label: "$0.001" },
    ],
    curl: `curl -i 'http://localhost:3000/api/resolve?query=vitalik.eth'`,
  },
  {
    method: "GET",
    path: "/api/balances",
    description: "Native and stablecoin balances across EVM chains.",
    chains: ["evm"],
    prices: [
      { scheme: "batch", label: "$0.0016" },
      { scheme: "exact", label: "$0.002" },
      { scheme: "upto", label: "$0.001–$0.005" },
    ],
    curl: `curl -i 'http://localhost:3000/api/balances?address=0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045&chains=base,ethereum'`,
  },
  {
    method: "POST",
    path: "/api/rpc/[chain]",
    description: "Pay-per-call JSON-RPC proxy with 3-tier fallback.",
    chains: ["base", "evm", "solana"],
    prices: [
      { scheme: "batch", label: "$0.0008" },
      { scheme: "exact", label: "$0.001" },
      { scheme: "upto", label: "$0.001–$0.005" },
    ],
    curl: `curl -i http://localhost:3000/api/rpc/base \\
  -H 'content-type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}'`,
  },
];

const SCHEME_CLASS: Record<Scheme, string> = {
  batch: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  exact: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  upto: "border-violet-500/30 bg-violet-500/10 text-violet-300",
};

function BaseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#0052FF" />
      <path
        fill="#fff"
        d="M12.1 18.4c3.5 0 6.3-2.8 6.3-6.3S15.6 5.8 12.1 5.8c-3.2 0-5.9 2.4-6.3 5.5h8.3v1.6H5.8c.4 3.1 3.1 5.5 6.3 5.5Z"
      />
    </svg>
  );
}

function SolanaIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden>
      <path fill="#14F195" d="M5.2 16.6c.2-.2.4-.3.7-.3h13.3c.5 0 .7.6.4.9l-2.1 2.1c-.2.2-.4.3-.7.3H3.5c-.5 0-.7-.6-.4-.9l2.1-2.1Z" />
      <path fill="#14F195" d="M5.2 4.7c.2-.2.5-.3.7-.3h13.3c.5 0 .7.6.4.9L17.5 7.4c-.2.2-.4.3-.7.3H3.5c-.5 0-.7-.6-.4-.9L5.2 4.7Z" />
      <path fill="#14F195" d="M18.8 10.6c-.2-.2-.4-.3-.7-.3H4.8c-.5 0-.7.6-.4.9l2.1 2.1c.2.2.4.3.7.3h13.3c.5 0 .7-.6.4-.9l-2.1-2.1Z" />
    </svg>
  );
}

function EvmIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#627EEA" />
      <path fill="#fff" d="M12 3.5 6.8 12.1 12 15.2l5.2-3.1L12 3.5Zm0 17 5.2-7.3L12 16.3 6.8 13.2 12 20.5Z" />
    </svg>
  );
}

export function EndpointList() {
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(path: string, curl: string) {
    await navigator.clipboard.writeText(curl);
    setCopied(path);
    window.setTimeout(() => setCopied(null), 1200);
  }

  return (
    <ul className="grid grid-cols-1 gap-3">
      {ENDPOINTS.map((endpoint) => {
        const expanded = open === endpoint.path;
        return (
          <li key={endpoint.path} className="min-w-0 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-zinc-700 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                {endpoint.method}
              </span>
              <code className="font-mono text-sm">{endpoint.path}</code>
              <span className="ml-auto flex items-center gap-1.5">
                {endpoint.chains.includes("base") || endpoint.chains.includes("evm") ? <BaseIcon /> : null}
                {endpoint.chains.includes("evm") ? <EvmIcon /> : null}
                {endpoint.chains.includes("solana") ? <SolanaIcon /> : null}
              </span>
            </div>
            <p className="mt-2 text-sm text-zinc-400">{endpoint.description}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {endpoint.prices.map((price) => (
                <span
                  key={price.scheme}
                  className={`rounded-full border px-2 py-0.5 font-mono text-[11px] ${SCHEME_CLASS[price.scheme]}`}
                >
                  {price.scheme} {price.label}
                </span>
              ))}
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setOpen(expanded ? null : endpoint.path)}
                className="text-xs text-zinc-400 hover:text-zinc-200"
              >
                {expanded ? "Hide curl" : "Show curl"}
              </button>
              {expanded ? (
                <div className="mt-2 flex min-w-0 items-start gap-2">
                  <pre className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
                    {endpoint.curl}
                  </pre>
                  <button
                    type="button"
                    onClick={() => copy(endpoint.path, endpoint.curl)}
                    className="rounded-lg border border-zinc-800 px-2 py-1 text-xs text-zinc-300"
                  >
                    {copied === endpoint.path ? "Copied" : "Copy"}
                  </button>
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
