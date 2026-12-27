import 'dotenv/config';
import { JsonRpcProvider, Wallet, parseEther } from 'ethers';
import { Solver, message } from './solver';

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set. See packages/solver-bot/.env.example`);
  return v;
}

async function main() {
  const chainId = Number(need('CHAIN_ID'));
  const provider = new JsonRpcProvider(need('RPC_URL'), chainId, { staticNetwork: true });
  const actual = Number(await provider.send('eth_chainId', []));
  if (actual !== chainId) throw new Error(`RPC_URL serves chain ${actual}, not ${chainId}`);
  const wallet = new Wallet(need('SOLVER_PRIVATE_KEY'), provider);
  const solver = new Solver(provider, wallet, need('INTENT_REGISTRY_ADDRESS'), {
    minProfit: parseEther(process.env.SOLVER_MIN_PROFIT ?? '0.005'),
    maxPayment: parseEther(process.env.SOLVER_MAX_PAYMENT ?? '1'),
    minSecondsLeft: BigInt(process.env.SOLVER_MIN_SECONDS_LEFT ?? '120'),
  });
  const wait = Number(process.env.SOLVER_POLL_INTERVAL ?? '10000');
  let running = true;
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { running = false; });

  console.log(`solver ${wallet.address}`);
  await solver.register();
  while (running) {
    try { await solver.tick(); } catch (e) { console.error(`poll failed: ${message(e)}`); }
    if (process.argv.includes('--once')) break;
    await new Promise((r) => setTimeout(r, wait));
  }
}

main().then(() => process.exit(0), (e) => { console.error(message(e)); process.exit(1); });
