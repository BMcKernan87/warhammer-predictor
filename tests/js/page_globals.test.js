// Every page script, loaded in index.html order into one window: none may replace a global that an earlier
// script set. 2026-12-16 to 12-22, scenario_contract.js replaced scenario.js's WHScenario and the Scenario
// sub-tab never opened. Needs jsdom. Run: NODE_PATH=/tmp/wh-ui/node_modules node tests/js/page_globals.test.js
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const web=path.join(__dirname,"../../web"),html=fs.readFileSync(path.join(web,"index.html"),"utf8");
const order=[...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1]).filter(s=>!/^https?:/.test(s));
assert.ok(order.length>100,"page scripts found");
const dom=new JSDOM("<!DOCTYPE html><body></body>",{runScripts:"outside-only",url:"http://localhost/"});
const w=dom.window,owner=new Map(),clashes=[],failed=[];
const snap=()=>{const m=new Map();for(const k of Object.getOwnPropertyNames(w)){try{m.set(k,w[k]);}catch{}}return m;};
for(const f of order){
  const before=snap();
  try{w.eval(fs.readFileSync(path.join(web,f),"utf8")+"\n//# sourceURL="+f);}catch(e){failed.push(f+": "+e.message);}
  for(const k of Object.getOwnPropertyNames(w)){let v;try{v=w[k];}catch{continue;}
    if(before.has(k)&&!Object.is(before.get(k),v)&&owner.has(k))clashes.push(`${k}: set by ${owner.get(k)}, replaced by ${f}`);
    if(!before.has(k)&&!owner.has(k))owner.set(k,f);}
}
assert.deepEqual(clashes,[],"no page script replaces another script's global");
assert.equal(typeof w.WHScenario.mount,"function");
console.log(`page globals: ok (${order.length} scripts, ${owner.size} globals${failed.length?`, ${failed.length} need the full page to run: `+failed.map(x=>x.split(":")[0]).join(", "):""})`);
