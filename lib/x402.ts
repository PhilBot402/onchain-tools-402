import { createCdpFacilitatorClient } from "@coinbase/cdp-sdk/x402";
import { decodePaymentSignatureHeader, type FacilitatorClient, type PaymentOption } from "@x402/core/http";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import type { Network, SupportedResponse } from "@x402/core/types";
import { BatchSettlementEvmScheme } from "@x402/evm/batch-settlement/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { UptoEvmScheme } from "@x402/evm/upto/server";
import {
  declareEip2612GasSponsoringExtension,
  declareErc20ApprovalGasSponsoringExtension,
} from "@x402/extensions";
import { declareDiscoveryExtension } from "@x402/extensions/bazaar";
import { BUILDER_CODE, declareBuilderCodeExtension } from "@x402/extensions/builder-code";
import { withX402, type RouteConfig } from "@x402/next";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import { UptoSvmScheme } from "@x402/svm/upto/server";
import { NextRequest, NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";

const EVM_NETWORK: Network = "eip155:8453";
const SVM_NETWORK: Network = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
export const SERVICE_NAME = "onchainTools402";
export const SERVICE_TAGS = ["onchain", "tools", "utility", "rpc"];
const PAYAI_URL = "https://facilitator.payai.network";
const FALLBACK_ICON_URL = "https://onchain-tools-402.vercel.app/icon.png";
const BUILDER_CODE_RE = /^[a-z0-9_]{1,32}$/;
const SVM_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type PaidHandler = (request: NextRequest) => Promise<NextResponse>;
type CachedChallenge = { body: string; headers: Array<[string, string]> };

const UNPAID_CHALLENGE_LIMIT = 128;
const UNPAID_GET_CACHE_CONTROL = "public, max-age=0, s-maxage=300, stale-while-revalidate=600";
const UNPAID_CDN_CACHE_CONTROL = "public, s-maxage=300, stale-while-revalidate=600";

let cachedServer: x402ResourceServer | undefined;
const paidHandlers = new Map<string, PaidHandler>();
const unpaidChallenges = new Map<string, CachedChallenge>();

function payTo() {
  const value = process.env.PAY_TO?.trim() ?? "";
  if (!isAddress(value)) throw new Error("PAY_TO must be a Base mainnet EVM address");
  return getAddress(value);
}

function svmPayTo() {
  const value = process.env.SVM_PAY_TO?.trim() ?? "";
  if (!value) return undefined;
  if (!SVM_ADDRESS_RE.test(value)) throw new Error("SVM_PAY_TO must be a Solana address");
  return value;
}

function usingCdp() {
  return Boolean(process.env.CDP_API_KEY_ID?.trim() && process.env.CDP_API_KEY_SECRET?.trim());
}

function canonicalEvmUptoFacilitatorAddress(supported: SupportedResponse) {
  const signers = [
    ...new Set((supported.signers["eip155:*"] ?? []).filter((signer) => isAddress(signer)).map((signer) => getAddress(signer))),
  ].sort((left, right) => left.toLowerCase().localeCompare(right.toLowerCase()));
  if (signers[0]) return signers[0];
  const advertised = supported.kinds.find(
    (kind) => kind.x402Version === 2 && kind.scheme === "upto" && kind.network === EVM_NETWORK,
  )?.extra?.facilitatorAddress;
  return typeof advertised === "string" && isAddress(advertised) ? getAddress(advertised) : undefined;
}

function stabilizeUptoFacilitatorAddress(supported: SupportedResponse): SupportedResponse {
  const facilitatorAddress = canonicalEvmUptoFacilitatorAddress(supported);
  if (!facilitatorAddress) return supported;
  return {
    ...supported,
    kinds: supported.kinds.map((kind) => {
      if (kind.x402Version !== 2 || kind.scheme !== "upto" || kind.network !== EVM_NETWORK) return kind;
      return {
        ...kind,
        extra: {
          ...kind.extra,
          facilitatorAddress,
        },
      };
    }),
  };
}

function facilitatorClient(): FacilitatorClient {
  const inner = usingCdp()
    ? createCdpFacilitatorClient()
    : new HTTPFacilitatorClient({
        url: process.env.FACILITATOR_URL?.trim() || PAYAI_URL,
      });
  const receiver = payTo();
  const svm = svmPayTo();
  const patchPayAiExtras = !usingCdp();
  return {
    verify: (payload, requirements) => inner.verify(payload, requirements),
    settle: (payload, requirements) => inner.settle(payload, requirements),
    getSupported: async () => {
      const supported = await inner.getSupported();
      if (!patchPayAiExtras) return stabilizeUptoFacilitatorAddress(supported);
      const kinds = supported.kinds.map((kind) => {
        if (kind.scheme !== "batch-settlement" || kind.network !== EVM_NETWORK) return kind;
        return {
          ...kind,
          extra: {
            ...kind.extra,
            voucherManager: ["facilitator"],
            receiverAuthorizer: receiver,
            withdrawDelay: 3600,
            delegatedRefund: true,
          },
        };
      });
      if (!kinds.some((kind) => kind.x402Version === 2 && kind.scheme === "upto" && kind.network === EVM_NETWORK)) {
        kinds.push({ x402Version: 2, scheme: "upto", network: EVM_NETWORK, extra: {} });
      }
      if (svm && !kinds.some((kind) => kind.x402Version === 2 && kind.scheme === "upto" && kind.network === SVM_NETWORK)) {
        const exact = kinds.find((kind) => kind.scheme === "exact" && kind.network === SVM_NETWORK);
        kinds.push({
          x402Version: 2,
          scheme: "upto",
          network: SVM_NETWORK,
          extra: { ...(exact?.extra ?? {}), receiverAuthorizer: svm },
        });
      }
      return stabilizeUptoFacilitatorAddress({ ...supported, kinds });
    },
  };
}

export function resourceServer() {
  if (cachedServer) return cachedServer;
  const receiver = payTo();
  const server = new x402ResourceServer(facilitatorClient())
    .register(EVM_NETWORK, new ExactEvmScheme())
    .register(EVM_NETWORK, new BatchSettlementEvmScheme(receiver, { voucherStoreMode: "facilitator" }))
    .register(EVM_NETWORK, new UptoEvmScheme())
    .register(SVM_NETWORK, new ExactSvmScheme())
    .register(SVM_NETWORK, new UptoSvmScheme());
  cachedServer = server;
  return server;
}

function builderExtensions() {
  const code = process.env.X402_BUILDER_CODE?.trim() ?? "";
  if (!BUILDER_CODE_RE.test(code)) return {};
  return { [BUILDER_CODE]: declareBuilderCodeExtension(code) };
}

export function accepts(batch: string, exact: string, upto?: string): PaymentOption[] {
  const receiver = payTo();
  const svm = svmPayTo();
  const options: PaymentOption[] = [
    { scheme: "exact", price: exact, network: EVM_NETWORK, payTo: receiver },
    {
      scheme: "batch-settlement",
      price: batch,
      network: EVM_NETWORK,
      payTo: receiver,
      extra: { minDeposit: "100000" },
    },
  ];
  if (svm) options.push({ scheme: "exact", price: exact, network: SVM_NETWORK, payTo: svm });
  if (upto) {
    options.push({ scheme: "upto", price: upto, network: EVM_NETWORK, payTo: receiver });
    if (svm) options.push({ scheme: "upto", price: upto, network: SVM_NETWORK, payTo: svm });
  }
  return options;
}

export function discovery(config: Parameters<typeof declareDiscoveryExtension>[0]) {
  return {
    ...declareDiscoveryExtension(config),
    ...builderExtensions(),
    ...declareEip2612GasSponsoringExtension(),
    ...declareErc20ApprovalGasSponsoringExtension(),
  };
}

function iconUrl(request: NextRequest) {
  const { protocol, hostname, origin } = request.nextUrl;
  if (protocol !== "https:") return FALLBACK_ICON_URL;
  if (hostname === "localhost" || hostname.endsWith(".localhost")) return FALLBACK_ICON_URL;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.includes(":")) return FALLBACK_ICON_URL;
  return `${origin}/icon.png`;
}

function hasPaymentHeader(request: NextRequest) {
  return Boolean(request.headers.get("payment-signature") ?? request.headers.get("x-payment"));
}

function isBrowserRequest(request: NextRequest) {
  return (
    (request.headers.get("accept") ?? "").includes("text/html") &&
    (request.headers.get("user-agent") ?? "").includes("Mozilla")
  );
}

function unpaidChallengeKey(routeKey: string, request: NextRequest) {
  return `${routeKey}:${request.method}:${request.url}:${isBrowserRequest(request) ? "html" : "json"}`;
}

function cachedChallengeResponse(cached: CachedChallenge) {
  return new NextResponse(cached.body, { status: 402, headers: cached.headers });
}

function rememberUnpaidChallenge(key: string, cached: CachedChallenge) {
  if (unpaidChallenges.size >= UNPAID_CHALLENGE_LIMIT && !unpaidChallenges.has(key)) {
    const oldest = unpaidChallenges.keys().next().value;
    if (oldest) unpaidChallenges.delete(oldest);
  }
  unpaidChallenges.set(key, cached);
}

function applyPaidCacheHeaders(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Vercel-CDN-Cache-Control", "no-store");
  return response;
}

function applyUnpaidCacheHeaders(response: NextResponse, method: string) {
  response.headers.set("Vary", "PAYMENT-SIGNATURE, X-PAYMENT");
  if (method === "GET" || method === "HEAD") {
    response.headers.set("Cache-Control", UNPAID_GET_CACHE_CONTROL);
    response.headers.set("Vercel-CDN-Cache-Control", UNPAID_CDN_CACHE_CONTROL);
    return response;
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export function paid(
  key: string,
  path: string,
  handler: (request: NextRequest) => Promise<NextResponse>,
  config: () => RouteConfig,
) {
  return async (request: NextRequest) => {
    try {
      const icon = iconUrl(request);
      const cacheKey = `${key}:${icon}`;
      const unpaid = !hasPaymentHeader(request);
      const challengeKey = unpaid ? unpaidChallengeKey(cacheKey, request) : "";
      if (unpaid) {
        const cached = unpaidChallenges.get(challengeKey);
        if (cached) return cachedChallengeResponse(cached);
      }
      let wrapped = paidHandlers.get(cacheKey);
      if (!wrapped) {
        wrapped = withX402(handler, { [path]: { ...config(), iconUrl: icon } }, resourceServer());
        paidHandlers.set(cacheKey, wrapped);
      }
      const response = await wrapped(request);
      if (!unpaid || response.status !== 402) return applyPaidCacheHeaders(response);
      applyUnpaidCacheHeaders(response, request.method);
      rememberUnpaidChallenge(challengeKey, {
        body: await response.clone().text(),
        headers: [...response.headers.entries()],
      });
      return response;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Payment configuration error";
      return applyPaidCacheHeaders(NextResponse.json({ error: message }, { status: 500 }));
    }
  };
}

export function usd(amount: number) {
  const floored = Math.max(0.001, Math.min(0.005, amount));
  return `$${floored.toFixed(3)}`;
}

export function isUptoPayment(request: NextRequest) {
  const header = request.headers.get("payment-signature") ?? request.headers.get("x-payment");
  if (!header) return false;
  try {
    const payload = decodePaymentSignatureHeader(header) as {
      scheme?: string;
      accepted?: { scheme?: string };
    };
    return (payload.accepted?.scheme ?? payload.scheme) === "upto";
  } catch {
    return false;
  }
}
