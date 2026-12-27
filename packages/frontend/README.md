# Kairos frontend

The landing page and the console, served from one origin.

| Path | What | Source |
| --- | --- | --- |
| `/` | Landing page (static files) | `site/` |
| `/app/` | Console (React, Vite, viem) | `src/` |

The console reads the IntentRegistry on Polkadot Hub TestNet directly. There is no backend.

## Run it

```bash
npm install                      # from the repository root
cd packages/frontend
npm run build && npm start       # http://localhost:3000
```

`npm run dev` starts the console alone at `/app/` with hot reload.

| Command | Does |
| --- | --- |
| `npm test` | Checks the intent parser and status rules |
| `npm run typecheck` | Type-checks the console |
| `npm run build` | Builds the console and puts it with the landing in `dist/` |

Settings are in `.env`. They are public and committed.

## Console

- **Intents**: every intent on the registry, with its status.
- **New intent**: write `send 0.01 PAS to 0x…`, set a reward and a deadline. The address is checked before anything is signed.
- **Intent page**: cancel it as its creator, or claim and pay it as a solver, or take it back if the solver runs out of time.
- **Solvers**: register with a stake, collect rewards, take the stake back.
- **Contracts**: addresses, live limits, and what the registry does not do.

Each contract call is simulated first, so a refusal shows the contract's reason and costs no gas.

## Known limits

- Only native PAS transfers can be created. Bridging is not offered.
- The network's node serves only part of the event history, so some intents have no transaction link.

## Credits

`src/components/ui/` comes from the shadcn dashboard template (MIT, licence in that folder). Fonts are Inter and Geist Mono (SIL OFL, licences in `site/fonts/`).
