# Kairos solver bot

Watches the registry, claims open intents that pay enough, makes the payment and collects the reward.

```bash
cp .env.example .env      # add the registry address and a testnet key
npm run build && npm start
```

On first run it stakes the registry's minimum (1 PAS). It decides from the payment stored on chain, never from the description text, and skips anything above `SOLVER_MAX_PAYMENT` or below `SOLVER_MIN_PROFIT`. If it restarts after claiming, it finishes that intent first. If the payment itself reverts, it gives the intent up, which costs 0.1 PAS of stake.

`npm test` checks the rules. `npm start -- --once` does a single pass.
