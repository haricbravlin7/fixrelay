# FixRelay

FixRelay is a Stellar testnet bounty escrow that pays an open-source fixer and a separate verifier. A maintainer nominates the two participants, deposits a fixed split, and releases both payments only after the verifier records a pass for the exact revision the maintainer approves.

## Judge quickstart

With Node.js 22.12 or newer, run `npm start` and open **http://127.0.0.1:3000**. The local simulation needs no wallet or dependency install. Run `npm test` to check the workflow and Celsius regression fixture.

**Fund → Submit → Fail review → Submit a new revision → Pass review → Approve.** The first review leaves funds locked. Local mode simulates balances; it does not send transactions.

### Verify the filmed Stellar testnet run

- [Deployed Soroban contract](https://stellar.expert/explorer/testnet/contract/CAI656H44Y4MMM7JN2F52KNWO4GRFYBXUVXWSCY35NUQYQQAXU4TH47E)
- [Exact payout shown in the video](https://stellar.expert/explorer/testnet/tx/bc1f194a3a5aecf6ac8f04f72da641ed48dbdfbd2d8f93ae85a406313ed0085c): **8 test XLM to the fixer and 2 to the verifier** in one transaction.
- [Additional testnet evidence](TESTNET.md) documents a separate earlier run.

To replay on testnet without compiling or redeploying, run `npm ci`, set `FIXRELAY_MODE=testnet` and `FIXRELAY_CONTRACT_ID=CAI656H44Y4MMM7JN2F52KNWO4GRFYBXUVXWSCY35NUQYQQAXU4TH47E`, then run `npm start`. Demo accounts use Friendbot test XLM. Keep the server running throughout the demo: restarting clears dashboard session state, not transactions already on chain.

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

Set `FIXRELAY_CONTRACT_ID` instead of deploying if you already have a compatible testnet contract. The scripts generate three isolated demo accounts, request test XLM from Friendbot, and store demo credentials in ignored `.fixrelay/` files. No funded personal wallet is needed. Keep the app on loopback; the demo operator holds all three keys. A passing review is a verifier's attestation, not a statement by Stellar that code is correct.

The dashboard uses a labeled synthetic Celsius-display example. It does not connect to GitHub CI or run untrusted pull-request code. Successful testnet actions produce real transaction receipts. Restarting the server loses the current dashboard session (it does not undo prior transactions); deployment artifacts and demo identities remain on disk. Do not run on mainnet or deposit valuable assets.

## Contract design

- Preassigned, distinct maintainer, fixer, verifier roles use Soroban authorization.
- Every new revision invalidates the last review. Failed reviews require a new revision.
- Approval is bound to the exact reviewed identifier. Payout moves both amounts in one contract invocation. A closed job cannot settle again.
- If the deadline passes before payout, the maintainer can reclaim the deposit.
- The demo uses the native XLM Stellar Asset Contract on testnet; arbitrary token behavior is not audited or supported.

[Stellar developer documentation](https://developers.stellar.org/docs)
