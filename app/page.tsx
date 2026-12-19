import { EndpointList } from "@/components/endpoint-list";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <header className="flex items-center gap-3">
        <h1 className="text-lg font-semibold tracking-tight">onchainTools402</h1>
        <span className="rounded-full border border-zinc-800 bg-zinc-900/80 px-2 py-0.5 text-[11px] text-zinc-400">
          x402 · Base USDC
        </span>
      </header>
      <EndpointList />
    </main>
  );
}
