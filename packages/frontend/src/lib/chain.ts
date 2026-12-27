import {
  BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, custom, defineChain, formatEther,
  decodeAbiParameters, encodeAbiParameters, getAddress, http, parseAbi, type EIP1193Provider,
} from "viem";

type Hex = `0x${string}`;

function need(name: string): string {
  const v = import.meta.env[name];
  if (!v) throw new Error(`${name} is not set. See packages/frontend/.env`);
  return v;
}

export const RPC = need("VITE_RPC_URL");
export const REGISTRY = getAddress(need("VITE_REGISTRY_ADDRESS"));
const DEPLOY_BLOCK = BigInt(need("VITE_REGISTRY_DEPLOY_BLOCK"));
export const EXPLORER = need("VITE_EXPLORER_URL").replace(/\/$/, "");

export const chain = defineChain({
  id: Number(need("VITE_CHAIN_ID")),
  name: "Polkadot Hub TestNet",
  nativeCurrency: { name: "PAS", symbol: "PAS", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
  blockExplorers: { default: { name: "Blockscout", url: EXPLORER } },
  testnet: true,
});
export const client = createPublicClient({ chain, transport: http(RPC, { batch: true, retryCount: 4, retryDelay: 800 }) });

export const abi = parseAbi([
  "struct Intent { bytes32 id; address creator; string description; bytes data; uint256 reward; uint256 deadline; uint8 status; address solver; uint256 createdAt; uint256 executedAt; address rewardToken; }",
  "struct SolverInfo { address solverAddress; uint256 stake; uint256 reputation; uint256 totalExecuted; uint256 totalFailed; bool isActive; uint256 registeredAt; }",
  "struct IntentParams { string description; bytes data; uint256 reward; uint256 deadline; address rewardToken; }",
  "function getAllIntentIds() view returns (bytes32[])",
  "function getIntent(bytes32) view returns (Intent)",
  "function getSolverInfo(address) view returns (SolverInfo)",
  "function pendingRewards(address) view returns (uint256)",
  "function MIN_STAKE() view returns (uint256)",
  "function SLASH_AMOUNT() view returns (uint256)",
  "function GRACE_PERIOD() view returns (uint256)",
  "function paused() view returns (bool)",
  "function owner() view returns (address)",
  "function createIntent(IntentParams params) payable returns (bytes32)",
  "function cancelIntent(bytes32 intentId)",
  "function executeIntent(bytes32 intentId)",
  "function completeIntent(bytes32 intentId, bytes result) payable",
  "function reclaimIntent(bytes32 intentId)",
  "function failIntent(bytes32 intentId, string reason)",
  "function registerSolver() payable",
  "function deregisterSolver()",
  "function claimReward(bytes32 intentId)",
  "event IntentCreated(bytes32 indexed intentId, address indexed creator, string description, uint256 reward, uint256 deadline)",
  "event IntentExecuting(bytes32 indexed intentId, address indexed solver)",
  "event IntentCompleted(bytes32 indexed intentId, address indexed solver, bytes result)",
  "event IntentFailed(bytes32 indexed intentId, address indexed solver, string reason)",
  "event IntentCancelled(bytes32 indexed intentId, address indexed creator)",
  "event SolverRegistered(address indexed solver, uint256 stake)",
]);
const registry = { address: REGISTRY, abi } as const;

export interface Payment { to: Hex; amount: bigint }
export interface Intent { id: Hex; creator: Hex; description: string; payment: Payment | null; rewardToken: Hex; reward: bigint; deadline: number; status: number; solver: Hex; createdAt: number; executedAt: number }
export interface Solver { address: Hex; stake: bigint; reputation: bigint; executed: bigint; failed: bigint; active: boolean; registeredAt: number; owed: bigint }
export interface Registry { paused: boolean; owner: Hex; minStake: bigint; slash: bigint; grace: number; held: bigint }
export interface Trace { event: string; intentId: Hex | null; solver: Hex | null; tx: Hex; block: bigint }

export async function readRegistry(): Promise<Registry> {
  const [paused, owner, minStake, slash, grace, held] = await Promise.all([
    client.readContract({ ...registry, functionName: "paused" }),
    client.readContract({ ...registry, functionName: "owner" }),
    client.readContract({ ...registry, functionName: "MIN_STAKE" }),
    client.readContract({ ...registry, functionName: "SLASH_AMOUNT" }),
    client.readContract({ ...registry, functionName: "GRACE_PERIOD" }),
    client.getBalance({ address: REGISTRY }),
  ]);
  return { paused, owner, minStake, slash, grace: Number(grace), held };
}

const PAYMENT = [{ type: "address" }, { type: "uint256" }] as const;
export const encodePayment = (p: Payment): Hex => encodeAbiParameters(PAYMENT, [p.to, p.amount]);

/** What the contract will pay. The description is only text and could say something else. */
function decodePayment(data: Hex): Payment | null {
  try { const [to, amount] = decodeAbiParameters(PAYMENT, data); return { to, amount }; } catch { return null; }
}

export async function readIntents(): Promise<Intent[]> {
  const ids = await client.readContract({ ...registry, functionName: "getAllIntentIds" });
  const rows = await Promise.all(ids.map((id) => client.readContract({ ...registry, functionName: "getIntent", args: [id] })));
  return rows
    .map((r) => ({ ...r, payment: decodePayment(r.data), deadline: Number(r.deadline), createdAt: Number(r.createdAt), executedAt: Number(r.executedAt) }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function readSolver(address: Hex): Promise<Solver> {
  const [s, owed] = await Promise.all([
    client.readContract({ ...registry, functionName: "getSolverInfo", args: [address] }),
    client.readContract({ ...registry, functionName: "pendingRewards", args: [address] }),
  ]);
  return { address, stake: s.stake, reputation: s.reputation, executed: s.totalExecuted, failed: s.totalFailed, active: s.isActive, registeredAt: Number(s.registeredAt), owed };
}

/** Every event the registry has emitted, for transaction links and the solver list. */
export async function readTraces(): Promise<Trace[]> {
  const logs = await client.getContractEvents({ ...registry, fromBlock: DEPLOY_BLOCK, toBlock: "latest" });
  return logs.map((l) => {
    const a = l.args as { intentId?: Hex; solver?: Hex };
    return { event: l.eventName, intentId: a.intentId ?? null, solver: a.solver ?? null, tx: l.transactionHash, block: l.blockNumber };
  });
}

// --- writes: simulate first (a refusal costs nothing), then the wallet signs ---

export class Refused extends Error {}

function explain(e: unknown): Error {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError) return new Refused(r.reason ?? r.data?.errorName ?? "no reason given");
    return new Error(e.shortMessage);
  }
  return e instanceof Error ? e : new Error(String((e as { message?: string })?.message ?? e));
}

export interface Signer { address: Hex; provider: EIP1193Provider }
type Call =
  | { fn: "createIntent"; args: [{ description: string; data: Hex; reward: bigint; deadline: bigint; rewardToken: Hex }]; value: bigint }
  | { fn: "registerSolver"; args: []; value: bigint }
  | { fn: "deregisterSolver"; args: [] }
  | { fn: "cancelIntent" | "reclaimIntent" | "executeIntent" | "claimReward"; args: [Hex] }
  | { fn: "completeIntent"; args: [Hex, Hex]; value: bigint }
  | { fn: "failIntent"; args: [Hex, string] };

async function onChain(s: Signer) {
  const w = createWalletClient({ account: s.address, chain, transport: custom(s.provider) });
  if ((await w.getChainId()) !== chain.id) {
    try { await w.switchChain({ id: chain.id }); }
    catch (e) {
      if (/reject|denied/i.test((e as Error).message)) throw e;
      await w.addChain({ chain });
      await w.switchChain({ id: chain.id });
    }
  }
  return w;
}

async function mined(hash: Hex): Promise<Hex> {
  const r = await client.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("The transaction was mined but reverted");
  return hash;
}

async function covers(s: Signer, value: bigint) {
  const have = await client.getBalance({ address: s.address });
  if (have <= value) throw new Error(`This needs ${formatEther(value)} PAS plus gas. The wallet holds ${formatEther(have)}`);
}

export async function send(s: Signer, call: Call): Promise<Hex> {
  try {
    const value = "value" in call ? call.value : 0n;
    if (value) await covers(s, value);
    // The union above keeps each function's arguments right; viem cannot narrow it.
    const req = { ...registry, functionName: call.fn, args: call.args, value, account: s.address, chain } as never;
    await client.simulateContract(req);
    const w = await onChain(s);
    return await mined(await w.writeContract(req));
  } catch (e) { throw explain(e); }
}
