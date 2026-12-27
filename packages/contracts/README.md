# Kairos contracts

`IntentRegistry` holds rewards and stakes and runs each intent from open to done. `IntentRouter` and `NameRegistry` are separate helpers the console does not use.

```bash
forge install foundry-rs/forge-std@v1.15.0 OpenZeppelin/openzeppelin-contracts@v5.6.1 --no-git
forge test
```

Deploy with an encrypted keystore (`cast wallet import deployer --interactive`):

```bash
forge script script/DeployPolkadotHub.s.sol --rpc-url polkadot_hub --account deployer --broadcast
```

Then put the printed address and block in `packages/frontend/.env`.

The contracts have not been audited.
