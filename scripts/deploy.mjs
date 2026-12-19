import {readFile,writeFile} from 'node:fs/promises';
import {Operation, Address} from '@stellar/stellar-sdk';
import {demoKeys,sendOp} from '../network.mjs';

const wasm=await readFile(process.argv[2]??new URL('../contracts/escrow/target/wasm32v1-none/release/fixrelay_escrow.wasm',import.meta.url));
const {maintainer}=await demoKeys();
const upload=await sendOp(maintainer,Operation.uploadContractWasm({wasm}));
const deploy=await sendOp(maintainer,Operation.createCustomContract({
  address:Address.fromString(maintainer.publicKey()),wasmHash:upload.value
}));
const id=String(deploy.value);
if(!/^C[A-Z2-7]{55}$/.test(id)) throw new Error('Deployment returned an unexpected contract address.');
await writeFile(new URL('../.fixrelay/contract-id',import.meta.url),id+'\n',{mode:0o600});
console.log(JSON.stringify({network:'testnet',id,upload:upload.hash,deployment:deploy.hash},null,2));
