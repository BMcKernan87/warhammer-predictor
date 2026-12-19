// Age of Sigmar core commands (web/aos_commands.js) against hand-worked dice values. No rules bundle needed.
const assert=require("node:assert/strict");
const C=require("../../web/aos_commands.js"),X=require("../../web/aos_play.js"),R=require("./fixtures/aos_roster.js");
const close=(a,b,msg,eps=1e-3)=>assert.ok(Math.abs(a-b)<=eps,`${msg}: got ${a}, expected ${b}`);

// the ten General's Handbook 2026-27 commands, with Counter-charge the only 2 CP one; aos_play's short list matches
assert.equal(C.COMMANDS.length,10);assert.deepEqual(C.COMMANDS.filter(c=>c[1]===2).map(c=>c[0]),["Counter-charge"]);
assert.deepEqual(X.CORE_COMMANDS.map(c=>c[0]).sort(),C.COMMANDS.map(c=>c[0]).sort());
// CP: 4, +1 underdog, +1 fewer auxiliary units
assert.equal(C.cpBudget(),4);assert.equal(C.cpBudget({underdog:true}),5);assert.equal(C.cpBudget({underdog:true,fewerAuxiliary:true}),6);

// Rally: 6 dice at 4+ -> Binomial(6, 1/2): mean 3; P(>=2) = 57/64; P(>=4) = 22/64; P(all 6) = 1/64
{
  const r=C.rally({health:2,damage:1,slain:2});
  close(r.mean,3,"mean rally points");close(r.oneModel,57/64,"return 1 Health-2 model");close(r.twoModels,22/64,"return 2 models");close(r.healAll,63/64,"heal 1 damage");
  // whole models first: k points -> min(2, floor(k/2)) models x 2 + leftover heal (max 1)
  const B=[1,6,15,20,15,6,1].map(c=>c/64),want=[0,1,2,3,4,5,6].reduce((t,k)=>{const m=Math.min(2,Math.floor(k/2)),l=k-2*m;return t+B[k]*(2*m+Math.min(l,1));},0);
  close(r.restored,want,"expected Health restored",2e-3);
  assert.equal(C.rally({health:0}),null);
}
// Redeploy D6": 4" needs 4+ = 1/2; 7" impossible; run vs At the Double
close(C.redeploy(4),0.5,"redeploy 4\"");assert.equal(C.redeploy(7),0);assert.equal(C.redeploy(0),1);
{const r=C.run(5,9);close(r.run,0.5,"Move 5 + D6 >= 9");assert.equal(r.atTheDouble,1);assert.equal(C.run(5,12).atTheDouble,0);}
// charge 9": 2D6 >= 9 (end within 1/2") = 10/36; re-roll = 1-(26/36)^2
{const f=C.forwardToVictory(9);close(f.once,10/36,"charge 9\"");close(f.reroll,1-(26/36)**2,"with Forward to Victory");}
close(C.charge(7.5),21/36,"charge 7.5\" matches the planner");
// Power Through: D3 mean 2; with a 6+ ward each point passes 5/6 -> 5/3; needs lower target Health and a charge
{
  const p=C.powerThrough({ownHealth:10,targetHealth:2});assert.equal(p.eligible,true);close(p.mean,2,"D3 mean");
  const w=C.powerThrough({ownHealth:10,targetHealth:2,ward:6,remaining:3});close(w.mean,5/3,"after 6+ ward");close(w.kill,(1/3)*(5/6)**3,"all 3 points through");
  assert.equal(C.powerThrough({ownHealth:2,targetHealth:2}).eligible,false);assert.equal(C.powerThrough({charged:false,ownHealth:5,targetHealth:1}).eligible,false);
}
// Magical Intervention: casting value 7 at -1 = 2D6 >= 8 = 15/36 (42%), via aos_magic.js
assert.match(C.checkText("magic",{cv:7}),/Cast: 42%/);
assert.match(C.checkText("counter",{distance:9}),/Counter-charge \(2 CP\) at 9": 27\.8%/);

// Rules in play lines for Pip: all ten commands, CP rules, per-army candidates from the warscrolls
{
  const F=X.rip.compute({},R.A,R.B,{}),txt=X.rip.factsBlock(F);
  for(const [n] of C.COMMANDS)assert.ok(txt.includes(n),n);
  assert.match(txt,/gains 4 CP/);assert.match(txt,/Army A: Power Through .*candidates Night Knights \(Health 3\)/);
  assert.match(txt,/Army A: Magical Intervention possible with Blood Lord/);assert.match(txt,/Army B: Magical Intervention not available/);
}
console.log("aos_commands ok");
// Pip's prompts get an AoS core rules block (ground.js), as 40K prompts get CORE_RULES_40K
{
  const src=require("node:fs").readFileSync(require("node:path").join(__dirname,"../../web/ground.js"),"utf8");
  assert.match(src,/const coreRules = \(\) => GAME === "aos" \? CORE_RULES_AOS :/);
  const block=src.slice(src.indexOf("const CORE_RULES_AOS"),src.indexOf("const coreRules"));
  for(const k of ["priority roll","underdog","Combat range is 3\"","within 1/2\"","STRIKE-FIRST","capped at ±1","Guarded Hero","regiments","Reinforced","auxiliary"])assert.ok(block.includes(k),k);
}

// Outside review 2026-12-17: an empty distance must not read as 0" (it showed 100% for Counter-charge)
for(const k of ["counter","ftv","redeploy"])assert.match(C.checkText(k,{distance:""}),/^Enter the distance/,k);
assert.match(C.checkText("run",{move:"",distance:""}),/^Enter Move and the distance/);
assert.equal(C.charge(""),null);assert.equal(C.charge(null),null);assert.equal(C.redeploy(undefined),null);assert.equal(C.run("5",""),null);
assert.equal(C.charge("0"),1,"0\" is still a real distance");
// no CP line until the check has numbers; Counter-charge no longer offers a same-unit Forward to Victory re-roll (1 command per unit per phase)
assert.equal(C.costText("counter",{distance:""},4),"");
assert.match(C.costText("counter",{distance:"7"},4),/This costs 2 of your 4 CP/);
assert.doesNotMatch(C.checkText("counter",{distance:"7"}),/1 CP more/);
assert.match(C.checkText("counter",{distance:"7"}),/1 command per phase/);
assert.equal(C.costText("power",{charged:true,ownHealth:"2",targetHealth:"3"},4),"","ineligible Power Through has no cost line");
assert.match(C.costText("run",{move:"5",distance:"9"},4),/At the Double costs 1/);
console.log("aos_commands review fixes ok");

// M3 (2026-12-19): who may use a command, and a round's CP plan
assert.equal(C.ineligible("counter",{}),"");assert.match(C.ineligible("counter",{ran:true}),/RUN ability/);
assert.match(C.ineligible("rally",{inCombat:true}),/not in combat/);assert.equal(C.ineligible("rally",{ran:true}),"","Rally after a run is fine");
assert.match(C.ineligible("power",{charged:false}),/charged this turn/);assert.equal(C.ineligible("ftv",{inCombat:true}),"");
{
  const ok=C.planRound([{cmd:"Rally",turn:"yours",unit:"Gors"},{cmd:"Redeploy",turn:"theirs",unit:"Ardboyz"},{cmd:"All-out Defence",turn:"theirs",phase:"combat",unit:"Brutes"}],4);
  assert.deepEqual(ok,{total:3,left:1,issues:[]});
  const bad=C.planRound([{cmd:"Redeploy",turn:"theirs",unit:"Ardboyz"},{cmd:"Counter-charge",turn:"theirs",unit:"ardboyz "},{cmd:"Counter-charge",turn:"yours",unit:"Brutes"},{cmd:"Rally",turn:"yours",unit:"Brutes"}],4);
  assert.equal(bad.total,6);assert.equal(bad.left,-2);
  assert.ok(bad.issues.some(x=>/Counter-charge after Redeploy/.test(x)));assert.ok(bad.issues.some(x=>/opponent's turn, not yours/.test(x)));assert.ok(bad.issues.some(x=>/costs 6 CP; you have 4/.test(x)));
  // the same command twice in one phase, and two commands on one unit in one phase
  const twice=C.planRound([{cmd:"All-out Attack",turn:"yours",phase:"combat",unit:"A"},{cmd:"All-out Attack",turn:"yours",phase:"combat",unit:"B"}],5);
  assert.ok(twice.issues.some(x=>/once per army per phase/.test(x)));
  const unit=C.planRound([{cmd:"All-out Attack",turn:"yours",phase:"combat",unit:"A"},{cmd:"All-out Defence",turn:"yours",phase:"combat",unit:"A"}],5);
  assert.ok(unit.issues.some(x=>/1 command per unit per phase/.test(x)));
  // different phases are fine; a Redeploy in their turn does not stop a Counter-charge in yours (a different turn)
  assert.deepEqual(C.planRound([{cmd:"All-out Attack",turn:"yours",phase:"shooting",unit:"A"},{cmd:"All-out Attack",turn:"yours",phase:"combat",unit:"A"}],5).issues,[]);
  assert.equal(C.planRound([{cmd:"Nonsense"}],4).total,0);
}
console.log("aos_commands M3 ok");
