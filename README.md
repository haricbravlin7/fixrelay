# FixRelay

FixRelay is a Stellar testnet bounty escrow that pays an open-source fixer and a separate verifier. A maintainer nominates the two participants, deposits a fixed split, and releases both payments only after the verifier records a pass for the exact revision the maintainer approves.

## Run the local demo

Requires Node.js 22.12 or newer.

```sh
npm start
# open http://127.0.0.1:3000
npm test
```

Fund a simulated bounty, submit a candidate, record a failed review, submit a new candidate, record a pass, and approve the split. Local mode does not send transactions or fabricate blockchain explorer receipts.

## Run on Stellar testnet

Install a current Rust toolchain and the `wasm32v1-none` target:

```sh
npm ci
rustup target add wasm32v1-none
cargo test --locked --manifest-path contracts/escrow/Cargo.toml
cargo build --locked --release --target wasm32v1-none --manifest-path contracts/escrow/Cargo.toml
npm run deploy:testnet
npm run smoke:testnet
FIXRELAY_MODE=testnet npm start
```

Set `FIXRELAY_CONTRACT_ID` instead of deploying if you already have a compatible testnet contract. The scripts generate three isolated demo accounts, request test XLM from Friendbot, and store the demo credentials in ignored `.fixrelay/` files. No funded personal wallet is needed. Keep the app on loopback; the demo operator holds all three keys. A passing review represents a verifier's attestation, not a statement by Stellar that code is correct.

The dashboard uses a labeled synthetic Celsius-display example. It does not connect GitHub or run untrusted pull-request code. Contract actions and receipts in testnet mode are intended to be real once the smoke test succeeds. Restarting the server loses the current dashboard session (it does not undo prior transactions); deployment artifacts and demo identities remain on disk. Do not run on mainnet or deposit valuable assets.

## Contract design

- Preassigned, distinct maintainer, fixer, verifier roles use Soroban authorization.
- Every new revision invalidates the last review. Failed reviews require a new revision.
- Approval is bound to the exact reviewed identifier. The payout moves both amounts in one contract invocation. A closed job cannot settle again.
- If the deadline passes before payout, the maintainer can reclaim the deposit.
- The demo uses the native XLM Stellar Asset Contract on testnet; arbitrary token behavior is not audited or supported.

[Stellar developer documentation](https://developers.stellar.org/docs)
