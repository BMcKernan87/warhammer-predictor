// Army breakdown: every metric against hand-computed values from tests/js/fixtures/ab_roster.js.
// Run: node tests/js/army_breakdown.test.js  (no rules bundle or private data needed)
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const AB=require("../../web/army_breakdown.js"),C=require("../../web/calc.js"),T=require("../../web/tactics.js"),R=require("../../web/rules_in_play.js");
const web=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const board=new Function("GAME",web("board.js")+";return {DEPLOY40K,BOARD};")("40k");
const deck=JSON.parse(web("missions_40k.json"));
const X=require("./fixtures/ab_roster.js");
const deps={calc:C,tactics:T,rip:R,deployments:board.DEPLOY40K,deck,loadout:X.loadout};
const close=(a,b,msg,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),`${msg}: got ${a}, expected ${b}`);
const frac=([n,d])=>n/d;
const setup={lay:"Hammer and Anvil"};
const F=AB.compute(setup,X.A,X.B,deps);
const names={A:"Space Marines",B:"Orks"};

// ---------------------------------------------------------------- 5 durability kernel (shared with Python)
{
  const cases=JSON.parse(fs.readFileSync(path.join(__dirname,"../fixtures/army_breakdown/durability_cases.json"),"utf8")).cases;
  for(const c of cases){
    const w=C.parseWeapon({name:"w",A:String(c.weapon.attacks),skill:String(c.weapon.skill),S:String(c.weapon.strength),AP:c.weapon.ap?"-"+c.weapon.ap:"0",D:String(c.weapon.damage),type:c.weapon.melee?"Melee":"Ranged",abilities:c.weapon.abilities},"40k");
    const t=c.target,tgt={toughness:t.toughness,save:t.save,invuln:t.invuln,wounds:t.wounds,models:t.models,modelWounds:Array(t.models).fill(t.wounds),fnp:t.fnp,dr:0,halve:false,keywords:[],def:{}};
    const r=C.toDestroy(w,tgt,"40k",{},{per:c.per,firers:c.firers||1});
    assert.equal(r.status,"exact",c.id);
    close(r.expected,frac(c.expected),c.id+" expected steps");
    close(r.effectiveWounds,frac(c.effective_wounds),c.id+" effective wounds");
  }
  // Blast depends on the target's current size: refused, not approximated
  const blast=C.parseWeapon({name:"b",A:"D6",skill:"3",S:"5",AP:"0",D:"1",type:"Ranged",abilities:"Blast"},"40k");
  assert.equal(C.toDestroy(blast,{toughness:4,save:4,wounds:1,models:10,modelWounds:Array(10).fill(1),def:{}},"40k").status,"flagged");
}
// mixed wounds in one sequence (attached unit, leader last): a D6 lascannon kills one model per unsaved wound,
// p = 2/3 x 5/6 x 5/6 = 25/54, six models: E = 6 x 54/25 = 324/25; effective wounds 324/25 x 25/54 x 6 = 36.
{
  const D=F.B.durability; // not used here: A's group is defended against B's weapons
  const las=C.parseWeapon(X.tank.weapons[0],"40k");
  const g=F.units.A.find(U=>U.name==="Gunline + Leader");
  assert.equal(g.defence.status,"exact");assert.deepEqual(g.defence.target.modelWounds,[2,2,2,2,2,4],"bodyguard first, leader last");
  const r=C.toDestroy(las,g.defence.target,"40k");
  close(r.expected,324/25,"lascannon vs attached unit");close(r.effectiveWounds,36,"effective wounds");
  assert.ok(D.length===2);
}

// ---------------------------------------------------------------- output (expected wounds per activation)
const outA=Object.fromEntries(F.A.output.map(o=>[o.name,Object.fromEntries(o.vs.map(v=>[v.name,v]))]));
// Gunline led by Leader (+1 to hit while leading): 10 bolter shots hit 5/6.
// vs Boyz (T5 Sv5+): wound 5+ (1/3), fail save 2/3: 10 x 5/6 x 1/3 x 2/3 = 50/27. Leader's sword: 3 x 5/6 x 1/3 x 5/6 = 25/36. Best 50/27.
close(outA["Gunline + Leader"].Boyz.ranged,50/27,"buffed bolters vs Boyz");
close(outA["Gunline + Leader"].Boyz.melee,25/36,"buffed sword vs Boyz");
// vs Battlewagon (T10 Sv3+): 10 x 5/6 x 1/6 x 1/3 = 25/54; sword 3 x 5/6 x 1/6 x 1/2 = 5/24.
close(outA["Gunline + Leader"].Battlewagon.best,25/54,"buffed bolters vs Battlewagon");
// Lascannon x2: vs Boyz each unsaved kills one W1 model: 2 x 2/3 x 5/6 = 10/9; vs Battlewagon 2 x 2/3 x 2/3 x 5/6 x 6 = 40/9.
close(outA["Lascannon Tank"].Boyz.best,10/9,"lascannon vs Boyz (excess damage lost)");
close(outA["Lascannon Tank"].Battlewagon.best,40/9,"lascannon vs Battlewagon");
close(F.A.armyOutput,425/108,"army output: (125 + 300)/108");

// ---------------------------------------------------------------- 3 points efficiency
{
  const e=Object.fromEntries(F.A.efficiency.map(x=>[x.name,x]));
  close(e["Gunline + Leader"].dealt,125/108,"group mean over Boyz and Battlewagon");
  close(e["Gunline + Leader"].dealtPer100,125/108/180*100,"per 100 points");
  // only enemy weapon is the Choppa: 2/3 x 2/3 (S5 vs T4) x 1/2 (AP-1 vs 3+) = 2/9 per attack, D1, 14 wounds: effective wounds 14
  close(e["Gunline + Leader"].absorbed,14,"absorbed = 14 wounds",1e-9);
  close(e["Lascannon Tank"].absorbed,12,"choppa vs tank: 12 wounds");
  close(e["Lascannon Tank"].absorbedPer100,6,"12 per 200 points");
  // matchup average is points-weighted over both lists
  const all=[...F.A.efficiency,...F.B.efficiency];
  close(F.average.dealtPer100,all.reduce((t,x)=>t+x.dealt,0)/all.reduce((t,x)=>t+x.points,0)*100,"dealt average");
  close(F.average.absorbedPer100,all.reduce((t,x)=>t+x.absorbed,0)/710*100,"absorbed average over 710 points");
}

// ---------------------------------------------------------------- 4 key-piece dependency
{
  const k=Object.fromEntries(F.A.keyPieces.map(x=>[x.unit,x]));
  assert.deepEqual(F.A.keyPieces.map(x=>x.unit),["Lascannon Tank","Gunline + Leader","Gunline (in Gunline + Leader)","Leader (in Gunline + Leader)"]);
  close(k["Lascannon Tank"].share,300/425,"tank");
  // losing the Leader loses its own sword and the +1 to hit: 125/108 - 100/108 (unbuffed bolters 40/27 and 10/27)
  close(k["Leader (in Gunline + Leader)"].loss,25/108,"leader buff");
  assert.deepEqual(k["Leader (in Gunline + Leader)"].buffs,["Leader: Inspiring Command"]);
  // losing the bodyguard leaves the Leader alone and unbuffed: sword 5/9 vs Boyz, 1/6 vs Battlewagon
  close(k["Gunline (in Gunline + Leader)"].loss,125/108-13/36,"bodyguard");
  assert.ok(k["Gunline + Leader"].auras.includes("Leader: Rites of Battle"),"aura listed, not quantified");
  assert.ok(k["Leader (in Gunline + Leader)"].unquantified.includes("Leader: Tactical Precision"),"conditional buff not quantified");
  assert.deepEqual(k["Lascannon Tank"].secondaries.map(x=>x.card).sort(),["Behind Enemy Lines","Bring It Down","No Prisoners","Overwhelming Force"]);
}
{ // leader-buff parser: only single unconditional attack modifiers
  const b=AB.leaderBuffs({name:"L",abilities:[
    {name:"a",text:"While this model is leading a unit, each time a model in that unit makes a melee attack, you can re-roll the Wound roll."},
    {name:"b",text:"While this model is leading a unit, each time a model in that unit makes a ranged attack, that attack has the [LETHAL HITS] ability."},
    {name:"c",text:"While this model is leading a unit, each time a model in that unit makes an attack, if that unit charged this turn, add 1 to the Wound roll."}]});
  assert.deepEqual(b.melee,{rerollWounds:"all"});assert.deepEqual(b.ranged,{lethal:true});
  assert.deepEqual(b.unquantified,["L: c"]);
}

// ---------------------------------------------------------------- 5 durability profile from rosters
{
  const d=Object.fromEntries(F.A.durability.map(x=>[x.name,x]));
  close(d["Lascannon Tank"].rows[0].attacks,216,"choppa vs tank: 1/18 per attack, 12 wounds");
  close(d["Gunline + Leader"].rows[0].attacks,63,"choppa vs attached unit: 14 wounds at 2/9");
  const b=Object.fromEntries(F.B.durability.map(x=>[x.name,x]));
  close(b.Battlewagon.rows.find(r=>r.weapon==="Lascannon").attacks,27/5,"two unsaved lascannon shots at 10/27");
  close(b.Boyz.rows.find(r=>r.weapon==="Bolter").attacks,135,"unbuffed bolter vs 20 Boyz: 4/27 per attack");
  // activations: one Choppa volley is 60 attacks; checked against the same chain built from resolve()
  const g=F.units.A.find(U=>U.name==="Lascannon Tank"),ch=C.parseWeapon(X.boyz.weapons[0],"40k");
  let alive=1,E=0,k=0;for(;k<200&&alive>1e-13;k++){E+=alive;const r=C.resolve(Array(k+1).fill({weapon:ch,firers:20}),g.defence.target,"40k");alive=1-r.pDestroy;}
  close(d["Lascannon Tank"].rows[0].activations,E,"activation chain = repeated resolve()",1e-7);
}
{ // attached leader with a different save or Toughness: the whole attached unit, by allocation groups (05.03),
  // with the bodyguard's highest Toughness while any bodyguard model is on the battlefield (05.02.01)
  const cap={...X.leader,models:[{...X.leader.models[0],inv_sv:"4"}]};
  const m={found:[{unit:X.gunline,models:5,group:1,role:"bodyguard"},{unit:cap,models:1,group:1,role:"leader"}]};
  const U=AB.unitFacts(m,deps)[0];
  assert.equal(U.defence.status,"exact");assert.equal(U.defence.wounds,14);
  assert.deepEqual(U.defence.target.perModel.map(p=>[p.invuln,p.character,p.bodyguard]),[...Array(5).fill([null,false,true]),[4,true,false]]);
  const tough={...X.leader,models:[{...X.leader.models[0],T:"5"}]};
  const T5=AB.unitFacts({found:[{unit:X.gunline,models:5,group:1,role:"bodyguard"},{unit:tough,models:1,group:1,role:"leader"}]},deps)[0].defence;
  assert.equal(T5.status,"exact");assert.equal(T5.target.toughness,+X.gunline.models[0].T,"wound rolls use the bodyguard's Toughness");
}

// ---------------------------------------------------------------- 2 role coverage
{
  const st=s=>Object.fromEntries(F[s].roles.roles.map(r=>[r.role,[r.status,r.units]]));
  assert.deepEqual(st("A"),{antiTank:["thin",["Lascannon Tank"]],antiInfantry:["thin",["Gunline + Leader"]],screen:["missing",[]],actionDoer:["thin",["Gunline + Leader"]],holder:["thin",["Gunline + Leader"]]});
  assert.deepEqual(st("B"),{antiTank:["missing",[]],antiInfantry:["thin",["Boyz"]],screen:["thin",["Boyz"]],actionDoer:["thin",["Boyz"]],holder:["thin",["Boyz"]]});
  assert.match(F.B.roles.roles[0].need,/Lascannon Tank/,"the need names the enemy unit");
}

// ---------------------------------------------------------------- 6 secondary fit
{
  const fa=Object.fromEntries(F.A.fit.rows.map(r=>[r.card,r])),fb=Object.fromEntries(F.B.fit.rows.map(r=>[r.card,r]));
  assert.equal(Object.keys(fa).length,18,"all 18 cards");
  // tank removes 40/9 of 12 wounds (37%) of the Battlewagon; bolters 4%
  assert.deepEqual([fa["Bring It Down"].status,fa["Bring It Down"].pieceNames],["just enough",["Lascannon Tank"]]);
  assert.equal(fa["A Grievous Blow"].status,"short","nothing removes 25% of 20 Boyz");
  assert.equal(fa.Assassination.status,"no targets");
  assert.equal(fa.Cleanse.status,"short","one action-doer, two needed");
  // Boyz: 60 choppa attacks at 1/18 = 3.3 of the tank's 12 wounds (28%)
  assert.equal(fb["Bring It Down"].status,"just enough");
  assert.equal(fb.Assassination.status,"short","no Precision and no lone CHARACTER to kill");
}

// ---------------------------------------------------------------- 7 threat ranges by round (Hammer and Anvil, zones 18" deep)
{
  const t=Object.fromEntries(F.A.threats.rows.map(r=>[r.name,r]));
  // centre (22,30) is 12" from zone A: 9" to control range: Move 6 -> 2 moves, Move 10 -> 1
  assert.equal(t["Gunline + Leader"].objectives.O1.firstRound,2);assert.equal(t["Lascannon Tank"].objectives.O1.firstRound,1);
  // enemy home (34,46) is 28" away: 25" -> Move 6 needs 5 (not by round 3), Move 10 needs 3
  assert.equal(t["Gunline + Leader"].objectives.O3.firstRound,null);assert.equal(t["Lascannon Tank"].objectives.O3.firstRound,3);
  assert.equal(t["Gunline + Leader"].shoot,30);assert.equal(t["Lascannon Tank"].shoot,58);
  assert.equal(F.A.threats.charge50,7,"P(2D6 >= 7) = 21/36, P(>= 8) = 15/36");
  assert.equal(t["Gunline + Leader"].charge50,13);assert.equal(t["Lascannon Tank"].chargeMax,22);
  assert.deepEqual(F.A.threats.byRound.map(b=>b.objectives),[["O1","O2","O4"],["O1","O2","O4","O5"],["O1","O2","O3","O4","O5"]]);
  assert.deepEqual(F.B.threats.byRound[0].objectives,["O1","O3","O5"]);
  const none=AB.compute({},X.A,X.B,deps);assert.equal(none.A.threats.deployment,null);
}
{ // Deep Strike adds objectives from round 2 (arrival area from Rules in play)
  const m={found:[...X.A.found,{unit:X.termies,models:5}]};
  const F2=AB.compute(setup,m,X.B,deps),r=F2.A.threats.rows.find(x=>x.name==="Terminators");
  const rip=R.reserveTable(m,"A",setup,deps).rows.find(x=>x.unit==="Terminators");
  for(const o of F2.A.threats.objectives)if(rip.objectives.includes(o.name))assert.ok(r.objectives[o.id].firstRound<=2,o.name);
}

// ---------------------------------------------------------------- 1 unit swap impact
{
  const S=AB.swapImpact(setup,X.A,X.B,"A",{remove:[2]},deps);
  const v=Object.fromEntries(S.delta.vsKey.map(x=>[x.target,x]));
  close(v.Boyz.before,50/27+10/9,"vs Boyz before");close(v.Boyz.after,50/27,"vs Boyz after");
  close(v.Battlewagon.before,25/54+40/9,"vs Battlewagon before");close(v.Battlewagon.after,25/54,"after");
  assert.deepEqual([S.delta.oc.before,S.delta.oc.after],[14,11],"OC 5x2 + 1 + 3");
  close(S.delta.absorbed.before,26,"14 + 12");close(S.delta.absorbed.after,14,"14");
  assert.deepEqual(S.delta.roles.after,["Anti-tank","Screen"]);
  assert.ok(S.delta.secondaries.some(x=>x.card==="Bring It Down"&&x.after==="short"));
  // adding a Precision unit to B: 3 sniper shots at 5/6 x 2/3 x 2/3 = 10/27, D3 into the W4 Leader needs two
  const p=10/27,P=3*p*p*(1-p)+p*p*p;
  const S2=AB.swapImpact(setup,X.A,X.B,"B",{add:[{unit:X.sniper,models:3}]},deps);
  assert.deepEqual(S2.delta.precisionThreat.before,[]);
  close(S2.delta.precisionThreat.after[0].max,Math.round(P*1e4)/1e4,"Precision threat on the Leader",1e-12);
  // removing the bodyguard leaves the Leader alone; adding Deep Strike adds a reserve threat
  const S3=AB.swapImpact(setup,X.A,X.B,"A",{remove:[0],add:[{unit:X.termies,models:5}]},deps);
  assert.deepEqual(S3.delta.reserveUnits.after,["Terminators"]);
  assert.ok(S3.after.A.output.some(o=>o.name==="Leader"),"the leader becomes a lone unit");
}

// ---------------------------------------------------------------- Pip facts block and claim checks
{
  const block=AB.factsBlock(F,names);
  assert.match(block,/^ARMY BREAKDOWN/);
  for(const k of ["ROLES","EFFICIENCY","KEY PIECES","DURABILITY","SECONDARY FIT","OBJECTIVES IN REACH","THREAT RANGES"])assert.ok(block.includes(k),k);
  assert.ok(!/player|elo|win rate/i.test(block),"no player or results data in the block");
  const bad={analysis:"The Space Marines have no anti-tank, so the Battlewagon is free. The Boyz cannot hurt the Lascannon Tank.",
    moves:[{reasoning:"The Gunline grabs the centre on turn 1."},{reasoning:"Space Marines score Cleanse with the Gunline every turn."}]};
  const flags=AB.checkClaims(bad,F,names);
  assert.deepEqual(flags.map(f=>f.kind).sort(),["damage","reach","role","secondary"]);
  assert.match(flags.find(f=>f.kind==="reach").fact,/earliest round 2/);
  const good={analysis:"The Orks have no anti-tank, so the Lascannon Tank is safe from shooting. The Boyz can hurt the Lascannon Tank in combat.",
    moves:[{reasoning:"The Lascannon Tank reaches the centre on turn 1."},{reasoning:"The Gunline reaches the centre in round 2."},{reasoning:"Space Marines cannot score Cleanse reliably."}]};
  assert.deepEqual(AB.checkClaims(good,F,names),[],"consistent plan is not flagged");
}
// page html: one section per metric, tables scroll sideways
{
  const h=AB.html(F,names);
  for(const k of ["Role coverage","Points efficiency","Key pieces","Durability: Space Marines","Durability: Orks","Secondary fit","Threat ranges"])assert.ok(h.includes(k),k);
  assert.equal((h.match(/<div class="scroll"><table>/g)||[]).length,(h.match(/<table>/g)||[]).length);
  const sw=AB.swapHtml(AB.swapImpact(setup,X.A,X.B,"A",{remove:[2]},deps),names);
  assert.match(sw,/Output vs Boyz/);assert.match(sw,/Objective Control/);assert.match(sw,/Precision exposure/);
}
{ // 04.01: one melee weapon per model (the strongest against the target), Extra Attacks on top; 24.07 pistols;
  // placeholder weapons with no attacks are skipped
  const mob=X.unit("Mob",{n:5,W:1,weapons:[X.wpn("Big choppa",{melee:true,A:2,BS:3,S:6,AP:1,D:2}),X.wpn("Choppa",{melee:true,A:3,BS:3,S:4}),
    X.wpn("Squig",{melee:true,A:1,BS:4,S:3,ab:"Extra Attacks"}),X.wpn("Slugga",{A:1,BS:5,S:4,range:12,ab:"Pistol"}),X.wpn("Shoota",{A:2,BS:5,S:4,range:18}),
    {name:"Ammo runt",range:"Melee",A:"0",skill:"-",S:"-",AP:"-",D:"-",type:"Melee",abilities:""}]});
  const e={unit:mob,models:5},list=AB.weaponsOf(e,deps);
  assert.deepEqual(list.map(w=>w.name),["Big choppa","Choppa","Squig","Shoota"],"pistol left out (not a VEHICLE/MONSTER), placeholder skipped");
  const pick=AB.meleePick(list.filter(w=>w.melee),5,w=>w.name==="Big choppa"?2:w.name==="Choppa"?1:0);
  assert.deepEqual(pick.map(x=>[x.w.name,x.n]),[["Big choppa",5],["Squig",5]],"five models, five melee weapons, plus Extra Attacks");
  const walker=X.unit("Walker",{kw:["Vehicle"],n:1,weapons:[X.wpn("Flamer",{A:1,BS:3,S:4,range:12,ab:"Pistol"}),X.wpn("Cannon",{A:2,BS:3,S:9})]});
  assert.deepEqual(AB.weaponsOf({unit:walker,models:1},deps).map(w=>w.name),["Flamer","Cannon"],"a VEHICLE fires its pistols too");
  // the melee volley against Boyz uses 5 Big choppas, never 5 Big choppas plus 5 Choppas
  const G={name:"Mob",members:[e],refs:[],characters:[],bodyguard:null};
  const U={id:"G9",name:"Mob",G,members:[e],weapons:[{e,list}]};
  const def=AB.unitFacts({found:[{unit:X.boyz,models:20}]},deps)[0].defence;def.key="boyz";
  const v=AB.volleyDamage(U,[e],def,deps);
  const bc=C.parseWeapon(mob.weapons[0],"40k"),sq=C.parseWeapon(mob.weapons[2],"40k");
  close(v.melee,C.resolve([{weapon:bc,firers:5},{weapon:sq,firers:5}],def.target,"40k").expectedDamage,"one melee weapon per model");
}
console.log("Army breakdown: all seven metrics match their hand-computed fixtures");

// ---------------------------------------------------------------- 7b Scouts, Infiltrators and stated transports (2026-12-22)
{
  const {unit}=X,scoutsAb=n=>({name:"Scouts "+n+'"',text:""}),inf={name:"Infiltrators",text:""};
  const reach=(found,name)=>AB.compute(setup,{found},X.B,deps).A.threats.rows.find(r=>r.name===name);
  const foot=(name,ab,o={})=>unit(name,{n:5,M:6,ab,...o});
  // Hammer and Anvil: the centre is 9" from zone A to control range; Move 6 alone is round 2.
  // Scouts 6" leaves 3" to walk: round 1. The centre is 12" from the enemy zone, so the 8" gap doesn't bind.
  const sc=reach([{unit:foot("Scout Squad",[scoutsAb(6)]),models:5}],"Scout Squad").objectives.O1;
  assert.deepEqual([sc.walk,sc.firstRound,sc.via],[1,1,"Scouts"]);
  assert.equal(reach([{unit:foot("Fast Scouts",[scoutsAb(9)]),models:5}],"Fast Scouts").objectives.O1.walk,0,"9\" of Scouts is enough before round 1");
  const inft=reach([{unit:foot("Lurkers",[inf]),models:5}],"Lurkers");
  assert.deepEqual([inft.objectives.O1.walk,inft.objectives.O1.via],[0,"Infiltrators"]);
  // the enemy home is inside their zone: stand more than 8" from the zone, so 5.01" short of control range: one move of 6
  assert.deepEqual([inft.objectives.O3.walk,inft.objectives.O3.firstRound],[1,1]);
  // every model needs it: a leader without Scouts stops the unit; one that gains it by attaching doesn't
  const lead=ab=>[{unit:foot("Scout Squad",[scoutsAb(6)]),models:5,group:1,role:"bodyguard"},{unit:foot("Captain",ab,{kw:["Infantry","Character"],n:1}),models:1,group:1,role:"leader"}];
  const no=reach(lead([]),"Scout Squad + Captain");
  assert.equal(no.objectives.O1.firstRound,2);assert.ok(no.notes.some(n=>/Scouts on some models only/.test(n)));
  const P=ab=>R.preBattle(R.groups({found:lead(ab)})[0]);
  assert.equal(P([scoutsAb(8)]).scouts,6,"the shorter distance");
  assert.equal(P([{name:"Pathfinder",text:'If this model is attached to a Scout Squad unit during the Declare Battle Formations step, this model has the Scouts 6" ability.'}]).scouts,6);
  assert.equal(P([{name:"Pathfinder",text:'If this model is attached to a Heavy Squad unit during the Declare Battle Formations step, this model has the Scouts 6" ability.'}]).scouts,null);
  assert.equal(P([{name:"Array",text:'This unit has Scouts 7".'}]).scouts,7,"a grant to the whole unit");
  // a stated transport (Move 10): out within 3" after its move is 13" of the 9" needed; getting out first gives only 3" + 5"
  const ride={unit:unit("Carrier",{n:1,M:10,kw:["Vehicle","Transport"]}),models:1};
  const inside=t=>[ride,{unit:foot("Riders",[],{M:5}),models:5,deploy:{kind:"embarked",text:"embarked in Carrier",t}}];
  const rd=reach(inside("Carrier"),"Riders");
  assert.deepEqual([rd.objectives.O1.firstRound,rd.objectives.O1.via],[1,"transport"]);
  assert.equal(rd.objectives.O3.firstRound,3,"25\": two rides and 3\" is 23\", so round 3");
  assert.equal(rd.charge50,3+5+7,"out before it moves, then move and charge");
  const lost=reach(inside(undefined),"Riders");
  assert.equal(lost.objectives.O1.firstRound,null);assert.equal(lost.charge50,null);assert.ok(lost.notes.some(n=>/name the transport/.test(n)));
  // the opening tempo uses the same reach
  const rb=R.reachFromBoard(setup,{found:[{unit:foot("Scout Squad",[scoutsAb(6)]),models:5}]},X.B,deps);
  assert.equal(rb.reach.A.O1,1);
}
