const CALLDATA =
  "0xa9059cbb00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000003e8";

function paid(amount: string) {
  return {
    security: [] as [],
    "x-payment-info": {
      protocols: [{ x402: {} }],
      price: { mode: "fixed" as const, currency: "USD", amount },
    },
  };
}

const spec = {
  openapi: "3.1.0",
  info: {
    title: "onchainTools402",
    version: "0.1.0",
    description: "Core onchain utilities",
    contact: { email: "philbot402@mail.grokbot.com" },
    "x-guidance":
      "Pay per request with x402 for these onchain utilities. Unpaid calls to paid routes return HTTP 402 with a PAYMENT-REQUIRED header. Read /llms.txt or /openapi.json, then retry with PAYMENT-SIGNATURE or X-PAYMENT. Use GET or POST /api/calldata to decode EVM calldata, GET /api/resolve for ENS names and Basenames, GET /api/balances for native and stablecoin balances, POST /api/simulate for an EVM call, POST /api/trace for a deep EVM simulation, and POST /api/rpc/{chain} for JSON-RPC.",
  },
  servers: [{ url: "https://onchain-tools-402.vercel.app" }],
  tags: [
    {
      name: "Payment",
      description:
        "Unpaid requests return HTTP 402 with PAYMENT-REQUIRED. Retry with PAYMENT-SIGNATURE or X-PAYMENT. USDC on Base (eip155:8453): exact, batch-settlement, and upto on metered routes. USDC on Solana (solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp): exact, and upto on metered routes. Paid routes advertise ERC-8021 builder code bc_7m4qmalr when configured. exact settlement uses the signed amount; upto settlement is metered up to the advertised max.",
    },
  ],
  paths: {
    "/llms.txt": {
      get: {
        summary: "LLM-oriented API summary",
        security: [],
        responses: {
          "200": {
            description: "Plain-text API summary",
            content: { "text/plain": { schema: { type: "string" } } },
          },
        },
      },
    },
    "/openapi.json": {
      get: {
        summary: "OpenAPI document",
        security: [],
        responses: {
          "200": {
            description: "OpenAPI 3.1.0 document",
            content: { "application/json": { schema: { type: "object" } } },
          },
        },
      },
    },
    "/api/calldata": {
      get: {
        summary: "Decode EVM calldata",
        description: "Price: exact $0.001, batch-settlement $0.0008.",
        ...paid("0.001"),
        parameters: [
          {
            name: "data",
            in: "query",
            required: true,
            schema: { type: "string" },
            example: CALLDATA,
            description: "0x-prefixed calldata with a 4-byte selector",
          },
        ],
        responses: {
          "200": { description: "Decoded calldata", content: { "application/json": { schema: { $ref: "#/components/schemas/Calldata" } } } },
          "400": { $ref: "#/components/responses/BadRequest" },
          "402": { $ref: "#/components/responses/PaymentRequired" },
        },
      },
      post: {
        summary: "Decode EVM calldata",
        description: "Price: exact $0.001, batch-settlement $0.0008.",
        ...paid("0.001"),
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["data"],
                properties: { data: { type: "string", description: "0x-prefixed calldata with a 4-byte selector" } },
              },
              example: { data: CALLDATA },
            },
          },
        },
        responses: {
          "200": { description: "Decoded calldata", content: { "application/json": { schema: { $ref: "#/components/schemas/Calldata" } } } },
          "400": { $ref: "#/components/responses/BadRequest" },
          "402": { $ref: "#/components/responses/PaymentRequired" },
        },
      },
    },
    "/api/resolve": {
      get: {
        summary: "Resolve ENS, Basename, or reverse records",
        description: "Price: exact $0.001, batch-settlement $0.0008.",
        ...paid("0.001"),
        parameters: [
          {
            name: "query",
            in: "query",
            required: true,
            schema: { type: "string" },
            example: "vitalik.eth",
            description: "EVM address, ENS name ending in .eth, or Basename ending in .base.eth",
          },
        ],
        responses: {
          "200": { description: "Resolution result", content: { "application/json": { schema: { $ref: "#/components/schemas/Resolve" } } } },
          "400": { $ref: "#/components/responses/BadRequest" },
          "402": { $ref: "#/components/responses/PaymentRequired" },
        },
      },
    },
    "/api/balances": {
      get: {
        summary: "Native and stablecoin balances",
        description:
          "Price: exact $0.002, batch-settlement $0.0016, upto max $0.005. upto settlement is $0.001 per requested chain, minimum $0.001.",
        ...paid("0.002"),
        parameters: [
          {
            name: "address",
            in: "query",
            required: true,
            schema: { type: "string" },
            example: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
            description: "EVM address, ENS name ending in .eth, or Basename ending in .base.eth",
          },
          {
            name: "chains",
            in: "query",
            required: false,
            schema: { type: "string" },
            example: "base,ethereum",
            description: "Comma-separated chains: base, ethereum, arbitrum, optimism, polygon. Defaults to all.",
          },
        ],
        responses: {
          "200": { description: "Balances", content: { "application/json": { schema: { $ref: "#/components/schemas/Balances" } } } },
          "400": { $ref: "#/components/responses/BadRequest" },
          "402": { $ref: "#/components/responses/PaymentRequired" },
        },
      },
    },
    "/api/simulate": {
      post: {
        summary: "Simulate an EVM contract call",
        description: "Price: exact $0.002, batch-settlement $0.0016.",
        ...paid("0.002"),
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/SimulateRequest" },
              example: {
                chain: "base",
                from: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
                to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
                data: "0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045",
              },
            },
          },
        },
        responses: {
          "200": { description: "Simulation result", content: { "application/json": { schema: { $ref: "#/components/schemas/Simulate" } } } },
          "400": { $ref: "#/components/responses/BadRequest" },
          "402": { $ref: "#/components/responses/PaymentRequired" },
        },
      },
    },
    "/api/trace": {
      post: {
        summary: "Deep EVM simulation with traces",
        description: "Price: exact $0.01, batch-settlement $0.008. Returns 503 if the deep simulation provider is not configured.",
        ...paid("0.01"),
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/TraceRequest" },
              example: {
                chain: "base",
                from: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
                to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
                data: "0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045",
              },
            },
          },
        },
        responses: {
          "200": { description: "Trace result", content: { "application/json": { schema: { $ref: "#/components/schemas/Trace" } } } },
          "400": { $ref: "#/components/responses/BadRequest" },
          "402": { $ref: "#/components/responses/PaymentRequired" },
          "502": { description: "Deep simulation failed", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "503": {
            description: "Deep simulation provider not configured",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
        },
      },
    },
    "/api/rpc/{chain}": {
      post: {
        summary: "Proxy a JSON-RPC request",
        description:
          "Price: exact $0.001, batch-settlement $0.0008, upto max $0.005. upto settlement is $0.001 per call, or $0.002 for eth_getLogs, eth_call, eth_estimateGas, debug_*, and trace_*.",
        ...paid("0.001"),
        parameters: [
          {
            name: "chain",
            in: "path",
            required: true,
            schema: { type: "string", enum: ["base", "ethereum", "arbitrum", "optimism", "polygon", "solana"] },
            example: "base",
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/JsonRpcRequest" },
              example: { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] },
            },
          },
        },
        responses: {
          "200": { description: "JSON-RPC response", content: { "application/json": { schema: { $ref: "#/components/schemas/JsonRpcResponse" } } } },
          "400": { $ref: "#/components/responses/BadRequest" },
          "402": { $ref: "#/components/responses/PaymentRequired" },
        },
      },
    },
  },
  components: {
    responses: {
      BadRequest: {
        description: "Invalid request",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      },
      PaymentRequired: {
        description: "Payment required. Inspect the PAYMENT-REQUIRED header and retry with PAYMENT-SIGNATURE or X-PAYMENT.",
      },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: { error: { type: "string" } },
      },
      Calldata: {
        type: "object",
        required: ["selector", "signature", "functionName", "args", "rawData"],
        properties: {
          selector: { type: "string" },
          signature: { type: ["string", "null"] },
          functionName: { type: ["string", "null"] },
          args: { type: "array" },
          rawData: { type: "string" },
        },
      },
      Resolve: {
        type: "object",
        required: ["query", "vm", "address", "ens", "basename", "label"],
        properties: {
          query: { type: "string" },
          vm: { type: "string", enum: ["evm"] },
          address: { type: ["string", "null"] },
          ens: { type: ["string", "null"] },
          basename: { type: ["string", "null"] },
          label: { type: ["string", "null"] },
        },
      },
      Balances: {
        type: "object",
        required: ["address", "chains", "totals"],
        properties: {
          address: { type: "string" },
          chains: {
            type: "array",
            items: {
              type: "object",
              required: ["chain", "native", "tokens"],
              properties: {
                chain: { type: "string", enum: ["base", "ethereum", "arbitrum", "optimism", "polygon"] },
                native: {
                  type: "object",
                  required: ["symbol", "balance", "raw"],
                  properties: {
                    symbol: { type: "string", enum: ["ETH", "POL"] },
                    balance: { type: "string" },
                    raw: { type: "string" },
                  },
                },
                tokens: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["symbol", "address", "decimals", "balance", "raw"],
                    properties: {
                      symbol: { type: "string", enum: ["USDC", "USDT", "DAI", "USDS"] },
                      address: { type: "string" },
                      decimals: { type: "number" },
                      balance: { type: "string" },
                      raw: { type: "string" },
                    },
                  },
                },
              },
            },
          },
          totals: {
            type: "object",
            required: ["nativeBySymbol", "stablecoinsUsd"],
            properties: {
              nativeBySymbol: { type: "object", additionalProperties: { type: "string" } },
              stablecoinsUsd: { type: "string" },
            },
          },
        },
      },
      SimulateRequest: {
        type: "object",
        required: ["chain", "to"],
        properties: {
          chain: { type: "string", enum: ["base", "ethereum", "arbitrum", "optimism", "polygon"] },
          from: { type: "string", description: "Optional sender EVM address, ENS name, or Basename" },
          to: { type: "string", description: "Contract or recipient EVM address, ENS name, or Basename" },
          data: { type: "string" },
          value: { type: "string" },
          blockTag: { type: "string", enum: ["latest", "pending", "safe", "finalized"] },
        },
      },
      Simulate: {
        type: "object",
        required: ["success", "chain", "gasUsed", "returnData", "revertReason"],
        properties: {
          success: { type: "boolean" },
          chain: { type: "string" },
          gasUsed: { type: ["string", "null"] },
          returnData: { type: "string" },
          revertReason: { type: ["string", "null"] },
        },
      },
      TraceRequest: {
        type: "object",
        required: ["chain", "from", "to"],
        properties: {
          chain: { type: "string", enum: ["base", "ethereum", "arbitrum", "optimism", "polygon"] },
          from: { type: "string", description: "Sender EVM address, ENS name, or Basename" },
          to: { type: "string", description: "Contract or recipient EVM address, ENS name, or Basename" },
          data: { type: "string" },
          value: { type: "string" },
          gas: { type: "number" },
          blockNumber: { type: "number" },
          stateOverrides: { type: "object" },
        },
      },
      Trace: {
        type: "object",
        required: ["success", "chain", "gasUsed", "status", "revertReason", "assetChanges", "stateDiffs", "logs", "callTrace"],
        properties: {
          success: { type: "boolean" },
          chain: { type: "string" },
          gasUsed: { type: ["string", "null"] },
          status: { type: "string", enum: ["success", "reverted"] },
          revertReason: { type: ["string", "null"] },
          assetChanges: { type: "array" },
          stateDiffs: { type: "array" },
          logs: { type: "array" },
          callTrace: {},
        },
      },
      JsonRpcRequest: {
        oneOf: [
          {
            type: "object",
            required: ["method"],
            properties: {
              jsonrpc: { type: "string" },
              id: {},
              method: { type: "string" },
              params: { type: "array" },
            },
          },
          {
            type: "array",
            items: {
              type: "object",
              required: ["method"],
              properties: {
                jsonrpc: { type: "string" },
                id: {},
                method: { type: "string" },
                params: { type: "array" },
              },
            },
          },
        ],
      },
      JsonRpcResponse: {
        oneOf: [{ type: "object" }, { type: "array", items: { type: "object" } }],
      },
    },
  },
};

export function GET() {
  return Response.json(spec);
}
