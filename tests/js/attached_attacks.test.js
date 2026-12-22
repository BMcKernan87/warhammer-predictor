// Attacks on attached 40K units in the step-through plan's dice and in "Play the game out": bodyguard and characters
// are one target, Precision may pick the character out, and same-name ranged/melee profiles are told apart.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const C=require("../../web/calc.js"),E=require("../../web/engagement.js");
const near=(a,b,m)=>assert.ok(Math.abs(a-b)<1e-9,`${m||""} ${a} vs ${b}`);
const model=(name,W,T="4",Sv="7+")=>({name,W:String(W),T,Sv,OC:"1"});
const body={name:"Guard",models:[model("Guard",1)],composition:["3 Guard models"],weapons:[],abilities:[],keywords:["Infantry"]};
const boss={name:"Boss",models:[model("Boss",2)],composition:["1 Boss"],keywords:["Infantry","Character"],abilities:[],
  weapons:[{name:"Staff",type:"Ranged",A:"2",skill:"-",S:"8",AP:"0",D:"1",abilities:"Torrent"},{name:"Staff",type:"Melee",A:"1",skill:"2",S:"8",AP:"0",D:"1",abilities:""}]};
const sniper={name:"Sniper",models:[model("Sniper",3)],composition:["1 Sniper"],keywords:["Infantry"],abilities:[],
  weapons:[{name:"Rifle",type:"Ranged",A:"1",skill:"-",S:"8",AP:"0",D:"2",abilities:"Torrent, Precision"},{name:"Gun",type:"Ranged",A:"3",skill:"-",S:"8",AP:"0",D:"1",abilities:"Torrent"},
    {name:"Knife",type:"Melee",A:"1",skill:"2",S:"8",AP:"0",D:"1",abilities:""}]};
const rifle=C.parseWeapon(sniper.weapons[0],"40k"),gun=C.parseWeapon(sniper.weapons[1],"40k"),p=5/6; // S8 into T4: wounds on 2+, no save

// groupTarget and namedDestroyed against hand calculation
const mem=(f={})=>[{unit:body,models:3,starting:3,bodyguard:true,...f.body},{unit:boss,models:1,starting:1,...f.boss}];
let G=E.groupTarget(C,mem(),1);
assert.equal(G.target.models,4);assert.equal(G.nonCharacter,3);
let r=C.resolve([{weapon:rifle,firers:1}],G.target,"40k",{},G.opts);
near(E.namedDestroyed(G,r),p,"one Precision hit of damage 2 kills a 2-wound character");
G=E.groupTarget(C,mem(),0);
near(E.namedDestroyed(G,C.resolve([{weapon:gun,firers:1}],G.target,"40k",{},G.opts)),p**3,"three wounds clear three guards");
near(E.namedDestroyed(G,C.resolve([{weapon:rifle,firers:1}],G.target,"40k",{},G.opts)),0,"the Precision shot went into the character");
// both weapons: the rifle kills the boss, then the gun needs all three guards
G=E.groupTarget(C,mem(),1);r=C.resolve([{weapon:rifle,firers:1},{weapon:gun,firers:1}],G.target,"40k",{},G.opts);
near(r.precision.pBodyguardDestroyed,p**3);near(r.precision.pFirstCharacterDestroyed,p);
// wounds already lost: one guard left and a boss on 1 wound, no Precision: 2 wounds needed
G=E.groupTarget(C,mem({body:{models:1},boss:{first:1}}),1);
near(E.namedDestroyed(G,C.resolve([{weapon:gun,firers:1}],G.target,"40k",{},{...G.opts,noPrecision:true})),p**3+3*p*p*(1-p));
// a leader's own to-hit modifier is not settled for the whole unit, so it is refused
const shy={...boss,abilities:[{name:"Shroud",text:"Each time an attack targets this model, subtract 1 from the hit roll."}]};
assert.match(E.groupTarget(C,[mem()[0],{unit:shy,models:1,starting:1}],0).error,/own hit, wound or AP/);

// weapons sharing a name need the mode
const load=new Map([["Staff",1]]),v=mode=>E.volley({weapons:[{name:"Staff",models:1}],profiles:boss.weapons,maxModels:1,loadout:load,mode});
assert.equal(v("shoot").profiles[0].raw.type,"Ranged");assert.equal(v("fight").profiles[0].raw.type,"Melee");
assert.equal(v(null).needsMode,true);

// Age of Sigmar cover: -1 to hit unless the target flies or charged
const club=C.parseWeapon({name:"Club",type:"Melee Weapon",A:"6",hit:"3+",wound:"3+",rend:"-",D:"1",abilities:""},"aos");
const aos=kw=>({name:"T",toughness:null,save:7,invuln:null,wounds:1,models:10,fnp:null,dr:0,keywords:kw,def:{}});
const hit=(kw,mods)=>C.resolve([{weapon:club,firers:1}],aos(kw),"aos",mods).expectedDamage;
near(hit([],{cover:true})/hit([],{}),(3/6)/(4/6));near(hit(["FLY"],{cover:true}),hit([],{}));near(hit([],{cover:true,targetCharged:true}),hit([],{}));

// the walkthrough: state is taken off the right members
const unit=(u,extra)=>({unit:u,models:u===body?3:1,...extra});
const MATCH={a:{found:[unit(sniper)]},b:{found:[unit(body,{group:1,role:"bodyguard"}),unit(boss,{group:1,role:"leader"})]}};
const ctx=vm.createContext({C,WHEngagement:E,GAME:"40k",MATCH,RS:{a:null,b:null},console,enhAbility:()=>null,fx:(x,d=2)=>(+x).toFixed(d),pfmt:x=>(x*100).toFixed(1)+"%",
  urLoadout:u=>new Map(u.weapons.map(w=>[w.name,1])),Math:Object.assign(Object.create(Math),{random:()=>0.5})});
for(const k of Object.getOwnPropertyNames(Math))if(k!=="random")ctx.Math[k]=Math[k];
vm.runInContext(fs.readFileSync(path.join(__dirname,"../../web/sim.js"),"utf8"),ctx);
const run=code=>vm.runInContext(code,ctx);
run(`var S; function fresh(){S={...buildRoster(),mode:"likely",turnCharges:{},turnUsed:new Set(),round:2,phaseRank:0};S.order.forEach(id=>S.units[id].pos="midfield");SIM=S;}fresh();`);
let x=run(`applyMove(S,{unit:"A1",type:"shoot",phase:"Shooting",target:"B2",weapons:[{name:"Rifle",models:1}]},"A")`);
assert.equal(x.ok,true,x.note);near(x.pDestroy,p);assert.equal(run("S.units.B2.status"),"destroyed");assert.equal(run("S.units.B1.wl"),3,"the bodyguard is untouched");
assert.match(run(`resultText(${JSON.stringify(x)},{})`),/Boss destroyed/);
run("fresh()");x=run(`applyMove(S,{unit:"A1",type:"shoot",phase:"Shooting",target:"B2",weapons:[{name:"Gun",models:1}]},"A")`);
assert.match(x.redirect,/bodyguard first/);assert.equal(run("S.units.B1.wl"),0);assert.equal(run("S.units.B2.wl"),2);assert.equal(run("S.units.B2.attachedTo"),null,"the character stands alone once its unit is gone");
assert.ok(x.spec.target.group.length===2&&x.spec.attacker.mode==="shoot");
// a charge into the unit engages its character: it can fight back, and be fought
run(`fresh();applyMove(S,{unit:"A1",type:"charge",phase:"Charge",target:"B1",distance:4},"A")`);
x=run(`applyMove(S,{unit:"B2",type:"fight",phase:"Fight",target:"A1",weapons:[{name:"Staff",models:1}]},"A")`);
assert.equal(x.ok,true,x.note);near(x.expected,p*p);
x=run(`applyMove(S,{unit:"A1",type:"fight",phase:"Fight",target:"B2",weapons:[{name:"Knife",models:1}]},"A")`);
assert.equal(x.ok,true,x.note);assert.equal(run("S.units.B1.wl"),2);
console.log("Attacks on attached units, Precision, same-name profiles and AoS cover passed");
