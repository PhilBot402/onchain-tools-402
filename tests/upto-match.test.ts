import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { after, before, describe, it } from "node:test";
import { decodePaymentRequiredHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import type { PaymentRequired, PaymentRequirements } from "@x402/core/types";

const PAY_TO = "0x56b9Ace46fCC38fD2A9DaBc606189Edf056C3767";
const SIGNERS = [
  "0x1111111111111111111111111111111111111111",
  "0x2222222222222222222222222222222222222222",
] as const;
const RECEIVER_AUTHORIZER = "0x3721824a31197dcDD2984cF43b92B6cc8A87c0Fb";
const BALANCES_PATH = "/api/balances?address=0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045&chains=base";
const RPC_PATH = "/api/rpc/base";
const RPC_INIT = {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
};

type Challenge = {
  error?: string;
  accepts: PaymentRequirements[];
  extensions?: Record<string, unknown>;
};

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function startFacilitator() {
  let facilitatorAddress: string = SIGNERS[0];
  const server = createServer(async (req, res) => {
    const url = req.url ?? "";
    if (req.method === "POST" && url.endsWith("/rotate")) {
      facilitatorAddress = facilitatorAddress === SIGNERS[0] ? SIGNERS[1] : SIGNERS[0];
      json(res, 200, { facilitatorAddress });
      return;
    }
    if (req.method === "GET" && url.endsWith("/supported")) {
      json(res, 200, {
        kinds: [
          { x402Version: 2, scheme: "exact", network: "eip155:8453" },
          {
            x402Version: 2,
            scheme: "batch-settlement",
            network: "eip155:8453",
            extra: {
              receiverAuthorizer: RECEIVER_AUTHORIZER,
              withdrawDelay: 3600,
              voucherManager: "facilitator",
              delegatedRefund: true,
            },
          },
          {
            x402Version: 2,
            scheme: "upto",
            network: "eip155:8453",
            extra: { facilitatorAddress },
          },
        ],
        extensions: [],
        signers: { "eip155:*": [...SIGNERS] },
      });
      return;
    }
    if (req.method === "POST" && (url.endsWith("/verify") || url.endsWith("/settle"))) {
      await readBody(req);
      json(
        res,
        200,
        url.endsWith("/verify")
          ? { isValid: false, invalidReason: "test_verify_reached" }
          : { success: false, errorReason: "test_settle_reached", transaction: "", network: "eip155:8453" },
      );
      return;
    }
    json(res, 404, { error: "not found" });
  });
  return new Promise<{ server: Server; url: string; rotate: () => Promise<void> }>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("facilitator failed to bind");
      const url = `http://127.0.0.1:${address.port}`;
      resolve({
        server,
        url,
        rotate: async () => {
          const response = await fetch(`${url}/rotate`, { method: "POST" });
          assert.equal(response.status, 200);
        },
      });
    });
  });
}

function startNext(port: number, facilitatorUrl: string) {
  return spawn("pnpm", ["exec", "next", "dev", "--port", String(port), "--hostname", "127.0.0.1"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PAY_TO,
      FACILITATOR_URL: facilitatorUrl,
      CDP_API_KEY_ID: "",
      CDP_API_KEY_SECRET: "",
      SVM_PAY_TO: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function waitForNext(child: ChildProcess, port: number) {
  const started = Date.now();
  let output = "";
  child.stdout?.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    output += String(chunk);
  });
  while (Date.now() - started < 60_000) {
    if (child.exitCode !== null) {
      throw new Error(`next exited early: ${output}`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/openapi.json`);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`next did not start on ${port}: ${output}`);
}

async function stopNext(child: ChildProcess | undefined) {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve(undefined);
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve(undefined);
    });
  });
}

async function unpaidChallenge(port: number, path: string, init?: RequestInit): Promise<Challenge> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
  assert.equal(response.status, 402);
  const header = response.headers.get("payment-required");
  assert.ok(header, "missing PAYMENT-REQUIRED header");
  return decodePaymentRequiredHeader(header) as PaymentRequired;
}

function uptoRequirement(challenge: Challenge) {
  const requirement = challenge.accepts.find(
    (item) => item.scheme === "upto" && item.network === "eip155:8453",
  );
  assert.ok(requirement, "missing Base upto requirement");
  return requirement;
}

async function paidRetry(port: number, path: string, accepted: PaymentRequirements, init?: RequestInit) {
  const header = encodePaymentSignatureHeader({
    x402Version: 2,
    accepted,
    payload: {
      signature: "0x00",
      permit2Authorization: {
        from: "0x4f2A69ad6659721164a60c8089b1318e005ADC9C",
        permitted: { token: accepted.asset, amount: accepted.amount },
        spender: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
        nonce: "1",
        deadline: "9999999999",
        witness: {
          to: accepted.payTo,
          facilitator: String(accepted.extra?.facilitatorAddress ?? ""),
          validAfter: "0",
        },
      },
    },
  });
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      "PAYMENT-SIGNATURE": header,
    },
  });
  const paymentRequired = response.headers.get("payment-required");
  const decoded = paymentRequired ? (decodePaymentRequiredHeader(paymentRequired) as PaymentRequired) : undefined;
  return { status: response.status, error: decoded?.error };
}

describe("upto requirement matching", () => {
  let facilitator: { server: Server; url: string; rotate: () => Promise<void> };
  let nextA: ChildProcess | undefined;
  let nextB: ChildProcess | undefined;
  const portA = 4011;
  const portB = 4012;

  before(async () => {
    facilitator = await startFacilitator();
  });

  after(async () => {
    await stopNext(nextA);
    await stopNext(nextB);
    await new Promise((resolve) => facilitator.server.close(() => resolve(undefined)));
  });

  it("matches GET /api/balances and POST /api/rpc/base upto requirements on the paid retry", async () => {
    nextA = startNext(portA, facilitator.url);
    await waitForNext(nextA, portA);

    const balancesChallenge = await unpaidChallenge(portA, BALANCES_PATH);
    const rpcChallenge = await unpaidChallenge(portA, RPC_PATH, RPC_INIT);
    const balancesUpto = uptoRequirement(balancesChallenge);
    const rpcUpto = uptoRequirement(rpcChallenge);
    assert.equal(balancesUpto.extra?.facilitatorAddress, SIGNERS[0]);
    assert.equal(rpcUpto.extra?.facilitatorAddress, SIGNERS[0]);
    assert.ok(balancesChallenge.extensions?.eip2612GasSponsoring);
    assert.ok(balancesChallenge.extensions?.erc20ApprovalGasSponsoring);
    assert.ok(rpcChallenge.extensions?.eip2612GasSponsoring);
    assert.ok(rpcChallenge.extensions?.erc20ApprovalGasSponsoring);

    const sameProcessBalances = await paidRetry(portA, BALANCES_PATH, balancesUpto);
    const sameProcessRpc = await paidRetry(portA, RPC_PATH, rpcUpto, RPC_INIT);
    assert.notEqual(sameProcessBalances.error, "No matching payment requirements");
    assert.notEqual(sameProcessRpc.error, "No matching payment requirements");

    await stopNext(nextA);
    nextA = undefined;
    await facilitator.rotate();

    nextB = startNext(portB, facilitator.url);
    await waitForNext(nextB, portB);

    const balancesRetry = await paidRetry(portB, BALANCES_PATH, balancesUpto);
    const rpcRetry = await paidRetry(portB, RPC_PATH, rpcUpto, RPC_INIT);

    assert.notEqual(
      balancesRetry.error,
      "No matching payment requirements",
      `GET /api/balances retry used facilitatorAddress ${String(balancesUpto.extra?.facilitatorAddress)}`,
    );
    assert.notEqual(
      rpcRetry.error,
      "No matching payment requirements",
      `POST /api/rpc/base retry used facilitatorAddress ${String(rpcUpto.extra?.facilitatorAddress)}`,
    );
    assert.equal(balancesRetry.error, "test_verify_reached");
    assert.equal(rpcRetry.error, "test_verify_reached");
  });
});
