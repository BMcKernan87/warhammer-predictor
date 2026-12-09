// Saved units (web/saved_units.js): attacks, targets and Attack calculator pins, per game, in a storage object.
const assert=require("node:assert/strict");
const SV=require("../../web/saved_units.js");
const mem=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m};};
const disk=mem(),s=SV.create(disk);
const f={attacks:"2",firers:5,hit:3,S:4,ap:-1,D:"1",T:4,save:3,invuln:"",fnp:"",models:5,W:2,lethal:true,sus:0,dev:false,melee:false,hitMod:0,woundMod:0,rrh:"",rrw:""};
const a=s.add("40k","attacker","Immortals",f),t=s.add("40k","target","Intercessors",f);
assert.deepEqual(Object.keys(a.data).sort(),SV.FIELDS["40k"].attacker.slice().sort(),"an attack keeps only the attack half");
assert.deepEqual(t.data,{T:4,save:3,invuln:"",fnp:"",models:5,W:2},"a target keeps only the target half");
assert.equal(s.list("40k","attacker").length,1);assert.equal(s.list("aos").length,0,"games kept apart");
// same name replaces; a new store on the same storage sees the items
s.add("40k","attacker","immortals",{...f,ap:-2});
const s2=SV.create(disk);assert.equal(s2.list("40k","attacker").length,1);assert.equal(s2.list("40k","attacker")[0].data.ap,-2);
assert.ok(s2.remove(t.id));assert.equal(s.list("40k","target").length,0);
// AoS fields
const x=s.add("aos","attacker","",{attacks:"3",firers:10,hit:4,wound:3,rend:1,D:"1",crit:"mortal",save:4,models:5,W:2});
assert.equal(x.label,"My unit");assert.deepEqual(Object.keys(x.data).sort(),["D","attacks","crit","firers","hit","rend","wound"]);
// bad storage contents are ignored, never thrown
disk.setItem(SV.KEY,"{not json");assert.deepEqual(SV.create(disk).list("40k"),[]);
// a limit per kind and game
for(let i=0;i<45;i++)s.add("40k","target","T"+i,f);assert.equal(s.list("40k","target").length,40);assert.equal(s.list("40k","target")[0].label,"T5");
// pins: found on either side, by unit name
const U={A:[{name:"Boyz"},{name:"Nobz"}],B:[{name:"Intercessors"},{name:"Terminators"}]};
const p=s.add("40k","matchup","Nobz → Terminators",{side:"A",attacker:"Nobz",target:"Terminators",mode:"melee",sel:{"0:Choppa:m":5}});
assert.deepEqual(SV.findPin(p,U),{side:"A",att:1,tgt:1});
assert.deepEqual(SV.findPin(p,{A:U.B,B:U.A}),{side:"B",att:1,tgt:1},"lists swapped: found on the other side");
assert.equal(SV.findPin(p,{A:U.A,B:[{name:"Rhino"}]}),null);
const st={side:"A",att:0,tgt:0,mode:"ranged",sel:{}};
assert.equal(SV.applyPin(s,p.id,U,st),"");assert.equal(st.att,1);assert.equal(st.tgt,1);assert.equal(st.mode,"melee");assert.equal(st.sel["0:Choppa:m"],5);assert.equal(st.pinSel,true);
assert.match(SV.applyPin(s,p.id,{A:[],B:[]},{}),/isn't in the loaded lists/);
assert.equal(SV.pinLabel({attacker:"A",target:"B",mode:"melee"},"melee"),"A → B (melee)");
// chips escape names
const esc=v=>String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
s.add("40k","attacker","<b>x</b>",f);assert.ok(!/<b>x<\/b>/.test(SV.chipsHtml(s.list("40k","attacker"),esc)));
// no localStorage (Node): falls back to memory
assert.ok(SV.create().add("40k","target","X",f));
console.log("saved_units: ok");
