const $ = (id) => document.getElementById(id);
let state = {}, busy = false;
const titles = ['Fund escrow', 'Submit a fix commit', 'Record independent review', 'Approve and split payout'];
const labels = {create:'Fund escrow',submit:'Submit fixture commit',reject:'Record failing review',verify:'Record passing review',approve:'Approve and pay both',refund:'Refund expired escrow',reset:'Reset demo'};
function add(parent, tag, value) {
  const el = document.createElement(tag); el.textContent = value; parent.append(el); return el;
}
function notice(message, isError=false) { $('notice').textContent=message; $('notice').classList.toggle('error',isError); }
function button(action, primary=false) {
  const b=add($('actions'),'button',labels[action]); b.type='button'; b.className=primary?'':'secondary'; b.disabled=busy; b.addEventListener('click',()=>act(action));
}
function render() {
  const raw=String(state.status ?? 'new');
  const key=raw.toLowerCase().replace(/[\s_-]/g,'');
  const known=state.id!==null && state.id!==undefined;
  const stage = /paid|release|complete|approve|refund/.test(key)?4:/verified|passed|accepted/.test(key)?3:/submit|reject|fail|review/.test(key)?2:known?1:0;
  $('network').textContent=state.mode==='testnet'?'STELLAR TESTNET':state.mode?'LOCAL DEMO':'NOT CONNECTED';
  $('id').textContent=known?'#'+state.id:'NEW';
  $('status').textContent=raw.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
  for(const name of ['fixerReward','verifierReward']) $(name).textContent=state[name]??'—';
  $('commit').textContent=state.commit?'Commit: '+state.commit:'';
  $('steps').replaceChildren(); titles.forEach((title,i)=>{const item=add($('steps'),'li',(stage>i?'✓ ':'')+title);if(stage===i)item.setAttribute('aria-current','step')});
  $('actions').replaceChildren();
  if(!state.mode) return;
  if(stage===0) button('create',true);
  if(stage===1) button('submit',true);
  if(stage===2 && /reject|fail/.test(key)) button('submit',true);
  else if(stage===2) {button('verify',true);button('reject');}
  if(stage===3) button('approve',true);
  if(known&&stage<4&&(state.canRefund||state.expired)) button('refund');
  if(known&&stage===4) button('reset');
  $('tx').replaceChildren();
  const txs=Array.isArray(state.transactions)?state.transactions:Object.entries(state.transactions??{}).map(([label,hash])=>({label,hash}));
  for(const tx of txs) {
    const hash=typeof tx==='string'?tx:tx?.hash??tx?.txHash??tx?.tx;
    const name=typeof tx==='string'?'Transaction':tx?.label??tx?.action??tx?.type??'Transaction';
    const li=add($('tx'),'li',name+' ');
    if(state.mode==='testnet'&&/^[a-f\d]{64}$/i.test(hash??'')) {const a=add(li,'a',hash.slice(0,10)+'…'); a.href='https://stellar.expert/explorer/testnet/tx/'+hash; a.target='_blank'; a.rel='noopener noreferrer';a.title=hash;}
    else if(hash) add(li,'span',String(hash));
  }
  if(!txs.length) add($('tx'),'li','No transactions yet.');
  $('actors').replaceChildren();
  for(const actor of ['maintainer','fixer','verifier']) if(state[actor]) {const d=add($('actors'),'div','');add(d,'dt',actor);add(d,'dd',state[actor]);}
}
async function call(path, options={}) {
  const res=await fetch(path,options);
  const data=await res.json();
  if(!res.ok || data.error) throw new Error(typeof data.error==='string'?data.error:'Request could not be completed.');
  return data.state??data;
}
async function refresh() {state=await call('/api/state');render();}
async function act(action) {
  if(busy) return; busy=true;render();notice('Processing '+labels[action].toLowerCase()+'…');
  try {
    await call('/api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});
    await refresh();notice(action==='reject'?'Failing review recorded. Payout remains locked.':'Updated '+(state.mode==='testnet'?'on Stellar testnet.':'in the local demo.'));
  } catch(err) { notice(err.message,true); try{await refresh();}catch{} }
  finally{busy=false;render();}
}
refresh().catch((e)=>{state.status='Unavailable';render();notice('Could not load the escrow: '+e.message,true);});
