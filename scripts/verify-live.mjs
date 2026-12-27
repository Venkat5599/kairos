// Re-reads every transaction the README cites, plus the registry's live state. No key needed.
import { readFileSync } from "node:fs";
import { createPublicClient, formatEther, http, parseAbi } from "viem";

const env = Object.fromEntries(readFileSync(new URL("../packages/frontend/.env", import.meta.url), "utf8")
  .split("\n").filter((l) => /^\w+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const address = env.VITE_REGISTRY_ADDRESS;
const client = createPublicClient({ transport: http(env.VITE_RPC_URL, { retryCount: 4 }) });
const abi = parseAbi([
  "event IntentCompleted(bytes32 indexed intentId, address indexed solver, bytes result)",
  "event IntentFailed(bytes32 indexed intentId, address indexed solver, string reason)",
  "event IntentCancelled(bytes32 indexed intentId, address indexed creator)",
  "function getAllIntentIds() view returns (bytes32[])",
  "function paused() view returns (bool)",
]);
const receipts = [
  ["IntentCompleted", "0xa6eed049c13c247962b093a2e091fb5b86f7fd4d1cbe5506d0e99e2cf0bf00db"],
  ["IntentFailed", "0xa5f40046e6d11aecdcc22c91563d6c447e929b638e2d3315176d11514736523a"],
  ["IntentCancelled", "0x7461021cf7d4a7f422235cd63f7f203a552e17657448c5638286f2d1f02aa772"],
];
let bad = 0;
for (const [eventName, hash] of receipts) {
  const r = await client.getTransactionReceipt({ hash });
  const events = await client.getContractEvents({ address, abi, eventName, fromBlock: r.blockNumber, toBlock: r.blockNumber });
  const ok = r.status === "success" && events.some((e) => e.transactionHash === hash);
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${eventName.padEnd(16)} ${hash}`);
}
const [ids, paused, held, block] = await Promise.all([
  client.readContract({ address, abi, functionName: "getAllIntentIds" }),
  client.readContract({ address, abi, functionName: "paused" }),
  client.getBalance({ address }), client.getBlockNumber(),
]);
console.log(`registry ${address} at block ${block}: ${ids.length} intents, ${formatEther(held)} PAS held, ${paused ? "paused" : "running"}`);
process.exit(bad ? 1 : 0);
