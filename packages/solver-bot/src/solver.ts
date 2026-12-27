import { AbiCoder, Contract, NonceManager, Provider, Wallet, ZeroAddress, formatEther, parseEther } from 'ethers';

export const REGISTRY_ABI = [
  'function getAllIntentIds() view returns (bytes32[])',
  'function getIntent(bytes32) view returns (tuple(bytes32 id, address creator, string description, bytes data, uint256 reward, uint256 deadline, uint8 status, address solver, uint256 createdAt, uint256 executedAt, address rewardToken))',
  'function getSolverInfo(address) view returns (tuple(address solverAddress, uint256 stake, uint256 reputation, uint256 totalExecuted, uint256 totalFailed, bool isActive, uint256 registeredAt))',
  'function pendingRewards(address) view returns (uint256)',
  'function MIN_STAKE() view returns (uint256)',
  'function registerSolver() payable',
  'function executeIntent(bytes32)',
  'function completeIntent(bytes32, bytes) payable',
  'function failIntent(bytes32, string)',
  'function claimReward(bytes32)',
];

export interface Intent {
  id: string;
  data: string;
  reward: bigint;
  deadline: bigint;
  status: bigint;
  solver: string;
  rewardToken: string;
}
export interface Limits { minProfit: bigint; maxPayment: bigint; minSecondsLeft: bigint }

/** The payment an intent asks for, or null if its data is not (address, uint256). */
export function payment(data: string): { to: string; amount: bigint } | null {
  try {
    if (data.length !== 130) return null;
    const [to, amount] = AbiCoder.defaultAbiCoder().decode(['address', 'uint256'], data);
    return { to, amount };
  } catch {
    return null;
  }
}

/** Why this bot should leave an open intent alone, or null if it should take it. */
export function skipReason(i: Intent, now: bigint, l: Limits): string | null {
  if (i.status !== 0n) return 'not open';
  if (i.rewardToken !== ZeroAddress) return 'token rewards are not supported';
  const p = payment(i.data);
  if (!p) return 'no readable payment';
  if (i.deadline < now + l.minSecondsLeft) return 'too close to its deadline';
  if (p.amount > l.maxPayment) return 'payment above the limit';
  if (i.reward < p.amount + l.minProfit) return 'reward too low';
  return null;
}

export class Solver {
  private readonly registry: Contract;
  private readonly signer: NonceManager;
  private readonly skipped = new Set<string>();

  constructor(
    private readonly provider: Provider,
    private readonly wallet: Wallet,
    address: string,
    private readonly limits: Limits,
    private readonly log: (line: string) => void = console.log,
  ) {
    this.signer = new NonceManager(wallet);
    this.registry = new Contract(address, REGISTRY_ABI, this.signer);
  }

  async register(): Promise<void> {
    if ((await this.registry.getSolverInfo(this.wallet.address)).isActive) return;
    const stake: bigint = await this.registry.MIN_STAKE();
    await this.send('registered', 'registerSolver', [], stake);
  }

  /** One pass over every intent: finish what is already claimed, then take new ones. */
  async tick(): Promise<void> {
    const ids: string[] = await this.registry.getAllIntentIds();
    const now = BigInt((await this.provider.getBlock('latest'))!.timestamp);
    for (const id of ids) {
      if (this.skipped.has(id)) continue;
      try {
        const i: Intent = await this.registry.getIntent(id);
        if (i.status === 1n && i.solver === this.wallet.address) {
          await this.finish(id, i);
          continue;
        }
        if (i.status > 1n) { this.skipped.add(id); continue; }
        const reason = skipReason(i, now, this.limits);
        if (reason) {
          if (i.status === 0n) { this.skipped.add(id); this.log(`skip ${id}: ${reason}`); }
          continue;
        }
        const p = payment(i.data)!;
        const balance = await this.provider.getBalance(this.wallet.address);
        if (balance < p.amount + parseEther('0.1')) { this.log(`wait ${id}: balance too low to pay`); continue; }
        await this.send(`claimed ${id}`, 'executeIntent', [id]);
        await this.finish(id, i);
      } catch (e) {
        this.signer.reset();
        this.log(`error ${id}: ${message(e)}`);
      }
    }
    if ((await this.registry.pendingRewards(this.wallet.address)) > 0n)
      await this.send('collected rewards', 'claimReward', [ids[0]]);
  }

  private async finish(id: string, i: Intent): Promise<void> {
    const p = payment(i.data)!;
    try {
      await this.registry.completeIntent.staticCall(id, '0x', { value: p.amount });
    } catch (e) {
      // Only a contract revert is final. An RPC failure or low balance is retried on the next pass.
      if ((e as { code?: string }).code !== 'CALL_EXCEPTION') throw e;
      await this.send(`gave up ${id}`, 'failIntent', [id, message(e).slice(0, 100)]);
      return;
    }
    await this.send(`paid ${formatEther(p.amount)} PAS to ${p.to} for ${id}`, 'completeIntent', [id, '0x'], p.amount);
    this.skipped.add(id);
  }

  private async send(done: string, fn: string, args: unknown[], value = 0n): Promise<void> {
    const tx = await this.registry[fn](...args, { value });
    const receipt = await tx.wait();
    this.log(`${done} (tx ${receipt.hash})`);
  }
}

export function message(e: unknown): string {
  const x = e as { reason?: string; shortMessage?: string; message?: string };
  return x.reason ?? x.shortMessage ?? x.message ?? String(e);
}
