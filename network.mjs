import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Address, Asset, Contract, Keypair, Networks, Operation, TransactionBuilder,
  nativeToScVal, scValToNative, rpc, xdr} from '@stellar/stellar-sdk';

export const rpcServer = new rpc.Server('https://soroban-testnet.stellar.org', {timeout: 25_000});
export const net = Networks.TESTNET;
export const nativeToken = Asset.native().contractId(net);
const roles = ['maintainer','fixer','verifier'];
const secretFile = new URL('./.fixrelay/demo-identities.json',import.meta.url);
const contractFile = new URL('./.fixrelay/contract-id',import.meta.url);
const roleError = s => Object.assign(new Error(s),{status:409});
const sha = s => createHash('sha256').update(s).digest();
const sam = (n,type) => nativeToScVal(n,{type});
const addr = s => Address.fromString(s).toScVal();
const bytes = b => xdr.ScVal.scvBytes(b);

async function funded(key){
  const account=key.publicKey();
  try { await rpcServer.getAccount(account); return; }
  catch(e){ if(e?.response?.status && e.response.status!==404) throw e; }
  const url=new URL('https://friendbot.stellar.org');
  url.searchParams.set('addr',account);
  const res=await fetch(url,{signal:AbortSignal.timeout(45_000)});
  if(!res.ok){
    try{await rpcServer.getAccount(account);return;}
    catch{throw new Error('Friendbot could not fund an isolated test account (HTTP '+res.status+').');}
  }
}
export async function demoKeys() {
  let saved;
  try {saved=JSON.parse(await readFile(secretFile,'utf8'));}
  catch(e) {
    if(e?.code!=='ENOENT') throw e;
    saved=Object.fromEntries(roles.map(role=>[role,Keypair.random().secret()]));
    await mkdir(new URL('./.fixrelay/',import.meta.url),{recursive:true,mode:0o700});
    await writeFile(secretFile,JSON.stringify(saved),{mode:0o600,flag:'wx'});
  }
  const keys=Object.fromEntries(roles.map(role=>[role,Keypair.fromSecret(saved[role])]));
  if(new Set(Object.values(keys).map(k=>k.publicKey())).size!==3)
    throw new Error('Demo identities must be three distinct Stellar accounts.');
  await Promise.all(Object.values(keys).map(funded));
  return keys;
}
export async function sendOp(key,op){
  const source=await rpcServer.getAccount(key.publicKey());
  const tx=new TransactionBuilder(source,{fee:'10000',networkPassphrase:net})
    .addOperation(op).setTimeout(120).build();
  const ready=await rpcServer.prepareTransaction(tx);
  ready.sign(key);
  const send=await rpcServer.sendTransaction(ready);
  if(!['PENDING','DUPLICATE'].includes(send.status))
    throw new Error('Stellar rejected the transaction before confirmation ('+send.status+').');
  const result=await rpcServer.pollTransaction(send.hash,{attempts:14,sleepStrategy:()=>1500});
  if(result.status!=='SUCCESS') throw new Error('No confirmed success for transaction '+send.hash+' ('+result.status+').');
  return {hash:send.hash,value:result.returnValue?scValToNative(result.returnValue):null};
}
export async function createNetworkEngine(){
  const id=process.env.FIXRELAY_CONTRACT_ID || (await readFile(contractFile,'utf8')).trim();
  const contract=new Contract(id);
  const keys=await demoKeys();
  const [maintainer,fixer,verifier]=roles.map(role=>keys[role].publicKey());
  const issue='Correct the Celsius display label';
  const idle=()=>({mode:'testnet',contractId:id,id:null,status:'new',maintainer,fixer,verifier,
    fixerReward:'8 test XLM',verifierReward:'2 test XLM',issue,commit:null,
    deadline:null,transactions:[],canRefund:false});
  let state=idle(), revision=0, current;
  const required=(...statuses)=>{ if(!statuses.includes(state.status))throw roleError('Action unavailable while bounty is '+state.status+'.'); };
  function getState(){return structuredClone({...state,canRefund:state.id!==null&&
    !['paid','refunded'].includes(state.status)&&Date.now()>=state.deadline});}
  function add(label,tx){state.transactions.push({label,hash:tx.hash});}
  async function invoke(role,method,...args){return sendOp(keys[role],contract.call(method,...args));}
  async function act(action){
    const job=()=>sam(state.id,'u32');
    switch(action){
      case 'create': {
        required('new');
        const end=Math.floor(Date.now()/1000)+3600;
        const tx=await invoke('maintainer','create',addr(maintainer),addr(nativeToken),addr(fixer),addr(verifier),
          sam(80000000n,'i128'),sam(20000000n,'i128'),sam(BigInt(end),'u64'),bytes(sha(issue)));
        if(typeof tx.value!=='number'||!Number.isInteger(tx.value)||tx.value<0) throw new Error('Could not read the confirmed escrow job ID.');
        state={...idle(),id:tx.value,status:'funded',deadline:end*1000};revision=0;
        add('Escrow funded',tx);break;
      }
      case 'submit': {
        required('funded','rejected');
        const candidate=sha('FixRelay Celsius label fixture '+state.id+' '+(revision+1));
        const tx=await invoke('fixer','submit',job(),bytes(candidate));
        current=candidate;revision++;state.status='submitted';state.commit=candidate.toString('hex');
        add('Fixer submitted fixture revision',tx);break;
      }
      case 'reject':
      case 'verify': {
        required('submitted');
        const passed=action==='verify';
        const tx=await invoke('verifier','verify',job(),bytes(current),sam(passed,'bool'));
        state.status=passed?'verified':'rejected';
        add(passed?'Verifier recorded a pass':'Verifier recorded a failure',tx);break;
      }
      case 'approve': {
        required('verified');
        const tx=await invoke('maintainer','approve',job(),bytes(current));
        state.status='paid';add('Atomic fixer + verifier payout',tx);break;
      }
      case 'refund': {
        required('funded','submitted','verified','rejected');
        if(!getState().canRefund)throw roleError('Refund is only available after expiry.');
        const tx=await invoke('maintainer','refund',job());
        state.status='refunded';add('Expired escrow refunded',tx);break;
      }
      case 'reset': required('paid','refunded');state=idle();break;
      default: throw roleError('Unknown action.');
    }
    return getState();
  }
  return {getState,act};
}
