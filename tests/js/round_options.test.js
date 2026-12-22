"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {JSDOM}=require("jsdom"),{unit}=require("./fixtures/ab_roster.js");
const opts=require("../../web/round_options.js"),field=require("../../web/battlefield.js");
const row=(name,n,...kw)=>({models:n,unit:unit(name,{n,kw:["Orks",...kw]})});
const truck=()=>row("Trukk",1,"Transport","Vehicle");
const group=n=>[
  {...row("Meganobz",n,"Infantry","Mega Armour"),group:1,role:"bodyguard"},
  {...row("Nazdreg",1,"Character","Infantry","Mega Armour"),group:1,role:"leader"}
];
const orks=(...found)=>({game:"40k",faction:"Orks",rules:{},match:{found}});
const setup=()=>({game:"40k",side:"A",before:orks(truck(),...group(3),truck()),
  after:orks(...group(5),truck(),truck()),enemy:{...orks({models:5,unit:unit("Warriors")}),faction:"Necrons"}});
function mount(t,o){
  const dom=new JSDOM("<section></section>");
  t.after(()=>dom.window.close());
  const panel=dom.window.document.querySelector("section"),get=k=>panel.querySelector('[data-round="'+k+'"]');
  panel.innerHTML=opts.controls(o);
  const change=values=>{
    for(const [k,v] of Object.entries(values))get(k)[typeof v==="boolean"?"checked":"value"]=v;
    opts.refresh(panel,o);
  };
  change({});
  return {panel,get,change,read:()=>opts.config(panel),text:()=>get("seatCheck").textContent};
}
test("40K command defaults and reactions use opt-in CP and respect disabled Battle-shock",t=>{
  const {get,change,read}=mount(t,setup());
  assert.deepEqual(read(),{shock:true,reanimation:true,bravery:false,strats:false,intervention:"off",ride:null});
  assert.ok(get("passenger").disabled&&get("exitRound").disabled);
  change({reanimation:false,bravery:true,strats:true,intervention:"leap"});
  assert.deepEqual(read(),{shock:true,reanimation:false,bravery:true,strats:true,intervention:"leap",ride:null});
  change({shock:false,intervention:"fray"});
  assert.equal(get("bravery").disabled,true);
  assert.deepEqual(read(),{shock:false,reanimation:false,bravery:false,strats:true,intervention:"fray",ride:null});
});
test("skip unsupported games and benchmarks, and hide transports without Ork choices",t=>{
  for(const o of [{game:"aos"},{...setup(),benchmark:true},{...setup(),setup:{benchmark:true}}]){
    const {panel,read}=mount(t,o);
    assert.equal(panel.innerHTML,"");
    assert.deepEqual(read(),{});
  }
  const o=setup();
  for(const before of [o.enemy,orks(truck()),orks(truck(),{...row("Boyz",10,"Infantry"),deploy:{kind:"reserves"}})])
    assert.equal(mount(t,{...o,before}).get("carrier"),null);
  assert.equal(mount(t,{...o,before:orks(truck()),enemy:orks(...group(3))}).get("carrier"),null);
});
test("the full attached group and seats are checked in both builds across roster reordering",t=>{
  const o=setup(),{change,read,text}=mount(t,o);
  change({carrier:"A1"});change({passenger:"A2"});
  assert.deepEqual(read().ride,{carrier:"A1",passenger:"A2",mode:"tactical",round:2});
  assert.match(text(),/Current · A1 ← A2 · Fits.*Nazdreg 1×2.*8\/12 spaces/);
  assert.match(text(),/Edited · A2 ← A1 · Fits.*12\/12 spaces/);
  change({exitMode:"rapid",exitRound:"5"});
  assert.deepEqual(read().ride,{carrier:"A1",passenger:"A2",mode:"rapid",round:5});
  o.after=orks(...group(6),truck());
  change({});
  assert.match(text(),/Edited · A2 ← A1 · Blocked.*14\/12 spaces/);
  change({carrier:"A3"});
  assert.match(text(),/Edited · .*missing/);
});
test("remap preserves separate copies by occurrence, opponent IDs and missing selections",()=>{
  const o={...setup(),side:"B",after:orks(truck(),truck(),...group(3))};
  const teams=field.roster(o);
  assert.deepEqual(["B1","B2","B3","A1","B9","B0","D3"].map(id=>opts.remap(teams,o.side,id)),
    ["B1","B3","B2","A1",null,null,null]);
  teams.after.splice(1,1);
  assert.equal(opts.remap(teams,"B","B3"),null);
});
test("one ride in an Ork mirror match always uses the carrier's side, including side B",t=>{
  const {get,change,read,text}=mount(t,{...setup(),side:"B",enemy:orks(truck(),...group(4))});
  assert.equal(get("reanimation"),null);
  change({carrier:"B1"});change({passenger:"B2"});
  assert.match(text(),/Current · B1 ← B2/);
  change({carrier:"A1"});
  assert.equal(get("passenger").value,"");
  assert.ok(get("passenger").querySelector('[value="B2"]').disabled);
  assert.throws(read,/passenger/);
  change({passenger:"A2"});
  assert.match(text(),/Opponent in both builds · A1 ← A2.*10\/12 spaces/);
  assert.doesNotMatch(text(),/Edited/);
  change({carrier:""});
  assert.equal(read().ride,null);
  assert.equal(text(),"");
});
test("loaded names render as text in both choices and the live capacity report",t=>{
  const name="Boyz </option><img src=x>";
  const {panel,change,text}=mount(t,{...setup(),before:orks(truck(),row(name,10,"Infantry")),after:null});
  change({carrier:"A1"});change({passenger:"A2"});
  assert.ok(text().includes(name));
  assert.equal(panel.querySelector("img"),null);
});
test("the browser API can check an opponent's transport from the Necron side",t=>{
  const dom=new JSDOM("<section></section>",{runScripts:"outside-only"}),w=dom.window;
  t.after(()=>w.close());
  w.WHBattlefield=field;
  w.WHRoundTransport=require("../../web/round_transport.js");
  w.eval(require("node:fs").readFileSync(require.resolve("../../web/round_options.js"),"utf8"));
  const o=setup(),swap={...o,before:o.enemy,enemy:o.before,after:null};
  const api=w.WHRoundOptions,panel=w.document.querySelector("section");
  panel.innerHTML=api.controls(swap);
  panel.querySelector('[data-round="carrier"]').value="B1";
  api.refresh(panel,swap);
  panel.querySelector('[data-round="passenger"]').value="B2";
  api.refresh(panel,swap);
  assert.match(panel.textContent,/Opponent · B1 ← B2 · Fits.*8\/12/);
  assert.equal(api.config(panel).ride.passenger,"B2");
});
