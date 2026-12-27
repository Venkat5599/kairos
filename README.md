<div align="center">

# KAIROS

### Write a payment in plain words. A staked solver carries it out, or you get your money back.

[![CI](https://github.com/Venkat5599/kairos/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Venkat5599/kairos/actions/workflows/ci.yml)
![Tests](https://img.shields.io/badge/tests-37%20passing-2ecc71)
[![Network](https://img.shields.io/badge/Polkadot%20Hub-TestNet-E6007A)](https://assethub-paseo.subscan.io/account/0x859b97dDdf829d06fa4A8aED68ae1A71ebB4BC6b)
![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

**[ Live site ↗ ](https://kairos-intents.vercel.app)** · **[ Open the console ↗ ](https://kairos-intents.vercel.app/app/)** · **[ Contract ↗ ](https://assethub-paseo.subscan.io/account/0x859b97dDdf829d06fa4A8aED68ae1A71ebB4BC6b)** · **[ Run it ↓ ](#run-it-locally)** · **[ What's real ↓ ](#whats-real-and-what-isnt)**

<img src="docs/media/landing.webp" width="80%" alt="Kairos landing page: Say what should happen">

</div>

Kairos is an intent registry on Polkadot Hub TestNet. You write `send 0.01 PAS to 0x…`, lock a reward and set a deadline. A solver with a stake at risk claims the job and makes the payment. The contract forwards that payment itself, so an intent cannot be marked done unless the recipient was paid.

```
COMPLETED  =  recipient paid  +  solver rewarded     (one transaction)
FAILED     =  reward returned +  0.1 PAS penalty     (to the creator)
```

## Live status

| Surface | Status | Evidence |
| --- | --- | --- |
| Registry contract | Live | [`0x859b97dD…BC6b`](https://assethub-paseo.subscan.io/account/0x859b97dDdf829d06fa4A8aED68ae1A71ebB4BC6b), deployed at block 17571345 |
| Paid by the solver bot | Done on chain | [`0xa6eed049…`](https://assethub-paseo.subscan.io/tx/0xa6eed049c13c247962b093a2e091fb5b86f7fd4d1cbe5506d0e99e2cf0bf00db): 0.5 PAS to the recipient |
| Solver gave up | Done on chain | [`0xa5f40046…`](https://assethub-paseo.subscan.io/tx/0xa5f40046e6d11aecdcc22c91563d6c447e929b638e2d3315176d11514736523a): creator received 0.4 PAS, the 0.3 reward plus the 0.1 penalty |
| Creator cancelled | Done on chain | [`0x7461021c…`](https://assethub-paseo.subscan.io/tx/0x7461021cf7d4a7f422235cd63f7f203a552e17657448c5638286f2d1f02aa772): 0.3 PAS returned in full |
| Website and console | Live | [kairos-intents.vercel.app](https://kairos-intents.vercel.app) |
| Solver bot | Runs locally | Not hosted. A new intent waits until someone solves it |

## The 20-second pitch

Sending crypto means picking a network, pasting an address and paying gas, and the usual answer is to trust a service to do it for you. Kairos replaces the service with a contract. Your reward sits in escrow. Anyone can earn it, but only by paying your recipient. If they don't, their stake pays you for the wait.

## Table of contents

- [See it in one command](#-see-it-in-one-command)
- [Screenshots](#screenshots)
- [How an intent works](#how-an-intent-works)
- [Architecture](#architecture)
- [Where each guarantee is enforced](#where-each-guarantee-is-enforced)
- [Attack and test](#attack-and-test)
- [Engineering decisions](#engineering-decisions)
- [What's real and what isn't](#whats-real-and-what-isnt)
- [Run it locally](#run-it-locally)
- [Run a solver](#run-a-solver)
- [Configuration](#configuration)
- [Deploy](#deploy)
- [Tests](#tests)
- [Project layout](#project-layout)
- [Limitations](#limitations)
- [License](#license)

## ▶ See it in one command

After `npm install`, this re-reads every transaction in the status table from the chain. It needs no key.

```console
$ npm run --silent verify:live
ok   IntentCompleted  0xa6eed049c13c247962b093a2e091fb5b86f7fd4d1cbe5506d0e99e2cf0bf00db
ok   IntentFailed     0xa5f40046e6d11aecdcc22c91563d6c447e929b638e2d3315176d11514736523a
ok   IntentCancelled  0x7461021cf7d4a7f422235cd63f7f203a552e17657448c5638286f2d1f02aa772
registry 0x859b97dDdf829d06fa4A8aED68ae1A71ebB4BC6b at block 17571884: 4 intents, 1.05 PAS held, running
```

The last line is the state when this was written. Yours will show newer numbers.

## Screenshots

**Every intent on the contract, read straight from the chain.** One open, one failed, one completed, one cancelled.

<img src="docs/media/intents.webp" width="100%" alt="Console listing four intents with their rewards, deadlines and status">

**A completed intent.** The solver paid 0.5 PAS and earned 2.5 PAS, with a link to each transaction.

<img src="docs/media/intent.webp" width="100%" alt="Completed intent page showing payment, reward, solver and transactions">

**A bad address, refused before signing.** This one is a character short.

<img src="docs/media/refused.webp" width="100%" alt="New intent form refusing an address with 39 characters">

## How an intent works

1. **Write it.** The console turns the sentence into a recipient and an amount, and refuses anything it cannot read exactly.
2. **Lock the reward.** `createIntent` stores the payment and holds your reward until the job is done or refunded.
3. **A solver claims it.** `executeIntent` needs an active solver with at least 0.1 PAS of stake left. Joining takes 1 PAS.
4. **The solver pays.** `completeIntent` takes the exact amount, forwards it to the recipient and credits the reward.
5. **Or it doesn't.** The solver can give up, or you can take the intent back 10 minutes after the deadline. Either way you get the reward plus the penalty.

You can cancel for a full refund at any time before a claim.

```mermaid
stateDiagram-v2
    [*] --> Pending: createIntent
    Pending --> Cancelled: cancelIntent
    Pending --> Executing: executeIntent
    Executing --> Completed: completeIntent
    Executing --> Failed: failIntent
    Executing --> Failed: reclaimIntent
```

## Architecture

```mermaid
flowchart TB
    subgraph People
        C["Creator"]
        S["Solver"]
    end
    subgraph Apps
        W["Console<br/>packages/frontend"]
        B["Solver bot<br/>packages/solver-bot"]
    end
    subgraph Chain["Polkadot Hub TestNet"]
        R["IntentRegistry"]
        P["Recipient"]
    end
    C --> W
    S --> W
    S --> B
    W -->|"create, cancel, claim, pay"| R
    B -->|"claim, pay, collect"| R
    R -->|"forwards the payment"| P
```

There is no server. The console and the bot each talk to the contract over RPC, and wallets sign in the browser.

| Component | File | Job |
| --- | --- | --- |
| Registry | [`IntentRegistry.sol`](packages/contracts/src/IntentRegistry.sol) | Escrow, stakes, payment, refunds |
| Sentence parser | [`parse.ts`](packages/frontend/src/lib/parse.ts) | Text to recipient and amount, or a reason why not |
| Chain access | [`chain.ts`](packages/frontend/src/lib/chain.ts) | Reads, simulates every call, then asks the wallet to sign |
| Solver rules | [`solver.ts`](packages/solver-bot/src/solver.ts) | Which intents to take, and how to finish them |

More detail, including who can move money in each state, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Where each guarantee is enforced

All of these live in `IntentRegistry`.

| Guarantee | Test |
| --- | --- |
| No completion without the exact payment | `test_CompleteRequiresExactPayment` |
| A failure refunds the reward plus the penalty | `test_FailRefundsCreatorWithPenalty` |
| A vanished solver cannot lock the reward forever | `test_ReclaimOnlyAfterGrace` |
| Cancelling works even when paused or expired | `test_CancelRefundsEvenWhilePausedAndExpired` |
| The contract always holds what it owes | `testFuzz_BalanceAlwaysCoversLiabilities` |

## Attack and test

| Attempt | Result | Test |
| --- | --- | --- |
| Solver reports a payment it never made | Refused | `test_CompleteRequiresExactPayment` |
| Solver claims, then withdraws its stake | Refused | `test_SolverCannotLeaveWithOpenClaim` |
| Solver with no stake left keeps claiming | Refused | `test_SolverWithoutStakeCannotClaim` |
| Recipient calls back in during payment | Refused | `test_RecipientCannotReenter` |
| Creator rejects its refund to trap the solver | Refund is credited, solver goes free | `test_RejectingCreatorCannotBlockSolver` |
| Someone else completes or fails a claimed intent | Refused | `test_OnlyAssignedSolverCompletesOrFails` |

## Engineering decisions

- **The contract makes the payment.** An earlier version stored whatever transaction hash the solver supplied. Moving the payment inside `completeIntent` removed the need to trust it.
- **The description is only text.** The recipient and amount are stored separately, and the console and bot act on those. A misleading sentence cannot redirect money.
- **No reputation bonus.** The earlier contract paid experienced solvers more than was escrowed, which came out of other people's funds. Rewards are now exactly what was locked.
- **Rewards have to cover gas.** On the live run a solver spent about 0.04 PAS on gas per intent, so the console suggests 0.1 PAS on top of the payment.
- **Bridging was removed.** The network rejected every message the old bridge contract built when simulated, so the console refuses bridge requests.

## What's real and what isn't

| Item | Status |
| --- | --- |
| Create, claim, pay, collect, give up and cancel | ✅ Run on the live contract |
| Taking back a late intent | ⚠️ Tested in Foundry and in a browser on a local chain, not yet on the live contract |
| Console buttons | ⚠️ Tested in a browser on a local chain with a test wallet, not with MetaMask |
| Token rewards | ⚠️ In the contract and tested. The console and bot use PAS only |
| Hosted solver | ❌ Not running |
| Bridging, swaps, staking on other chains | ❌ Not supported |
| Security audit | ❌ Not done |

## Run it locally

You need Node 22.18 or newer.

```bash
git clone https://github.com/Venkat5599/kairos.git
cd kairos
npm install
npm run build
npm start            # http://localhost:3000, console at /app/
```

It uses the live testnet contract with no setup. To send transactions, get test PAS from the [faucet](https://faucet.polkadot.io).

| Command | Does |
| --- | --- |
| `npm run dev` | Console with hot reload |
| `npm test` | Console and solver tests |
| `npm run contracts:test` | Contract tests, needs [Foundry and two libraries](packages/contracts) |
| `npm run solver` | Runs the solver bot |
| `npm run verify:live` | Re-reads the transactions above |

## Run a solver

```bash
cp packages/solver-bot/.env.example packages/solver-bot/.env
# add a testnet key to SOLVER_PRIVATE_KEY, then:
npm run solver
```

The wallet needs 1 PAS to stake, plus what it pays out. The bot registers itself, takes intents that pay enough and collects its rewards. If it restarts after a claim, it finishes that intent first. You can also solve by hand from the console.

## Configuration

The frontend's settings are public and committed in [`packages/frontend/.env`](packages/frontend/.env). The bot reads its own `.env`:

| Variable | Default | Meaning |
| --- | --- | --- |
| `SOLVER_PRIVATE_KEY` | none | Testnet key that stakes and pays |
| `SOLVER_MIN_PROFIT` | `0.05` | Smallest margin to accept, in PAS, before gas |
| `SOLVER_MAX_PAYMENT` | `1` | Largest payment to make, in PAS |
| `SOLVER_MIN_SECONDS_LEFT` | `120` | Skip intents closer to their deadline than this |
| `SOLVER_POLL_INTERVAL` | `10000` | Milliseconds between checks |

## Deploy

- **Website:** import the repo in Vercel and keep the defaults. [`vercel.json`](vercel.json) has the build settings.
- **Solver bot:** [`packages/solver-bot`](packages/solver-bot) has a Dockerfile and configs for Render and Railway.
- **Contract:** see [`packages/contracts`](packages/contracts), then put the new address and block in `packages/frontend/.env` and the bot's settings.

## Tests

| Suite | Tests |
| --- | --- |
| `IntentRegistry` (Foundry, one fuzzed) | 19 |
| `IntentRouter` (Foundry, one fuzzed) | 10 |
| Console parser and status rules | 5 |
| Solver rules | 3 |
| **Total** | **37** |

CI runs all of them on every push.

## Project layout

```
packages/
  frontend/     landing page (site/) and console (src/)
  contracts/    IntentRegistry, its tests and deploy script
  solver-bot/   automatic solver
  backend/  indexer/  shared/    earlier experiments, not used by anything above
scripts/        verify-live.mjs
docs/           architecture and screenshots
```

`IntentRouter` and `NameRegistry` are also in `contracts`, but the console and bot do not use them.

## Limitations

- One kind of intent: a PAS payment to one address on one network.
- The contract owner can pause new intents, claims and solvers. Refunds and claimed work carry on.
- The public RPC serves only part of the event history, so older intents may show no transaction links.
- The contracts have not been audited. Use test funds only.

## License

MIT, see [LICENSE](LICENSE). Bundled fonts and UI components keep their own licences, listed in the [frontend README](packages/frontend/README.md#credits).
