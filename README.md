# Kairos

Write a payment in plain words, lock a reward, and a staked solver carries it out. Runs on Polkadot Hub TestNet with test PAS.

```
send 0.01 PAS to 0x6cc55F248DB629A8578722A5F1E10871F3Ae165B
```

1. You write the sentence. The console checks it and stores the exact recipient and amount on chain with your reward.
2. A solver with at least 1 PAS staked claims it.
3. The solver completes it. One transaction pays the recipient and credits the reward, so an intent cannot be marked done without the payment.
4. If the solver gives up or runs out of time, you get the reward back plus 0.1 PAS from its stake.

## Run it

Node 22.18 or newer.

```bash
npm install
npm run build
npm start            # http://localhost:3000, console at /app/
```

| Command | Does |
| --- | --- |
| `npm run dev` | Console with hot reload |
| `npm test` | Console and solver tests |
| `npm run contracts:test` | Contract tests (needs Foundry, see the package README) |
| `npm run solver` | Runs the solver bot |

## Packages

| Package | What |
| --- | --- |
| [`frontend`](packages/frontend) | Landing page and console |
| [`contracts`](packages/contracts) | `IntentRegistry` and its tests |
| [`solver-bot`](packages/solver-bot) | Automatic solver |
| `backend`, `indexer`, `shared` | Earlier experiments. They compile, but nothing above uses them |

How it works in detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Limits

- Native PAS payments on one network. No bridging, swaps or staking.
- The contracts are tested but not audited. Use test funds only.

## License

MIT, see [LICENSE](LICENSE).
