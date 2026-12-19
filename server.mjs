import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
export const allowed = new Set(['create','submit','reject','verify','approve','refund','reset']);
const staticAssets = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/style.css',['style.css','text/css; charset=utf-8']],
  ['/app.js',['app.js','application/javascript; charset=utf-8']],
]);
const clone = structuredClone;
const HOUR = 60 * 60 * 1000;
function conflict(message) { return Object.assign(new Error(message),{status:409}); }
function clientError(status,message) { return Object.assign(new Error(message),{status}); }

export function createLocalEngine({now=Date.now,ttl=HOUR}={}) {
  let seq=0, revision=0;
  const idle = () => ({
    mode:'local', id:null, status:'new', maintainer:'Demo Maintainer', fixer:'Demo Fixer',
    verifier:'Demo Verifier', fixerReward:'8 demo units', verifierReward:'2 demo units',
    issue:'Correct the Celsius label', commit:null, deadline:null, transactions:[],
    escrowBalance:0, fixerPaid:0, verifierPaid:0, refunded:0,
  });
  let state=idle();
  function getState() {
    return clone({...state, canRefund:state.id!==null && !terminal() && now()>=state.deadline});
  }
  function terminal(){return ['paid','refunded'].includes(state.status)}
  function add(action){state.transactions.push({action,label:action+' · local simulation'})}
  function need(...statuses){if(!statuses.includes(state.status))throw conflict('Action unavailable while bounty is '+state.status+'.')}
  function open(){if(state.deadline!==null && now()>=state.deadline) throw conflict('Bounty expired. Refund the remaining escrow.');}
  function act(action) {
    switch(action) {
      case 'create':
        need('new');
        state={...idle(),id:++seq,status:'funded',deadline:now()+ttl,escrowBalance:10};revision=0;
        break;
      case 'submit':
        need('funded','rejected');open();
        ++revision;
        state={...state,status:'submitted',commit:'fixture-revision-'+revision,review:null};
        break;
      case 'verify':
      case 'reject':
        need('submitted');open();
        state={...state,status:action==='verify'?'verified':'rejected',review:{commit:state.commit,passed:action==='verify'}};
        break;
      case 'approve':
        need('verified');open();
        if(!state.review?.passed||state.review.commit!==state.commit||state.escrowBalance!==10) throw conflict('A passing review for the current revision and full escrow are required.');
        state={...state,status:'paid',escrowBalance:0,fixerPaid:8,verifierPaid:2};
        break;
      case 'refund':
        need('funded','submitted','verified','rejected');
        if(now()<state.deadline)throw conflict('Refund is only available after expiry.');
        state={...state,status:'refunded',refunded:state.escrowBalance,escrowBalance:0};
        break;
      case 'reset':
        need('paid','refunded');state=idle();return getState();
      default: throw clientError(400,'Unknown action.');
    }
    add(action);return getState();
  }
  return {getState,act};
}

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
async function actionFrom(req) {
  if(req.headers['sec-fetch-site'] === 'cross-site') throw clientError(403,'Cross-site writes are not accepted.');
  const origin=req.headers.origin;
  if(origin && origin !== 'http://'+req.headers.host) throw clientError(403,'Cross-origin writes are not accepted.');
  if((req.headers['content-type']||'').split(';')[0].trim()!=='application/json') throw clientError(415,'Send application/json.');
  let size=0, data=[];
  for await (const chunk of req) {
    size+=chunk.length;
    if(size>4096) throw clientError(413,'Request is too large.');
    data.push(chunk);
  }
  let args;
  try{args=JSON.parse(Buffer.concat(data).toString('utf8'));}catch{throw clientError(400,'Invalid JSON.');}
  if(!allowed.has(args?.action)) throw clientError(400,'Unknown action.');
  return args.action;
}
export function createAppServer(engine=createLocalEngine()) {
  let busy=false;
  return createServer(async(req,res)=>{
    const send=(status,type,body)=>{res.writeHead(status,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Content-Security-Policy':CSP,'Cache-Control':'no-store'});res.end(body)};
    const json=(status,body)=>send(status,'application/json; charset=utf-8',JSON.stringify(body));
    try {
      const url=new URL(req.url,'http://localhost');
      if(req.method==='GET'&&url.pathname==='/api/state') return json(200,{state:await engine.getState()});
      if(req.method==='POST'&&url.pathname==='/api/action') {
        const action=await actionFrom(req);
        if(busy) throw conflict('Another action is running. Refresh before retrying.');
        busy=true;
        try{
          await engine.act(action);
          return json(200,{state:await engine.getState()});
        }finally{busy=false;}
      }
      const asset=staticAssets.get(url.pathname);
      if(req.method==='GET'&&asset) return send(200,asset[1],await readFile(new URL('./web/'+asset[0],import.meta.url)));
      return json(404,{error:'Not found.'});
    }catch(error){
      if(!error.status) console.error('FixRelay request failed:',error?.name??'Error');
      return json(error.status??500,{error:error.status?error.message:'Action failed. Refresh to check for changes before retrying.'});
    }
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const mode=process.env.FIXRELAY_MODE || 'local';
  if(!['local','testnet'].includes(mode)) throw new Error('FIXRELAY_MODE must be local or testnet.');
  let engine=createLocalEngine();
  if(mode==='testnet'){
    const {createNetworkEngine}=await import(process.env.FIXRELAY_NETWORK_MODULE||'./network.mjs');
    engine=await createNetworkEngine();
  }
  const port=Number(process.env.PORT||3000);
  const server=createAppServer(engine);
  server.listen(port,'127.0.0.1',()=>console.log('FixRelay '+mode+' at http://127.0.0.1:'+server.address().port));
}
