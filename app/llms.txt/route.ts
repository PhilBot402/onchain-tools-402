const BODY = `# onchainTools402

> Core onchain utilities

- Base URL: https://onchain-tools-402.vercel.app
- OpenAPI: https://onchain-tools-402.vercel.app/openapi.json

## Payment

Unpaid API requests return HTTP 402 with a \`PAYMENT-REQUIRED\` header. Retry with \`PAYMENT-SIGNATURE\` (or \`X-PAYMENT\`).

USDC:
- Base (\`eip155:8453\`): \`batch-settlement\`, \`exact\`, and \`upto\` on metered routes
- Solana (\`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp\`): \`exact\`, and \`upto\` on metered routes

Paid routes advertise ERC-8021 builder code \`bc_7m4qmalr\` when configured.

Paid routes advertise \`eip2612GasSponsoring\` and \`erc20ApprovalGasSponsoring\` so Permit2 clients can approve USDC without holding ETH.

\`exact\` settlement uses the signed advertised amount. \`upto\` settlement is metered and capped at the advertised max.

## Endpoints

### GET /api/calldata
Decode EVM calldata. Query: \`data\` (0x-prefixed, 4-byte selector required).
Price: batch $0.0008, exact $0.001.

### POST /api/calldata
Same decoder. JSON body: \`{ "data": "0x..." }\`.
Price: batch $0.0008, exact $0.001.

### GET /api/resolve
Resolve an EVM address, ENS name (\`.eth\`), or Basename (\`.base.eth\`). Query: \`query\`.
Response: \`query\`, \`vm\`, \`address\`, \`ens\`, \`basename\`, \`label\` (nullable fields are null when absent).
Price: batch $0.0008, exact $0.001.

### GET /api/balances
Native and stablecoin balances. Query: \`address\` (required EVM address, ENS name ending in \`.eth\`, or Basename ending in \`.base.eth\`), \`chains\` (comma-separated \`base,ethereum,arbitrum,optimism,polygon\`; default all).
Price: batch $0.0016, exact $0.002, upto max $0.005 ($0.001 per chain, min $0.001).

### POST /api/simulate
Simulate an EVM call. JSON: \`chain\`, \`to\` required; optional \`from\`, \`data\`, \`value\`, \`blockTag\` (\`latest\`|\`pending\`|\`safe\`|\`finalized\`). \`from\` and \`to\` accept an EVM address, ENS name, or Basename.
Price: batch $0.0016, exact $0.002.

### POST /api/trace
Deep EVM simulation. JSON: \`chain\`, \`from\`, \`to\` required; optional \`data\`, \`value\`, \`gas\`, \`blockNumber\`, \`stateOverrides\`. \`from\` and \`to\` accept an EVM address, ENS name, or Basename. Returns 503 if the provider is unset.
Price: batch $0.008, exact $0.01.

### POST /api/rpc/{chain}
JSON-RPC proxy. Path \`chain\`: \`base\`|\`ethereum\`|\`arbitrum\`|\`optimism\`|\`polygon\`|\`solana\`. Body: JSON-RPC object or batch array.
Price: batch $0.0008, exact $0.001, upto max $0.005 ($0.001 per call, $0.002 for \`eth_getLogs\`, \`eth_call\`, \`eth_estimateGas\`, \`debug_*\`, \`trace_*\`).
`;

export function GET() {
  return new Response(BODY, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
