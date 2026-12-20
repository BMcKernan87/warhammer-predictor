// N14: Pip's AoS plan claims checked against power levels, run-and-charge abilities, core command costs and
// Severed Connection (web/aos_play.js movementClaims via rip.checkClaims). Synthetic roster.
"use strict";
const assert=require("node:assert/strict");
const X=require("../../web/aos_play.js"),R=require("./fixtures/aos_roster.js");
const lord2={...R.lord,params:{WIZARD:"2"}};
const runner={...R.knights,name:"Ash Riders",abilities:[...(R.knights.abilities||[]),{name:"Headlong",phase:"Movement Phase",type:"Passive",text:"This unit can use a RUN ability and still use CHARGE abilities later in the turn."}]};
const A={found:[{unit:lord2,models:1},{unit:R.knights,models:5},{unit:runner,models:5}]},B={found:[{unit:R.spearmen,models:20}]};
const F=X.rip.compute({},A,B,{}),match={A,B};
const facts=plan=>X.rip.checkClaims(plan,F,match).map(f=>f.fact);
// power level
assert.ok(facts({summary:"Blood Lord casts three spells in your hero phase."}).some(f=>/WIZARD \(2\): it can cast 2 times per phase .* not 3/.test(f)));
assert.equal(facts({summary:"Blood Lord casts two spells in your hero phase."}).filter(f=>/per phase/.test(f)).length,0);
assert.ok(facts({summary:"Blood Lord unbinds 3 times this phase."}).some(f=>/can unbind 2 times/.test(f)));
// no power level in the data: no count claim checked
const F1=X.rip.compute({},{found:[{unit:R.lord,models:1}]},B,{});
assert.equal(X.rip.checkClaims({summary:"Blood Lord casts three spells."},F1,{A:{found:[{unit:R.lord,models:1}]},B}).filter(f=>/per phase/.test(f.fact)).length,0);
// run then charge
assert.ok(facts({summary:`${R.knights.name} runs then charges the spearmen.`}).some(f=>/no ability to charge after running/.test(f)));
assert.equal(facts({summary:"Ash Riders run and charge the spearmen."}).filter(f=>/after running/.test(f)).length,0);
// command costs
assert.ok(facts({summary:"Spend At the Double (2 CP) on the run."}).some(f=>/At the Double costs 1 CP/.test(f)));
assert.equal(facts({summary:"Counter-charge (2 CP) with the knights."}).filter(f=>/costs/.test(f)).length,0);
// Severed Connection
assert.ok(facts({summary:"Even if we kill their caster, the manifestation stays on the board."}).some(f=>/Severed Connection/.test(f)));
assert.equal(facts({summary:"Kill the caster and the manifestation does not stay."}).filter(f=>/Severed/.test(f)).length,0);
console.log("aos claims N14: ok");
