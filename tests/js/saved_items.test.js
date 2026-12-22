// Remove, undo and rename for saved lists, games, rules, simulations and ungraded forecasts.
const assert=require("node:assert/strict"),S=require("../../web/saved_items.js");
const docs=new Map([["lists/a",{name:"Old",text:"10 Boyz"}],["forecasts/f1",{id:"f1"}],["forecasts/f2",{id:"f2"}]]),log=[];
const db={doc:p=>({get:async()=>({exists:docs.has(p),data:()=>Object.freeze({...docs.get(p)})}),set:async v=>{docs.set(p,v);},delete:async()=>{docs.delete(p);}})};
let signedIn=true,local=[{id:"r1"}];
globalThis.document={addEventListener:()=>{}};
S.init({db:async()=>signedIn?db:null,load:()=>{},graded:id=>id==="f1",removed:(c,i)=>log.push(c+"/"+i),
  local:{remove:id=>{const g=local.find(x=>x.id===id);local=local.filter(x=>x!==g);return g;},restore:g=>local.push(g)}});
(async()=>{
  await S.rename("a","  New name ");assert.deepEqual(docs.get("lists/a"),{name:"New name",text:"10 Boyz"});
  await assert.rejects(S.rename("a"," "),e=>/name/.test(e.message));
  await S.remove("lists","a");assert.equal(docs.has("lists/a"),false);assert.deepEqual(log,["lists/a"]);
  await S.restore("lists","a");assert.deepEqual(docs.get("lists/a"),{name:"New name",text:"10 Boyz"});
  await assert.rejects(S.restore("lists","a"),e=>/undo/.test(e.message));
  // graded forecasts stay, so the ledger keeps describing every tested forecast
  assert.equal(S.canRemove("forecasts","f1"),false);await assert.rejects(S.remove("forecasts","f1"),e=>/graded/.test(e.message));
  assert.ok(docs.has("forecasts/f1"));await S.remove("forecasts","f2");assert.equal(docs.has("forecasts/f2"),false);
  assert.equal(S.canRemove("grades","x"),false,"only the listed collections");
  await S.remove("local","r1");assert.equal(local.length,0);await S.restore("local","r1");assert.equal(local.length,1);
  signedIn=false;await assert.rejects(S.remove("lists","a"),e=>/sign in/.test(e.message));assert.ok(docs.has("lists/a"));
  const h=S.listsHtml([{id:'x"',name:"<b>"}]);assert.doesNotMatch(h,/<b><b>/);assert.match(h,/data-saved-id="x&quot;"/);
  console.log("Saved items: remove, undo, rename and ledger protection passed");
})().catch(e=>{console.error(e);process.exit(1);});
