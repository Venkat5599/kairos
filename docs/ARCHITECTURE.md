# Architecture

```
console ──createIntent──▶ IntentRegistry ◀──claim, pay, collect── solver (bot or console)
                               │
                               └──payment──▶ recipient
```

The console and the bot both read the registry over RPC. There is no server between them.

## Life of an intent

| State | Who moves it | What happens to the money |
| --- | --- | --- |
| Pending | creator, `createIntent` | The reward is locked. |
| Cancelled | creator, `cancelIntent` | Full refund. Works any time before a claim. |
| Executing | solver, `executeIntent` | Nothing yet. The deadline must not have passed. |
| Completed | same solver, `completeIntent` | The solver's payment goes to the recipient and the reward is credited to the solver, in one transaction. |
| Failed | same solver, `failIntent` | The creator gets the reward plus 0.1 PAS from the solver's stake. |
| Failed | creator, `reclaimIntent` | Same refund, once the deadline plus 10 minutes has passed. |

An intent stores its payment as `abi.encode(address recipient, uint256 amount)`. The description is display text and is never executed.

## Rules worth knowing

- A solver stakes at least 1 PAS and cannot withdraw it while it holds an unfinished claim.
- If a creator is a contract that rejects a refund, the refund is credited and collected with `claimReward`.
- Pausing stops new intents, claims and solvers. Refunds and claimed work continue.

## Not supported

Bridging to other chains, staking, swaps and governance. An earlier bridge contract was removed because the network rejected every message it built.
