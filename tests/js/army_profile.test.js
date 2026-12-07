// List profile ("How this list functions"): matchup-independent measures of one list, against hand-computed values
// from tests/js/fixtures/ab_roster.js, plus the claim check on Pip's identity text.
// Run: node tests/js/army_profile.test.js  (no rules bundle or private data needed)
const assert=require("node:assert/strict");
const AP=require("../../web/army_profile.js"),C=require("../../web/calc.js"),T=require("../../web/tactics.js"),R=require("../../web/rules_in_play.js");
const X=require("./fixtures/ab_roster.js");
const deps={calc:C,tactics:T,rip:R,loadout:X.loadout};
const close=(a,b,msg,eps=1e-3)=>assert.ok(Math.abs(a-b)<=eps,`${msg}: got ${a}, expected ${b}`);

const P=AP.compute(X.A,deps);
const u=Object.fromEntries(P.units.map(x=>[x.name,x]));
assert.deepEqual(Object.keys(u),["Gunline + Leader","Lascannon Tank"]);
// Gunline led by Leader (+1 to hit while leading): 10 bolter shots hit 5/6.
// vs light infantry (T3 Sv5+ W1 x10): wound 3+ (2/3), fail save 2/3: 10 x 5/6 x 2/3 x 2/3 = 100/27.
close(u["Gunline + Leader"].dmg.horde.ranged,100/27,"bolters vs light infantry");
// Sword 3 attacks, 5/6 to hit, wound 2/3, AP-1 vs 5+ fails 5/6: 25/18.
close(u["Gunline + Leader"].dmg.horde.melee,25/18,"sword vs light infantry");
// vs elite infantry (T4 Sv3+ W2 x5): bolters 10 x 5/6 x 1/2 x 1/3 = 25/18; sword 3 x 5/6 x 1/2 x 1/2 = 5/8.
close(u["Gunline + Leader"].dmg.elite.ranged,25/18,"bolters vs elite");close(u["Gunline + Leader"].dmg.elite.melee,5/8,"sword vs elite");
// vs armour (T10 Sv3+ W12): bolters 10 x 5/6 x 1/6 x 1/3 = 25/54; sword 3 x 5/6 x 1/6 x 1/2 = 5/24.
close(u["Gunline + Leader"].dmg.armour.ranged,25/54,"bolters vs armour");close(u["Gunline + Leader"].dmg.armour.melee,5/24,"sword vs armour");
// Lascannon x2 (BS3+, S12 AP-3 D6): vs light infantry 2 x 2/3 x 5/6 = 10/9 (one W1 model per unsaved wound);
// vs elite 2 x 2/3 x 5/6 x 5/6 unsaved, 2 wounds each = 50/27; vs armour 2 x 2/3 x 2/3 x 5/6 x 6 = 40/9.
close(u["Lascannon Tank"].dmg.horde.best,10/9,"lascannon vs light infantry");
close(u["Lascannon Tank"].dmg.elite.best,50/27,"lascannon vs elite");
close(u["Lascannon Tank"].dmg.armour.best,40/9,"lascannon vs armour");
assert.equal(u["Lascannon Tank"].dmg.armour.melee,0);
// army output per reference = sum of each unit's best volley
close(P.output.horde,100/27+10/9,"army vs light infantry");close(P.output.armour,25/54+40/9,"army vs armour");
// shooting share of the sum of all shooting and fighting volleys
const Rs=100/27+25/18+25/54+10/9+50/27+40/9,Ms=25/18+5/8+5/24;
close(P.rangedShare,Rs/(Rs+Ms),"shooting share");
// kill pieces: 25%+ of the reference target's wounds in one activation (light infantry 10 W, elite 10 W, armour 12 W)
assert.deepEqual(P.killPieces.horde,["Gunline + Leader"]);   // 3.70 of 10; lascannon 1.11
assert.deepEqual(P.killPieces.elite,[]);                     // 1.39 and 1.85 of 10
assert.deepEqual(P.killPieces.armour,["Lascannon Tank"]);    // 4.44 of 12 = 37%
// each unit's share of output averaged over the three references
const sh=(a,b)=>a/(a+b);
close(u["Lascannon Tank"].outputShare,(sh(10/9,100/27)+sh(50/27,25/18)+sh(40/9,25/54))/3,"lascannon output share");
assert.equal(P.top[0].name,"Lascannon Tank");
// durability: effective wounds through saves (overkill included, before Feel No Pain)
// Lascannon Tank (W12): 12 from D1 small arms, 2 x 6 = 12 from D6 anti-tank.
close(u["Lascannon Tank"].absorbs.small.value,12,"tank vs small arms");close(u["Lascannon Tank"].absorbs.heavy.value,12,"tank vs anti-tank");
// Gunline + Leader (5 x W2 then W4): anti-tank kills one model per unsaved wound: 6 x 6 = 36; small arms: 14 wounds.
close(u["Gunline + Leader"].absorbs.heavy.value,36,"attached unit vs anti-tank");close(u["Gunline + Leader"].absorbs.small.value,14,"attached unit vs small arms");
// datasheet facts
assert.deepEqual(P.totals,{points:380,units:2,models:7,oc:14});
assert.deepEqual(P.reach.fast,["Lascannon Tank"]);assert.deepEqual(P.reach.reserves,[]);
assert.deepEqual(u["Gunline + Leader"].leaders,["Leader"]);
assert.deepEqual(u["Gunline + Leader"].buffs,["Leader: Inspiring Command"]);
assert.deepEqual(u["Gunline + Leader"].unquantified,["Leader: Tactical Precision"]);
assert.deepEqual(u["Gunline + Leader"].auras,["Rites of Battle"]);
assert.equal(u["Lascannon Tank"].shoot,58);assert.equal(u["Gunline + Leader"].shoot,30);
// the profile is matchup-independent: the same list gives the same numbers whatever the other list is
assert.deepEqual(AP.compute(X.A,deps),P);

// melee horde with Deep Strike support
const O=AP.compute({found:[{unit:X.boyz,models:20},{unit:X.termies,models:5}]},deps);
assert.ok(O.rangedShare<0.4,"Boyz list is melee-led");assert.deepEqual(O.reach.reserves,["Terminators"]);
assert.deepEqual(O.board.screens,["Boyz"]);
close(O.units[0].absorbs.heavy.value,120,"20 Boyz soak 20 x 6 from D6 anti-tank (overkill counted)");

// text for Pip and the page
const block=AP.factsBlock(P,"Space Marines (Army A)");
assert.match(block,/^LIST PROFILE: Space Marines \(Army A\)/);assert.match(block,/matchup-independent/);
assert.match(block,/Shooting supplies 85% of the list's damage potential/);
assert.match(block,/light infantry 1 of 2 \(Gunline \+ Leader\); elite infantry 0 of 2 \(none\)/);
assert.match(AP.factsBlock(AP.compute({found:[{unit:X.boyz,models:20},{unit:X.boyz,models:20}]},deps),"Orks"),/screens \(Boyz x2\)/);
assert.match(block,/Leader leading Gunline \(quantified: Inspiring Command\)/);
assert.match(block,/- Lascannon Tank: 200 pts \(53%\); 1\.1 \[1\.1\|0\] \/ 1\.9 \[1\.9\|0\] \/ 4\.4 \[4\.4\|0\]; 12 \/ 12; M10; 58" \/ 17"/);
assert.match(AP.html(P),/<div class="scroll"><table>/);
assert.ok(!/know thy enemy/i.test(block+AP.html(P)));

// claim check on Pip's identity
const flags=AP.checkIdentity({summary:"A combat-focused list that wins by charging.",
  engine:[{unit:"Lascannon Tank",job:"Kills armour."},{unit:"Intercessors",job:"Hold home."}],
  principles:["The army has no anti-infantry, so trade carefully.","Shoot the Orks first.","Keep the Gunline together."]},P,{opponent:"Orks",own:"Space Marines"});
const kinds=flags.map(f=>f.kind).sort();
assert.deepEqual(kinds,["lean","matchup","role","unit"],JSON.stringify(flags,null,1));
assert.match(flags.find(f=>f.kind==="unit").fact,/Not a unit in this list/);
assert.match(flags.find(f=>f.kind==="lean").fact,/Melee supplies only 15%/);
assert.match(flags.find(f=>f.kind==="role").fact,/Gunline \+ Leader/);
// own faction's name inside the opponent's is not the opponent
assert.deepEqual(AP.checkIdentity({summary:"Chaos Space Marines win by trading up."},P,{opponent:"Space Marines",own:"Chaos Space Marines"}),[]);
assert.deepEqual(AP.checkIdentity({summary:"A shooting-focused list built around the Lascannon Tank.",engine:[{unit:"Gunline",job:"Holds home with OC 14."}]},P,{opponent:"Orks"}),[]);
assert.match(AP.claimsHtml([]),/no contradiction/);
console.log("List profile measures and identity claim check passed");
