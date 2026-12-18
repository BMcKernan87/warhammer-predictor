// Compare to winning lists (web/winmix.js): profile, quartiles, summary, comparison, flags, prompt block and
// claim check, on hand-built synthetic lists (no rules bundle, no tournament data). Expected values worked by hand.
const assert=require("node:assert/strict");
const W=require("../../web/winmix.js");
const u=(pts,role,o={})=>({name:o.name||role,n:o.n||5,pts,role,oc:o.oc??5,ldr:o.ldr||null});
// profile: shares by points, leaders not counted as units, cheap = units <= 100 pts
const P=W.profile([u(200,"hammer",{ldr:"bodyguard"}),u(100,"support",{ldr:"leader",n:1,oc:1}),u(100,"ranged"),u(400,"holder",{n:20,oc:40}),u(100,"skirmisher"),u(100,"screen",{n:10,oc:10})]);
assert.equal(P.pts,1000);assert.equal(P.units,5,"the leader is not a unit");assert.equal(P.models,46);assert.equal(P.oc,66);
assert.equal(P.cheap,3,"ranged, skirmisher and screen cost 100 or less");
assert.deepEqual(P.share,{damage:0.3,mobile:0.1,hold:0.4,screen:0.1,support:0.1,transport:0});
assert.equal(W.profile([]),null);
// quartiles: linear interpolation
assert.deepEqual(W.quartiles([1,2,3,4,5]),{q1:2,median:3,q3:4,min:1,max:5});
assert.deepEqual(W.quartiles([10,20,30,40]),{q1:17.5,median:25,q3:32.5,min:10,max:40});
// summary: lists outside 1,900-2,050 pts or with more than 2 unmatched lines are left out
const L=(f,dmg,hold,mob,extra={})=>({faction:f,record:"5-0",detachments:["Det"],disposition:"Take and Hold",missed:extra.missed||[],
  rows:[u(dmg,"hammer"),u(hold,"holder",{oc:20}),u(mob,"harasser"),...(extra.rows||[])]});
const lists=[L("Orks",1000,600,400),L("Orks",800,800,400),L("Necrons",1200,400,400),L("Necrons",600,1000,400),
  L("Orks",900,500,400,{missed:["a","b","c"]}),L("Orks",500,500,400)];
const S=W.summarize(lists,{source:"synthetic",collected:"2026-12-12"});
assert.equal(S.n,4);assert.equal(S.total,6);assert.equal(S.skipped,2);
assert.deepEqual(S.values.damage,[0.3,0.4,0.5,0.6]);assert.equal(S.dist.damage.median,0.45);
assert.equal(S.none.screen,4,"no winner has a screen");
assert.ok(S.lists.every(x=>!("rows" in x)&&!("text" in x)),"only role mixes are kept, no list text");
// percentile: share strictly below
assert.equal(W.percentile(0.5,[0.3,0.4,0.5,0.6]),50);assert.equal(W.percentile(0.1,[0.3]),0);
// compare: a 2,400-pt list is scaled for unit/model/OC counts; shares and flags against the quartiles
const mine=W.profile([u(1680,"hammer",{oc:30}),u(240,"holder",{oc:30}),u(480,"harasser",{oc:12})]);
const C=W.compare(mine,S,"Orks");
assert.equal(C.scaled,true);
const row=k=>C.rows.find(r=>r.key===k);
assert.equal(row("oc").value,60,"72 OC at 2,400 pts is 60 at 2,000");
assert.equal(row("damage").value,0.7);assert.equal(row("damage").flag,"high");assert.equal(row("damage").pct,100);
assert.equal(row("hold").value,0.1);assert.equal(row("hold").flag,"low");assert.equal(row("hold").above,100);
assert.equal(row("mobile").flag,null,"0.2 is the winners' value");
assert.equal(C.same.length,2,"same-faction examples (Orks lists that were used)");
assert.equal(W.compare(null,S,"Orks"),null);
// flags and html
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
assert.equal(W.flagText(row("hold"),C.n),"Hold (objective holder + anvil) 10%: lower than 100% of winning lists.");
const h=W.html(C,esc);
assert.match(h,/Outside the middle half of winners/);assert.match(h,/Damage \(hammer \+ ranged\) 70%: higher than 100% of winning lists/);
assert.match(h,/not what makes a list win/);assert.match(h,/scaled to 2,000/);assert.match(h,/Examples only: 2 lists cannot show a faction trend/);
assert.ok(!/know thy enemy/i.test(h));
// prompt block
const b=W.factsBlock(C,"Orks (Army A)");
assert.match(b,/^WINNING-LIST MIX: Orks \(Army A\)/);assert.match(b,/tag \[Data\]/);assert.match(b,/Hold \(objective holder \+ anvil\): 10% \(winners 28% \/ 35% \/ 43%; higher than 0% of them\)/);
// claim check: "light on damage" contradicts a 100th-percentile damage share; "light on holders" is fine
assert.deepEqual(W.checkClaims("Light on holding, so keep the Boyz safe.",C),[]);
const bad=W.checkClaims("This list is light on damage and heavy on objective holders.",C);
assert.equal(bad.length,2);assert.match(bad[0].text,/light on damage/);assert.match(bad[1].text,/heavy on hold/);
assert.match(W.claimsHtml(bad,esc),/2 claims to treat with care/);assert.match(W.claimsHtml([],esc),/no contradiction found/);
// combined armies: a list of part factions, examples labelled by part; AoS summaries drop the transport row
{
  const L=(f,d)=>({faction:f,record:"4-1",detachments:[d],rows:[u(1000,"hammer"),u(600,"holder",{oc:20}),u(400,"harasser")]});
  const SA=W.summarize([L("Ironjawz","Ironjawz Brawl"),L("Kruleboyz","Kruleboyz Klaw"),L("Seraphon","Sunclaw"),L("Seraphon","Sunclaw")],{source:"synthetic",collected:"2026-11-29",game:"aos"});
  const PA=W.profile([u(1000,"hammer"),u(1000,"holder",{oc:30})]);
  const CA=W.compare(PA,SA,["Ironjawz","Kruleboyz"],{combined:"Orruk Warclans"});
  assert.equal(CA.faction,"Ironjawz + Kruleboyz");assert.equal(CA.same.length,2);assert.equal(CA.combined,"Orruk Warclans");
  assert.ok(!CA.rows.some(r=>r.key==="transport"),"no AoS transport row");
  const h=W.html(CA,esc);
  assert.match(h,/Ironjawz \+ Kruleboyz winning lists in the data/);assert.match(h,/Orruk Warclans combines Ironjawz and Kruleboyz units/);
  assert.match(h,/<li>Ironjawz · 4-1/);assert.match(h,/<li>Kruleboyz · 4-1/);
  const single=W.compare(PA,SA,"Seraphon");assert.equal(single.combined,null);assert.equal(single.same.length,2);
  assert.ok(!/combines/.test(W.html(single,esc)));assert.ok(!/<li>Seraphon ·/.test(W.html(single,esc)));
}
console.log("winmix: profile, summary, comparison, flags, prompt block, claim check and combined armies");
