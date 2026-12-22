// Matchup scenario (Tactics tab): one unit attacks another and the survivors reply. Hand-worked values from the
// synthetic rosters in tests/js/fixtures (no rules bundle). Run: node tests/js/scenario.test.js
const assert=require("node:assert/strict");
const S=require("../../web/scenario.js"),AC=require("../../web/attack_calc.js"),AB=require("../../web/army_breakdown.js"),
  C=require("../../web/calc.js"),R=require("../../web/rules_in_play.js"),AOS=require("../../web/aos_play.js");
const X=require("./fixtures/ab_roster.js"),Y=require("./fixtures/aos_roster.js");
const d4={calc:C,rip:R,ab:AB,ac:AC,loadout:X.loadout},da={calc:C,aos:AOS};
const close=(a,b,msg,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),`${msg}: got ${a}, expected ${b}`);
const binTail=(n,p,k)=>{let t=0,c=1;for(let i=0;i<=n;i++){if(i>=k)t+=c*p**i*(1-p)**(n-i);c=c*(n-i)/(i+1);}return t;};

// optional buffs per side (the attack calculator's list): +1 to hit for the Boyz makes each attack 5/6 x 2/3 x 1/2;
// the charge flags stay the scenario's own (a ticked "charged" on a fight is ignored)
{
  const r=S.run({game:"40k",attacker:{unit:X.boyz,models:20},target:{unit:X.leader,models:1},attack:"fight",reply:"none",buffs:{A:{hit:true,charged:true,wound:false}}},d4);
  close(r.first.pDestroy,binTail(60,5/18,4),"chance the Leader dies with +1 to hit");
  assert.equal(r.buffed,X.boyz.name+": +1 to hit");
  const plain=S.run({game:"40k",attacker:{unit:X.boyz,models:20},target:{unit:X.leader,models:1},attack:"fight",reply:"none"},d4);
  close(plain.first.pDestroy,binTail(60,2/9,4),"without buffs"); assert.equal(plain.buffed,"");
}
// 40K damaged profile: the reply of a single model is split by the wounds the first strike left it
// (healthy reply weighted by P(more than 4 wounds left), the -1 to hit reply by P(1-4 left), over every game)
{
  const dam={...X.tank,damaged:"While this model has 1-4 wounds remaining, each time this model makes an attack, subtract 1 from the Hit roll."};
  const spec={game:"40k",attacker:{unit:X.boyz,models:20},target:{unit:dam,models:1},attack:"charge",reply:"ranged"};
  const r=S.run(spec,d4),plain=S.run({...spec,target:{unit:X.tank,models:1}},d4);
  const lost=r.first.woundsLost,W=lost.length-1,alive=lost.slice(0,W).reduce((a,b)=>a+b,0);
  let pd=0;for(let L=0;L<W;L++)if(W-L>=1&&W-L<=4)pd+=lost[L];
  assert.ok(pd>0.001&&pd<alive,"the strike leaves it damaged in some games");
  const UB=S.unitOf("40k",dam,1,"B",d4),UA=S.unitOf("40k",X.boyz,20,"A",d4);
  const hurt=S.strike("40k",UB,UA,"ranged",{},d4,{hit:true}),ok=S.strike("40k",UB,UA,"ranged",{},d4);
  close(r.second.expectedDamage,(alive-pd)*ok.expectedDamage+pd*hurt.expectedDamage,"mixed reply (counting every game)");
  assert.ok(hurt.expectedDamage<ok.expectedDamage);
  assert.ok(r.second.expectedDamage<plain.second.expectedDamage,"lower than without the damaged profile");
  assert.ok(r.notes.some(n=>/damaged profile is applied: with 1-4 wounds left/.test(n)));
  assert.ok(plain.notes.every(n=>!/damaged/.test(n)));
}
// datasheet sizes: 40K from the points rows, AoS the unit size and reinforced (not for a HERO or MONSTER)
assert.deepEqual(S.sizes("40k",X.boyz),[20]);
assert.deepEqual(S.sizes("aos",Y.spearmen),[10,20]);
assert.deepEqual(S.sizes("aos",Y.lord),[1]);
assert.deepEqual(S.sizes("aos",Y.beast),[1]);

// 40K, single-model target. 20 Boyz (Choppa A3 WS3+ S5 AP1) charge the Leader (T4 Sv3+ W4):
// per attack 2/3 hit x 2/3 wound (S5 v T4) x 1/2 failed save (4+) = 2/9; 60 attacks, D1, destroyed on 4+ unsaved.
// The Leader replies if alive: Sword 3 attacks, 2/3 x 1/3 (S4 v T5) x 5/6 (6+ save) = 5/27 each, one Boy per wound.
{
  const r=S.run({game:"40k",attacker:{unit:X.boyz,models:20},target:{unit:X.leader,models:1},attack:"charge",reply:"melee"},d4);
  assert.equal(r.status,"ok");
  const pd=binTail(60,2/9,4);
  close(r.first.pDestroy,pd,"chance the Leader dies");
  close(r.second.pReply,1-pd,"chance the Leader can reply");
  close(r.second.expectedDamage,(1-pd)*3*5/27,"reply weighted by survival");
  close(r.second.expectedModels,(1-pd)*3*5/27,"one Boy per unsaved wound");
  assert.equal(r.second.pDestroy,0,"3 attacks cannot kill 20 Boyz");
  assert.deepEqual(r.order,["A","B"]);
  const h=S.headline(r);
  assert.match(h[0],/^20 Boyz charge and fight Leader: expected /);
  assert.match(h[1],/Leader fights back/);
  assert.match(S.html(r,String),/Target profile used: T4, save 3\+/);
}
// 40K, multi-model target. The tank shoots 20 Boyz (Lascannon A2 BS3+ S12 AP3 D6: 2/3 x 5/6 x no save = 5/9,
// one Boy per wound), then the survivors fight the tank (T10 Sv3+): 3 attacks each at 2/3 x 1/6 x 1/2 = 1/18.
// Exact over the casualties: (20 - E[killed]) x 3/18, with E[killed] = 2 x 5/9 (the tank's 12 wounds are
// never reached in practice, hence the small tolerance).
{
  const r=S.run({game:"40k",attacker:{unit:X.tank,models:1},target:{unit:X.boyz,models:20},attack:"shoot",reply:"melee"},d4);
  assert.equal(r.status,"ok");
  close(r.first.expectedModels,10/9,"Boyz lost to the lascannon");
  close(r.second.expectedDamage,(20-10/9)*3/18,"survivors' reply",1e-4);
  assert.equal(r.second.parts.length,3,"0, 1 or 2 Boyz lost");
  close(r.expectedLeft.B,20-10/9,"Boyz left on average");
  // no reply
  const n=S.run({game:"40k",attacker:{unit:X.tank,models:1},target:{unit:X.boyz,models:20},attack:"shoot",reply:"none"},d4);
  assert.equal(n.second,null);
  // a unit without melee weapons cannot fight back: said, not zero
  const t=S.run({game:"40k",attacker:{unit:X.boyz,models:20},target:{unit:X.tank,models:1},attack:"charge",reply:"melee"},d4);
  assert.equal(t.second.status,"error");assert.match(t.second.reason,/No melee weapons/);
  close(t.first.expectedDamage,60/18,"Boyz into the tank",1e-4);
}
// order: the target strikes first (Fights First) only when both sides fight in melee
{
  const r=S.run({game:"40k",attacker:{unit:X.boyz,models:20},target:{unit:X.leader,models:1},attack:"fight",reply:"melee",first:"target"},d4);
  assert.deepEqual(r.order,["B","A"]);assert.equal(r.targetFirst,true);
  close(r.first.expectedDamage,3*5/27,"Leader first, at full strength");
  assert.match(S.headline(r)[0],/^Leader strikes first against 20 Boyz/);
  const s=S.run({game:"40k",attacker:{unit:X.tank,models:1},target:{unit:X.leader,models:1},attack:"shoot",reply:"melee",first:"target"},d4);
  assert.deepEqual(s.order,["A","B"],"ignored when the attack is shooting");
}
// AoS. 5 Night Knights charge 50 Shield Spearmen (Save 4+, ward 6+, H1, INFANTRY):
// Lance 15 attacks: 2/3 x 2/3 x 5/6 failed save (Rend 1 +1 Anti-INFANTRY = 6+) x 2 Damage (Charge) x 5/6 ward;
// Steed Hooves 10 attacks: 1/3 x 2/3 x 1/2 x 1 x 5/6. Damage carries over between models (H1, so 1 model per point).
// Spearmen reply: 1 attack each, 1/2 x 1/2 x 1/3 (Save 3+) x 5/6 (Night Knights' ward 6+) = 5/72.
{
  const r=S.run({game:"aos",attacker:{unit:Y.knights,models:5},target:{unit:Y.spearmen,models:50},attack:"charge",reply:"melee"},da);
  assert.equal(r.status,"ok");
  const lance=15*(2/3)*(2/3)*(5/6)*2*(5/6),hooves=10*(1/3)*(2/3)*(1/2)*(5/6);
  close(r.first.expectedDamage,lance+hooves,"knights' charge");
  assert.ok(r.first.applied.includes("charged this turn"));
  close(r.second.expectedDamage,(50-(lance+hooves))*5/72,"spearmen's reply",1e-4);
  assert.ok(r.second.applied.includes("target charged this turn"),"the defender knows the attacker charged");
  assert.ok(r.first.notModelled.some(x=>/Night Knights: Ride Down/.test(x)),"offensive abilities listed, not applied");
  assert.match(S.html(r,String),/ward 6\+/);
  // without the charge, Damage 1 and no Charge bonus
  const f=S.run({game:"aos",attacker:{unit:Y.knights,models:5},target:{unit:Y.spearmen,models:50},attack:"fight",reply:"none"},da);
  close(f.first.expectedDamage,lance/2+hooves,"no charge: Lance Damage 1");
  // STRIKE-FIRST from a warscroll ability is pointed out, not applied
  const l=S.run({game:"aos",attacker:{unit:Y.spearmen,models:10},target:{unit:Y.lord,models:1},attack:"charge",reply:"melee"},da);
  assert.deepEqual(l.strikeFirst.B,["Quickblood"]);assert.match(S.html(l,String),/STRIKE-FIRST ability \(Quickblood\)/);
}
// errors
assert.equal(S.run({game:"40k",attacker:{unit:null},target:{unit:X.boyz}},d4).status,"error");
console.log("scenario tests passed");
