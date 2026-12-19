"use client";

import { useEffect, useState } from "react";

type Scheme = "batch" | "exact" | "upto";
type QueryChain = "evm" | "base" | "ethereum" | "arbitrum" | "optimism" | "polygon" | "solana";

const SSR_ORIGIN = "https://onchain-tools-402-philbot403.vercel.app";

const CHAIN_LABEL: Record<QueryChain, string> = {
  evm: "EVM",
  base: "Base",
  ethereum: "Ethereum",
  arbitrum: "Arbitrum",
  optimism: "Optimism",
  polygon: "Polygon",
  solana: "Solana",
};

const ENDPOINTS: Array<{
  method: "GET" | "POST";
  path: string;
  requestPath: string;
  description: string;
  chains: QueryChain[];
  prices: Array<{ scheme: Scheme; label: string }>;
  body?: Record<string, unknown>;
}> = [
  {
    method: "POST",
    path: "/api/calldata",
    requestPath: "/api/calldata",
    description: "Decode calldata via local ABIs and signature lookup.",
    chains: ["evm"],
    prices: [
      { scheme: "batch", label: "$0.0008" },
      { scheme: "exact", label: "$0.001" },
    ],
    body: { data: "0xa9059cbb0000000000000000000000000000000000000000000000000000000000000001" },
  },
  {
    method: "POST",
    path: "/api/simulate",
    requestPath: "/api/simulate",
    description: "eth_call + eth_estimateGas with revert decoding.",
    chains: ["base", "ethereum", "arbitrum", "optimism", "polygon"],
    prices: [
      { scheme: "batch", label: "$0.0016" },
      { scheme: "exact", label: "$0.002" },
    ],
    body: {
      chain: "base",
      to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      data: "0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045",
    },
  },
  {
    method: "POST",
    path: "/api/trace",
    requestPath: "/api/trace",
    description: "Deep simulation with decoded traces, logs, and state diffs.",
    chains: ["base", "ethereum", "arbitrum", "optimism", "polygon"],
    prices: [
      { scheme: "batch", label: "$0.008" },
      { scheme: "exact", label: "$0.01" },
    ],
    body: {
      chain: "base",
      from: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      data: "0x70a08231",
    },
  },
  {
    method: "GET",
    path: "/api/resolve",
    requestPath: "/api/resolve?query=vitalik.eth",
    description: "ENS, Basename, and reverse resolution for EVM addresses.",
    chains: ["ethereum", "base"],
    prices: [
      { scheme: "batch", label: "$0.0008" },
      { scheme: "exact", label: "$0.001" },
    ],
  },
  {
    method: "GET",
    path: "/api/balances",
    requestPath: "/api/balances?address=0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045&chains=base,ethereum",
    description: "Native and stablecoin balances across EVM chains.",
    chains: ["base", "ethereum", "arbitrum", "optimism", "polygon"],
    prices: [
      { scheme: "batch", label: "$0.0016" },
      { scheme: "exact", label: "$0.002" },
      { scheme: "upto", label: "$0.001–$0.005" },
    ],
  },
  {
    method: "POST",
    path: "/api/rpc/[chain]",
    requestPath: "/api/rpc/base",
    description: "JSON-RPC access across Base, Ethereum, Arbitrum, Optimism, Polygon, and Solana.",
    chains: ["base", "ethereum", "arbitrum", "optimism", "polygon", "solana"],
    prices: [
      { scheme: "batch", label: "$0.0008" },
      { scheme: "exact", label: "$0.001" },
      { scheme: "upto", label: "$0.001–$0.005" },
    ],
    body: { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] },
  },
];

const SCHEME_CLASS: Record<Scheme, string> = {
  batch: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  exact: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  upto: "border-violet-500/30 bg-violet-500/10 text-violet-300",
};

function curlFor(origin: string, endpoint: (typeof ENDPOINTS)[number]) {
  const url = `${origin}${endpoint.requestPath}`;
  if (endpoint.method === "GET") return `curl -i '${url}'`;
  return `curl -i ${url} \\\n  -H 'content-type: application/json' \\\n  -d '${JSON.stringify(endpoint.body)}'`;
}

function decodePaymentRequired(header: string) {
  const padded = header.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (header.length % 4)) % 4);
  return JSON.stringify(JSON.parse(atob(padded)), null, 2);
}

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

function EthereumIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#627EEA" />
      <path fill="#fff" d="M12 3.5 6.8 12.1 12 15.2l5.2-3.1L12 3.5Zm0 17 5.2-7.3L12 16.3 6.8 13.2 12 20.5Z" />
    </svg>
  );
}

function ArbitrumIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#28A0F0" />
      <path fill="#fff" d="M12 4.6 18.8 16.8h-2.5L12 8.7 7.7 16.8H5.2L12 4.6Zm0 7.2 2.4 4.4H9.6L12 11.8Z" />
    </svg>
  );
}

function OptimismIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#FF0420" />
      <path
        fill="#fff"
        d="M8.1 15.6c-1.8 0-3.1-1.3-3.1-3.1 0-2.4 1.8-4.6 4.3-4.6 1.8 0 3.1 1.3 3.1 3.1 0 2.4-1.8 4.6-4.3 4.6Zm.2-1.7c1.3 0 2.3-1.3 2.3-2.8 0-.9-.6-1.5-1.5-1.5-1.3 0-2.3 1.3-2.3 2.8 0 .9.6 1.5 1.5 1.5Zm6.3 1.7h-1.8l1.7-7.5h3.1c1.7 0 2.7.9 2.7 2.3 0 1.8-1.4 3.1-3.4 3.1h-1.5l-.8 2.1Zm1.1-3.6h1.2c.9 0 1.5-.5 1.5-1.3 0-.6-.4-.9-1.1-.9h-1.1l-.5 2.2Z"
      />
    </svg>
  );
}

function PolygonIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#8247E5" />
      <path
        fill="#fff"
        d="M16.4 9.3c-.3-.2-.7-.2-1 0l-2.3 1.3-1.6.9-2.3 1.3c-.3.2-.7.2-1 0l-1.8-1c-.3-.2-.5-.5-.5-.9V9.1c0-.4.2-.7.5-.9l1.8-1c.3-.2.7-.2 1 0l1.8 1c.3.2.5.5.5.9v1.3l1.6-.9V8.2c0-.4-.2-.7-.5-.9l-3.3-1.9c-.3-.2-.7-.2-1 0L5.1 7.3c-.3.2-.5.5-.5.9v3.8c0 .4.2.7.5.9l3.3 1.9c.3.2.7.2 1 0l2.3-1.3 1.6-.9 2.3-1.3c.3-.2.7-.2 1 0l1.8 1c.3.2.5.5.5.9v1.8c0 .4-.2.7-.5.9l-1.8 1c-.3.2-.7.2-1 0l-1.8-1c-.3-.2-.5-.5-.5-.9v-1.3l-1.6.9v1.3c0 .4.2.7.5.9l3.3 1.9c.3.2.7.2 1 0l3.3-1.9c.3-.2.5-.5.5-.9v-3.8c0-.4-.2-.7-.5-.9l-3.4-1.9Z"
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

function ChainIcon({ chain }: { chain: QueryChain }) {
  switch (chain) {
    case "evm":
    case "ethereum":
      return <EthereumIcon />;
    case "base":
      return <BaseIcon />;
    case "arbitrum":
      return <ArbitrumIcon />;
    case "optimism":
      return <OptimismIcon />;
    case "polygon":
      return <PolygonIcon />;
    case "solana":
      return <SolanaIcon />;
    default: {
      const exhaustive: never = chain;
      return exhaustive;
    }
  }
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`h-3 w-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
      aria-hidden
    >
      <path
        fill="currentColor"
        d="M4.2 6.2a.75.75 0 0 1 1.06 0L8 8.94l2.74-2.74a.75.75 0 1 1 1.06 1.06l-3.27 3.27a.75.75 0 0 1-1.06 0L4.2 7.26a.75.75 0 0 1 0-1.06Z"
      />
    </svg>
  );
}

const TOGGLE_BTN =
  "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors";

function PaymentIcons({ scheme }: { scheme: Scheme }) {
  switch (scheme) {
    case "batch":
      return <BaseIcon />;
    case "exact":
    case "upto":
      return (
        <>
          <BaseIcon />
          <SolanaIcon />
        </>
      );
    default: {
      const exhaustive: never = scheme;
      return exhaustive;
    }
  }
}

export function EndpointList() {
  const [origin, setOrigin] = useState(SSR_ORIGIN);
  const [curlOpen, setCurlOpen] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState<string | null>(null);
  const [payJson, setPayJson] = useState<Record<string, string>>({});
  const [payError, setPayError] = useState<Record<string, string>>({});
  const [payLoading, setPayLoading] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  async function copy(key: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(key);
    window.setTimeout(() => setCopied(null), 1200);
  }

  async function loadPayment(endpoint: (typeof ENDPOINTS)[number]) {
    if (payOpen === endpoint.path) {
      setPayOpen(null);
      return;
    }
    setPayOpen(endpoint.path);
    setPayLoading(endpoint.path);
    setPayError((current) => ({ ...current, [endpoint.path]: "" }));
    try {
      const res = await fetch(endpoint.requestPath, {
        method: endpoint.method,
        headers: endpoint.method === "POST" ? { "content-type": "application/json" } : undefined,
        body: endpoint.body ? JSON.stringify(endpoint.body) : undefined,
      });
      const header = res.headers.get("PAYMENT-REQUIRED");
      if (!header) throw new Error("missing");
      setPayJson((current) => ({ ...current, [endpoint.path]: decodePaymentRequired(header) }));
    } catch {
      setPayError((current) => ({ ...current, [endpoint.path]: "Failed to load 402" }));
    } finally {
      setPayLoading(null);
    }
  }

  return (
    <ul className="grid grid-cols-1 gap-3">
      {ENDPOINTS.map((endpoint) => {
        const curl = curlFor(origin, endpoint);
        const curlExpanded = curlOpen === endpoint.path;
        const payExpanded = payOpen === endpoint.path;
        return (
          <li key={endpoint.path} className="min-w-0 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-zinc-700 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                {endpoint.method}
              </span>
              <code className="font-mono text-sm">{endpoint.path}</code>
            </div>
            <p className="mt-2 text-sm text-zinc-400">{endpoint.description}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-zinc-500">Queryable:</span>
              {endpoint.chains.map((chain) => (
                <span
                  key={chain}
                  title={CHAIN_LABEL[chain]}
                  className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[11px] text-zinc-300"
                >
                  <ChainIcon chain={chain} />
                  {CHAIN_LABEL[chain]}
                </span>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {endpoint.prices.map((price) => (
                <span
                  key={price.scheme}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] ${SCHEME_CLASS[price.scheme]}`}
                >
                  <PaymentIcons scheme={price.scheme} />
                  {price.scheme} {price.label}
                </span>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-expanded={curlExpanded}
                onClick={() => setCurlOpen(curlExpanded ? null : endpoint.path)}
                className={`${TOGGLE_BTN} ${
                  curlExpanded
                    ? "border-zinc-400 bg-zinc-700 text-white hover:border-zinc-300 hover:bg-zinc-600 active:bg-zinc-500"
                    : "border-zinc-600 bg-zinc-800 text-zinc-100 hover:border-zinc-400 hover:bg-zinc-700 active:bg-zinc-600"
                }`}
              >
                {curlExpanded ? "Hide curl" : "Show curl"}
                <Chevron open={curlExpanded} />
              </button>
              <button
                type="button"
                aria-expanded={payExpanded}
                onClick={() => loadPayment(endpoint)}
                className={`${TOGGLE_BTN} ${
                  payExpanded
                    ? "border-amber-400/70 bg-amber-500/20 text-amber-50 hover:border-amber-300 hover:bg-amber-500/30 active:bg-amber-500/40"
                    : "border-amber-500/50 bg-amber-500/10 text-amber-100 hover:border-amber-400 hover:bg-amber-500/20 active:bg-amber-500/30"
                }`}
              >
                {payExpanded ? "Hide 402" : "402 PaymentRequired"}
                <Chevron open={payExpanded} />
              </button>
            </div>
            {curlExpanded ? (
              <div className="mt-2 flex min-w-0 items-start gap-2">
                <pre className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
                  {curl}
                </pre>
                <button
                  type="button"
                  onClick={() => copy(`${endpoint.path}:curl`, curl)}
                  className="rounded-lg border border-zinc-800 px-2 py-1 text-xs text-zinc-300"
                >
                  {copied === `${endpoint.path}:curl` ? "Copied" : "Copy"}
                </button>
              </div>
            ) : null}
            {payExpanded ? (
              <div className="mt-2">
                {payLoading === endpoint.path ? <p className="text-xs text-zinc-500">Loading…</p> : null}
                {payError[endpoint.path] ? <p className="text-xs text-rose-400">{payError[endpoint.path]}</p> : null}
                {payLoading !== endpoint.path && payJson[endpoint.path] ? (
                  <div className="flex min-w-0 items-start gap-2">
                    <pre className="max-h-64 min-w-0 flex-1 overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
                      {payJson[endpoint.path]}
                    </pre>
                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => copy(`${endpoint.path}:pay`, payJson[endpoint.path])}
                        className="rounded-lg border border-zinc-800 px-2 py-1 text-xs text-zinc-300"
                      >
                        {copied === `${endpoint.path}:pay` ? "Copied" : "Copy"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayOpen(null)}
                        className="rounded-lg border border-zinc-800 px-2 py-1 text-xs text-zinc-300"
                      >
                        Hide
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
