import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { after, before, describe, it } from "node:test";
import { decodePaymentRequiredHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import type { PaymentRequired, PaymentRequirements } from "@x402/core/types";

const PAY_TO = "0x56b9Ace46fCC38fD2A9DaBc606189Edf056C3767";
const FACILITATOR = "0x1111111111111111111111111111111111111111";
const RECEIVER_AUTHORIZER = "0x3721824a31197dcDD2984cF43b92B6cc8A87c0Fb";
const PORT = 4013;
const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const NICK = "0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5";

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
  const server = createServer(async (req, res) => {
    const url = req.url ?? "";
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
            extra: { facilitatorAddress: FACILITATOR },
          },
        ],
        extensions: ["eip2612GasSponsoring", "erc20ApprovalGasSponsoring"],
        signers: { "eip155:*": [FACILITATOR] },
      });
      return;
    }
    if (req.method === "POST" && url.endsWith("/verify")) {
      await readBody(req);
      json(res, 200, { isValid: true, payer: "0x4f2A69ad6659721164a60c8089b1318e005ADC9C" });
      return;
    }
    if (req.method === "POST" && url.endsWith("/settle")) {
      await readBody(req);
      json(res, 200, {
        success: true,
        transaction: `0x${"11".repeat(32)}`,
        network: "eip155:8453",
        payer: "0x4f2A69ad6659721164a60c8089b1318e005ADC9C",
      });
      return;
    }
    json(res, 404, { error: "not found" });
  });
  return new Promise<{ server: Server; url: string }>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("facilitator failed to bind");
      resolve({ server, url: `http://127.0.0.1:${address.port}` });
    });
  });
}

function startNext(facilitatorUrl: string) {
  return spawn("pnpm", ["exec", "next", "dev", "--port", String(PORT), "--hostname", "127.0.0.1"], {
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

async function waitForNext(child: ChildProcess) {
  const started = Date.now();
  let output = "";
  child.stdout?.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    output += String(chunk);
  });
  while (Date.now() - started < 60_000) {
    if (child.exitCode !== null) throw new Error(`next exited early: ${output}`);
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/openapi.json`);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`next did not start on ${PORT}: ${output}`);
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

async function paidBalances(address: string) {
  const path = `/api/balances?address=${encodeURIComponent(address)}&chains=base`;
  const unpaid = await fetch(`http://127.0.0.1:${PORT}${path}`);
  assert.equal(unpaid.status, 402);
  const header = unpaid.headers.get("payment-required");
  assert.ok(header, "missing PAYMENT-REQUIRED header");
  const challenge = decodePaymentRequiredHeader(header) as PaymentRequired;
  const accepted = challenge.accepts.find((item) => item.scheme === "exact" && item.network === "eip155:8453");
  assert.ok(accepted, "missing Base exact requirement");
  const payment = encodePaymentSignatureHeader({
    x402Version: 2,
    accepted,
    payload: {
      signature: `0x${"11".repeat(65)}`,
      authorization: {
        from: "0x4f2A69ad6659721164a60c8089b1318e005ADC9C",
        to: accepted.payTo,
        value: accepted.amount,
        validAfter: "0",
        validBefore: "9999999999",
        nonce: `0x${"22".repeat(32)}`,
      },
    },
  });
  const paid = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    headers: { "PAYMENT-SIGNATURE": payment },
  });
  const body = (await paid.json()) as { address?: string; error?: string };
  return { status: paid.status, body, accepted: accepted as PaymentRequirements };
}

describe("GET /api/balances ENS input", () => {
  let facilitator: { server: Server; url: string };
  let next: ChildProcess | undefined;

  before(async () => {
    facilitator = await startFacilitator();
    next = startNext(facilitator.url);
    await waitForNext(next);
  });

  after(async () => {
    await stopNext(next);
    await new Promise((resolve) => facilitator.server.close(() => resolve(undefined)));
  });

  it("resolves vitalik.eth after payment", async () => {
    const result = await paidBalances("vitalik.eth");
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.address, VITALIK);
  });

  it("resolves nick.eth after payment", async () => {
    const result = await paidBalances("nick.eth");
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.address, NICK);
  });

  it("still accepts a hex address after payment", async () => {
    const result = await paidBalances(VITALIK);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.address, VITALIK);
  });
});
