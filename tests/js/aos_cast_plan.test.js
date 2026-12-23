const {test}=require("node:test"),assert=require("node:assert/strict"),{JSDOM}=require("jsdom");
const M=require("../../web/aos_magic.js"), X=require("../../web/aos_play.js"), R=require("./fixtures/aos_roster.js");
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10, a+" vs "+b);
const lord=(name,power=1,bonus=0)=>({...R.lord,name,params:{WIZARD:power},abilities:bonus?[{name:"Gift",text:"Effect: Add "+bonus+" to casting rolls for this unit."}]:[]});
const spell=(name,stat)=>({name,kind:"Spell Lore",group:"Night Lore",points:"7",
  text:'Declare: Pick a friendly VAMPIRE WIZARD to cast this spell, pick a visible friendly VAMPIRE unit wholly within 12" of them to be the target, then make a casting roll of 2D6. Effect: Add 1 to '+stat+" rolls for the target's combat attacks for the rest of the turn."});
function setup(own=[lord("Elder")],foe=[lord("Sage")]){
  const entry=unit=>({unit,models:1});
  const A={found:[R.A.found[0],...own.map(entry)]},B={found:[R.B.found[0],...foe.map(entry)]};
  const rules={faction_rules:[spell("Aim","hit"),spell("Hunger","wound")]};
  const magic=M.compute({A:{match:A,rules,lores:{"Spell Lore":"Night Lore"}},B:{match:B,rules:{}}});
  const attacker=X.unitFacts(A,"A")[0],target=X.unitFacts(B,"B")[0];
  const picks=M.options(attacker.unit,target.unit,"A",magic.sides);
  const compute=(effects,assignments)=>X.attack.compute(attacker,target,{mode:"melee",magic:effects,assignments});
  return {magic,match:{A,B},picks,compute};
}

test("an unbind requires a wizard with attempts left within 30 inches",()=>{
  const {picks,compute}=setup(), one=picks.slice(0,1);
  const at=distance=>({distance:{"A2|B2":distance}});
  const unknown=compute(one);
  assert.match(X.attack.html(unknown),/conditional on unbinds being in range/);
  const opposed=compute(one,at(30));
  close(opposed.plan.effects[0].p,M.castOdds(7,0,{mod:0}).goesOff);
  assert.equal(opposed.plan.rows[0].conditional,false);
  assert.equal(opposed.plan.people.find(c=>c.id==="B2").unbindsLeft,0);
  const far=compute(one,at(30.5)), exhausted=compute(one,{...at(6),unbindUsed:{B2:1}});
  assert.match(far.plan.rows[0].reason,/beyond 30/);
  assert.match(exhausted.plan.rows[0].reason,/no unbind/);
  for(const r of [far,exhausted,compute(one,{unbinder:{[one[0].cast.key]:"none"}})]){
    close(r.plan.effects[0].p,21/36);
    close(r.weighted.expectedDamage,far.weighted.expectedDamage);
    assert.ok(r.weighted.expectedDamage>opposed.weighted.expectedDamage);
  }
});

test("one caster per source, one allowance per roster entry and caster-specific bonuses",()=>{
  const {picks,compute}=setup();
  assert.equal(picks.length,2);
  assert.equal(compute(picks).status,"error");
  assert.equal(compute(picks).weighted,undefined);
  assert.match(compute(picks).reason,/no attempts left/);
  assert.equal(compute([picks[0]],{castUsed:{A2:1}}).status,"error");
  const same=compute([picks[0],{...picks[0],label:"Other clause",mods:{wound:1}}]);
  assert.equal(same.plan.rows.length,1);
  const twin=setup([lord("Elder"),lord("Elder",1,1)]);
  const both=twin.compute(twin.picks,{caster:{[twin.picks[0].cast.key]:"A2",[twin.picks[1].cast.key]:"A3"}});
  assert.equal(both.status,"ok");
  assert.deepEqual(both.plan.people.filter(c=>c.side==="A").map(c=>[c.label,c.castsLeft]),[["Elder #1",0],["Elder #2",0]]);
  assert.equal(both.plan.rows.filter(r=>r.unbind).length,1);
  close(both.plan.rows[0].unopposed,21/36);
  close(both.plan.rows[1].unopposed,26/36);
  const other=setup([{...lord("Outsider"),keywords:["WIZARD"]}]);
  assert.match(other.compute(other.picks).reason,/eligible wizard/);
});

test("live controls recalculate caster budgets, conditional responses and corrected assignments",()=>{
  const {magic,match}=setup([lord("Elder"),lord("Student")]);
  const {window:w}=new JSDOM("<main></main>"),el=w.document.querySelector("main");
  const panel=X.attack.mount(el,()=>({match,magic,names:{},deps:{}}));panel.draw();
  const fields=k=>el.querySelectorAll('[data-plan="'+k+'"]');
  const set=(k,i,v)=>{const item=fields(k)[i];item.value=v;item.dispatchEvent(new w.Event("change",{bubbles:true}));};
  el.querySelector("[data-m]").click();
  assert.match(el.textContent,/Position unknown/);
  set("distance",0,31);
  assert.match(el.textContent,/beyond 30/);
  set("distance",0,30);
  assert.match(el.textContent,/One unbind reserved/);
  set("unbindUsed",0,1);
  assert.match(el.textContent,/no unbind attempts left/);
  el.querySelectorAll("[data-m]")[1].click();
  set("caster",0,"A2");set("caster",1,"A2");
  assert.equal(panel.view().result.status,"error");
  assert.match(el.textContent,/Elder has no attempts left/);
  assert.doesNotMatch(el.textContent,/Weighted by the chance/);
  set("caster",1,"A3");
  assert.equal(panel.view().result.status,"ok");
  assert.equal((el.textContent.match(/0 of 1 left after assignments/g)||[]).length,2);
  w.close();
});

const effect=(src,mods,p=.5)=>({src,kind:"spell",side:"A",name:src,p,role:"attack",mods,label:src,cond:[]});
test("seven uncertain effects retain all outcomes, regardless of order, with an explicit limit",()=>{
  const {compute}=setup();
  const seven=Array.from({length:7},(_,i)=>effect("S"+i,{hit:1}));
  for(const spells of [seven,[...seven].reverse()]){
    const sc=M.scenarios(spells);
    assert.equal(sc.length,128);
    close(sc.find(z=>z.on.length===7).p,1/128);
    close(sc.reduce((s,z)=>s+z.p,0),1);
    const result=compute(spells);
    assert.equal(result.weighted.status,"ok");
    close(result.weighted.all,1/128);
    assert.match(X.attack.html(result),/0\.78125%/);
  }
  const tooMany=compute([...seven,effect("S7",{hit:1}),effect("S8",{wound:1})]);
  assert.equal(tooMany.status,"ok");
  assert.ok(tooMany.full.expectedDamage>0);
  assert.equal(tooMany.weighted.status,"unavailable");
  assert.match(X.attack.html(tooMany),/unavailable for more than 256 outcomes/);
});

test("one half-chance cast shares its roll while a separate follow-up branches after success",()=>{
  const first=effect("A",{hit:1}),second=effect("A",{wound:1});
  const sc=M.scenarios([first,second]);
  assert.deepEqual(sc.map(x=>[x.p,x.on.length]),[[.5,0],[.5,2]]);
  const {compute}=setup();
  const result=compute([first,second]);
  close(result.weighted.expectedDamage,(result.base.expectedDamage+result.full.expectedDamage)/2);
  assert.equal(result.weighted.spells.length,1);
  const follow={...effect("A",{attacks:1},.25),castP:.5,onRoll:{p:.5}};
  const mixed=M.scenarios([follow,first,second]);
  assert.deepEqual(mixed.map(x=>[x.p,x.on.length]),[[.5,0],[.25,2],[.25,3]]);
  const other={...second,side:"B"};
  assert.equal(M.scenarios([first,other]).length,4);
  const lucky={...follow,kind:"trait",p:.5};
  close(compute([lucky]).weighted.all,.5);
});

test("a miscast ends later spells by that wizard only, in stable plan order",()=>{
  const {picks,compute}=setup([lord("Elder",2)],[]);
  for(const list of [picks,picks.slice().reverse()]){
    const r=compute(list);
    const sc=M.scenarios(r.plan.effects);
    close(sc.reduce((a,x)=>a+x.p,0),1);
    close(sc.filter(x=>x.on.some(e=>e.name==="Aim")).reduce((a,x)=>a+x.p,0),21/36);
    close(sc.filter(x=>x.on.some(e=>e.name==="Hunger")).reduce((a,x)=>a+x.p,0),35/36*21/36);
    close(r.weighted.all,(21/36)**2);
  }
});
