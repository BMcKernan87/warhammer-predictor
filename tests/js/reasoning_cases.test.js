// The reasoning checks have their own stated conditions. They must remain
// playable before the move or its feedback is revealed.
const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm"), path=require("node:path");
const drills=require("../../web/practice.js"), coach=require("../../web/reasoning_cases.js");
const deck=require("../../web/missions_40k.json"), aosDeck=require("../../web/missions_aos.json");
const ability=name=>({unit:{name,abilities:[{name:"Rule "+name,text:"When the phase starts."}]}});
const base={game:"40k",side:"A",setup:{ma:"Take and Hold",mb:"Take and Hold"},deck,
  own:[{name:"Wraiths"},{name:"Immortals"},{name:"Hexmark"},{name:"Skorpekh Destroyers"}],
  enemy:[{name:"Boyz"}],ownMatch:{found:[ability("Alpha"),ability("Beta")]}};
const ork={...base,own:[{name:"Meganobz",leaders:["Nazdreg"]},{name:"Boyz"}],enemy:base.own};
const aos={...base,game:"aos",deck:aosDeck,battleplan:"Into the Fire",
  own:[{name:"Gore-gruntas"},{name:"Ardboyz"}],enemy:[{name:"Blood Knights"}]};
const keys=["scoring","feasibility","counterplay","fallback"];
const positions=keys.map(()=>new Set());
const summaries=new Set();
function check(ctx){
  const questions=drills.cases(ctx);
  assert.ok(questions.length);
  for(const q of questions){
    const cases=coach.forDrill(q,ctx);
    assert.deepEqual(cases.map(x=>x.key),keys);
    assert.deepEqual(cases,coach.forDrill({...q,answer:-1,why:"SECRET",cue:"SECRET",question:"SECRET"},ctx));
    assert.deepEqual(coach.forDrill(q,{...ctx,benchmark:true}),[]);
    assert.deepEqual(coach.forDrill(q,{...ctx,setup:{benchmark:true}}),[]);
    assert.doesNotMatch(JSON.stringify(cases),/undefined|NaN|SECRET|22\.4%|47\.1%|26\.6%|80\.7%|95\.6%/);
    assert.equal(new Set(cases.map(x=>x.prompt)).size,4);
    assert.ok(new Set(cases.map(x=>x.options.findIndex(o=>o.ok))).size>1);
    cases.forEach(({prompt,options},i)=>{
      assert.ok(prompt.endsWith("?"),prompt);
      assert.ok([2,3].includes(options.length));
      assert.equal(options.filter(o=>o.ok).length,1);
      positions[i].add(options.findIndex(o=>o.ok));
      assert.equal(new Set(options.map(o=>o.text)).size,options.length);
      assert.equal(new Set(options.map(o=>o.why)).size,options.length);
      for(const o of options){
        assert.equal(typeof o.ok,"boolean");
        assert.ok(o.text.trim().length>4 && o.why.trim().length>15);
        assert.doesNotMatch(o.text,/correct|[★✓]/i);
      }
    });
    summaries.add(q.skill);
    if(q.variant){
      const initial=questions.find(d=>d.skill===q.skill&&!d.variant);
      assert.notDeepEqual(cases.map(x=>x.prompt),coach.forDrill(initial,ctx).map(x=>x.prompt));
    }
  }
}
for(const ma of deck.force_dispositions)for(const mb of deck.force_dispositions)check({...base,setup:{ma,mb}});
for(const battleplan of Object.keys(aosDeck.battleplans))check({...aos,battleplan});
check(ork);check({game:"40k"});check({game:"aos"});check({...base,ownName:"Necrons"});
assert.deepEqual([...summaries].sort(),["Banish","Battle-shock","Commands","Construction","Counterplay","Damage","Delivery","Denial","Deployment","Endgame","Magic","Measuring","Movement","Precision","Priority","Reserves","Resources","Roles","Scoring","Timing","Trading"]);
for(const p of positions)assert.ok(p.has(0)&&p.has(1));
const get=(ctx,skill)=>coach.forDrill(drills.cases(ctx).find(q=>q.skill===skill),ctx);
assert.match(JSON.stringify(get(ork,"Delivery")),/Meganobz/);
assert.match(JSON.stringify(get(base,"Delivery")),/Skorpekh Destroyers/);
assert.match(JSON.stringify(get(aos,"Priority")),/Blood Knights/);
assert.doesNotMatch(JSON.stringify(get(aos,"Scoring")),/Command phase/);
assert.deepEqual(coach.forDrill({skill:"__proto__"},base),[]);
assert.deepEqual(coach.forDrill(null,base),[]);
const sandbox={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../../web/reasoning_cases.js"),"utf8"),sandbox);
const first=drills.cases(base)[0];
assert.equal(JSON.stringify(sandbox.WHReasoningCases.forDrill(first,base)),JSON.stringify(get(base,"Scoring")));
sandbox.benchmarkMode=()=>true;
assert.equal(sandbox.WHReasoningCases.forDrill(first,base).length,0);
console.log("Reasoning cases · every skill, both variants, all 40K pairings and AoS battleplans passed");
