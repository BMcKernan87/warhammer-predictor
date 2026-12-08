// Damage odds table (tactical planner): every cell and one-step change against hand-worked dice maths, the
// rules of thumb, "your numbers", and filling from synthetic lists. Run: node tests/js/odds_table.test.js
// (no rules bundle needed)
const assert=require("node:assert/strict");
const O=require("../../web/odds_table.js"),C=require("../../web/calc.js"),AC=require("../../web/attack_calc.js"),AB=require("../../web/army_breakdown.js"),R=require("../../web/rules_in_play.js"),T=require("../../web/tactics.js");
const X=require("./fixtures/ab_roster.js");
const close=(a,b,msg,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),`${msg}: got ${a}, expected ${b}`);
const p=n=>(7-n)/6,fail=s=>s>=7?1:(s-1)/6;

// the plain grid: hit x wound x save failed, both games, every cell
for(const game of ["40k","aos"]){
  const g=O.grid(game,"");
  assert.equal(g.length,25);assert.equal(g[0].cells.length,6);
  for(const r of g)for(const c of r.cells)close(c.val,p(r.h)*p(r.w)*fail(c.s),`${game} ${r.h}+/${r.w}+ save ${c.s}`);
}
// one-step changes, worked by hand (11th edition core rules: 1s fail, 6s succeed, modifiers capped at ±1)
{
  const v=(h,w,s,k,game="40k")=>O.perAttack(game,h,w,s,k);
  close(v(3,4,5,"hit+"),p(2)*p(4)*fail(5),"+1 to hit");
  close(v(2,4,7,"hit+"),p(2)*p(4),"+1 to hit on 2+: a 1 still fails");
  close(v(6,4,7,"hit-"),p(6)*p(4),"−1 to hit on 6+: a 6 still hits");
  close(v(3,6,7,"wound-"),p(3)*p(6),"−1 to wound on 6+: a 6 still wounds");
  close(v(3,4,3,"ap"),p(3)*p(4)*fail(4),"AP one better: 3+ save becomes 4+");
  close(v(3,4,6,"ap"),p(3)*p(4)*1,"AP one better on a 6+ save: no save");
  close(v(3,4,7,"ap"),p(3)*p(4),"no save stays no save");
  close(v(3,4,2,"sv"),p(3)*p(4)*fail(2),"a 2+ save can't get better");
  close(v(4,4,7,"rrh1"),(p(4)+p(4)/6)*p(4),"re-roll hit 1s");
  close(v(4,4,7,"rrh"),(p(4)+p(4)*(1-p(4)))*p(4),"re-roll failed hits");
  close(v(3,5,7,"rrw"),p(3)*(p(5)+p(5)*(1-p(5))),"re-roll failed wounds");
  close(v(4,4,3,"lethal"),(p(4)-1/6)*p(4)*fail(3)+1/6*fail(3),"Lethal Hits: a 6 to hit wounds automatically");
  close(v(4,4,7,"sus1"),(p(4)+1/6)*p(4),"Sustained Hits 1: a 6 to hit is two hits");
  close(v(4,4,3,"dev"),p(4)*((p(4)-1/6)*fail(3)+1/6),"Devastating Wounds: a 6 to wound is unsaveable");
  close(v(3,3,4,"fnp5"),p(3)*p(3)*fail(4)*4/6,"Feel No Pain 5+");
  close(v(4,4,4,"critM","aos"),(p(4)-1/6)*p(4)*fail(4)+1/6,"AoS Crit (Mortal)");
  close(v(4,4,4,"crit2","aos"),(p(4)+1/6)*p(4)*fail(4),"AoS Crit (2 Hits)");
  close(v(4,4,4,"ap","aos"),p(4)*p(4)*fail(5),"AoS +1 Rend");
  close(v(4,4,5,"ward6","aos"),p(4)*p(4)*fail(5)*5/6,"AoS 6+ ward");
  // the change view keeps the base value next to the changed one
  const g=O.grid("40k","rrh"),c=g.find(r=>r.h===4&&r.w===4).cells.find(c=>c.s===7);
  close(c.base,p(4)*p(4),"base");close(c.val/c.base-1,0.5,"re-roll fails on 4+: +50%");
}
// rules of thumb: one step better on a roll, re-rolls, and their save one worse
{
  const t=O.thumbs("40k");
  assert.deepEqual(t.roll.map(x=>x.need),[2,3,4,5,6]);
  t.roll.forEach((x,i)=>{close(x.p,p(x.need),"chance");close(x.rr1,1/6,"re-roll 1s adds a sixth");close(x.rr,1-p(x.need),"re-roll fails");
    if(x.need>2)close(x.better,p(x.need-1)/p(x.need)-1,"one better");else assert.equal(x.better,null);});
  close(t.roll.find(x=>x.need===6).better,1,"6+ to 5+ doubles");close(t.roll.find(x=>x.need===3).better,.25,"3+ to 2+ adds a quarter");
  t.save.forEach(x=>{close(x.fail,fail(x.save),"save fails");close(x.worse,fail(x.save+1)/fail(x.save)-1,"one worse");});
}
// your numbers: needed rolls (S vs T chart, AP, invulnerable save) and the exact kernel for a whole unit
{
  assert.deepEqual(O.needs("40k",{hit:3,S:8,T:4,ap:-2,save:3,invuln:4}),{hit:3,wound:2,save:4,invulnUsed:true});
  assert.deepEqual(O.needs("40k",{hit:"auto",S:3,T:6,ap:1,save:3,invuln:5}),{hit:null,wound:6,save:4,invulnUsed:false});
  assert.equal(O.needs("40k",{hit:4,S:4,T:5,ap:3,save:5}).save,7,"AP past the save: no save");
  assert.equal(O.needs("aos",{hit:4,wound:3,rend:2,save:4}).save,6);
  const f={attacks:"2",firers:5,hit:3,S:4,ap:-1,D:"1",T:4,save:3,models:5,W:2};
  const r=O.computeOwn("40k",f);
  assert.equal(r.status,"ok");close(r.unsaved,10*p(3)*p(4)*fail(4),"unsaved wounds");close(r.expectedDamage,r.unsaved,"D1 into W2: damage = unsaved");
  close(r.perAttack,p(3)*p(4)*fail(4),"per attack");
  const direct=C.resolve([{weapon:C.parseWeapon({name:"w",A:"2",skill:"3",S:"4",AP:"-1",D:"1",abilities:"",type:"Ranged"},"40k"),firers:5}],
    {name:"t",toughness:4,save:3,invuln:null,wounds:2,models:5,modelWounds:Array(5).fill(2),fnp:null,dr:0,halve:false,keywords:[],def:{}},"40k",{});
  close(r.pDestroy,direct.pDestroy,"same kernel");close(r.expectedModels,direct.expectedModels,"models destroyed");
  const r2=O.computeOwn("40k",{...f,hitMod:1,lethal:true,fnp:6});
  close(r2.expectedDamage,10*((p(2)-1/6)*p(4)*fail(4)+1/6*fail(4))*5/6,"+1 hit, Lethal Hits, FNP 6+");
  assert.equal(O.computeOwn("40k",{...f,attacks:"Q"}).status,"error","bad dice value is an error, not a number");
  const a=O.computeOwn("aos",{attacks:"2",firers:10,hit:4,wound:3,rend:1,D:"1",save:4,models:5,W:2,crit:"mortal"});
  close(a.unsaved,20*((p(4)-1/6)*p(3)*fail(5)+1/6),"AoS with Crit (Mortal)");
}
// fill from the lists: the weapon's profile and keywords, the target's datasheet, and what the short form leaves out
{
  const deps={calc:C,rip:R,ab:AB,tactics:T,loadout:X.loadout};
  const UA=AC.units(X.A,deps),UB=AC.units(X.B,deps);
  const gun=UA.find(u=>u.name==="Gunline + Leader"),boyz=UB.find(u=>u.name==="Boyz");
  const bolter=AC.profiles(gun).find(q=>!q.melee);
  const {fields,left}=O.fromLists("40k",bolter,bolter.max,boyz.defence.target);
  assert.equal(fields.hit,3);assert.equal(fields.S,4);assert.equal(fields.T,5);assert.equal(fields.save,5);assert.equal(fields.models,20);assert.equal(fields.W,1);
  const r=O.computeOwn("40k",{...fields});
  close(r.expectedDamage,AC.compute(gun,boyz,{mode:"ranged"},deps).base.expectedDamage,"matches the Attack calculator's base column");
  assert.ok(Array.isArray(left));
}
// a change that does nothing is explained: every zero-change cell, in every change view, has a capped-roll reason,
// and the reasons appear only where the kernel's change is zero
for(const game of ["40k","aos"])for(const st of O.STEPS[game])for(const r of O.grid(game,st.key))for(const c of r.cells){
  const d=c.val/c.base-1,cap=O.capOf(game,st.key,r.h,r.w,c.s,d);
  if(Math.abs(d)<0.0005)assert.ok(cap,`${game} ${st.key} ${r.h}/${r.w}/${c.s}: no change, needs a reason`);else assert.equal(cap,null);
}
assert.equal(O.capOf("40k","hit+",2,4,3,0),"best");assert.equal(O.capOf("40k","hit-",6,4,3,0),"worst");
assert.equal(O.capOf("40k","dev",3,4,7,0),"nosave");assert.equal(O.capOf("40k","sv",3,4,2,0),"best");
// stacking several changes, as the core rules combine them
{
  const v=(h,w,s,k,game="40k")=>O.perAttack(game,h,w,s,k);
  close(v(3,4,5,["hit+","hit-"]),p(3)*p(4)*fail(5),"+1 and −1 to hit cancel");
  close(v(3,4,5,["hit+","rrh1"]),(p(2)+p(2)/6)*p(4)*fail(5),"+1 to hit and re-roll 1s");
  close(v(4,4,3,["hit+","lethal"]),(p(3)-1/6)*p(4)*fail(3)+1/6*fail(3),"+1 to hit and Lethal Hits: crits stay unmodified 6s");
  close(v(4,4,3,["ap","sv"]),v(4,4,3,null),"AP one better and save one better cancel");
  close(v(4,4,7,["rrh1","rrh"]),v(4,4,7,"rrh"),"re-rolls don't stack: the better one");
  close(v(3,3,4,["fnp6","fnp5"]),v(3,3,4,"fnp5"),"Feel No Pain doesn't stack");
  close(v(4,4,4,["crit2","critM"],"aos"),v(4,4,4,"crit2","aos"),"one Crit ability");
  close(v(4,5,4,["hit+","wound+","ap","sus1"]),(p(3)+1/6)*p(4)*fail(5),"a full stack");
  assert.deepEqual(O.capsOf("40k",["hit+","hit-"],3,4,5,0),["cancel"]);
  assert.deepEqual(O.capsOf("40k",["hit+","wound+"],2,2,5,0),["best"]);
  assert.deepEqual(O.capsOf("40k",["ap","dev"],3,3,7,0),["nosave"]);
  assert.deepEqual(O.capsOf("40k",["ap","dev"],3,3,6,0.1),[]);
  assert.deepEqual(O.idle("40k",["hit+","rrw"],2,4,4).map(x=>[x.key,x.why]),[["hit+","best"]]);
  assert.deepEqual(O.idle("40k",["ap","dev"],4,4,6).map(x=>[x.key,x.why]),[["dev","nosave"]],"AP takes a 6+ save away, so Devastating Wounds adds nothing");
  // every zero-change cell under any pair of changes has a reason
  for(const game of ["40k","aos"]){const K=O.STEPS[game].map(x=>x.key);
    for(let i=0;i<K.length;i++)for(let j=i+1;j<K.length;j++)for(const r of O.grid(game,[K[i],K[j]]))for(const c of r.cells){
      const d=c.val/c.base-1;if(Math.abs(d)<0.0005)assert.ok(O.capsOf(game,[K[i],K[j]],r.h,r.w,c.s,d).length,`${game} ${K[i]}+${K[j]} ${r.h}/${r.w}/${c.s}`);}}
}
console.log("odds_table: ok");
