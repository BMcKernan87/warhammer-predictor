/* Fresh transfer positions have stable identities, independent of a roster,
 * and explicit assumptions. Recompute each key from the exercise inputs. */
"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const field=require("../../web/field_tests.js");
const contexts=[
  {game:"40k",side:"A",own:[{name:"Stormboyz"}],enemy:[{name:"Canoptek Wraiths"}]},
  {game:"aos",side:"B",own:[{name:"Gore-gruntas"}],enemy:[{name:"Blood Knights"}]}
];
const focuses=["scoring","feasibility","counterplay","fallback"];
const skills=["Scoring","Delivery","Counterplay","Roles"];
const best=scores=>scores.indexOf(Math.max(...scores));
test("Each system has four independent, single-answer checks with no pre-reveal cues",()=>{
  const ids=new Set(), titles=new Set();
  for(const c of contexts) {
    const cards=field.cases(c);
    assert.equal(cards.length,4);
    assert.deepEqual(cards.map(x=>x.focus),focuses);
    assert.deepEqual(cards.map(x=>x.skill),skills);
    for(const card of cards) {
      assert.equal(card.variant,false);
      assert.match(card.id,/^field-v1-/);
      ids.add(card.id); titles.add(card.title);
      assert.match(card.scene,/Hypothetical/);
      assert.ok(card.choices.length===2 || card.choices.length===3);
      assert.equal(new Set(card.choices).size,card.choices.length);
      assert.ok(Number.isInteger(card.answer) && card.choices[card.answer]);
      for (const x of [card.title,card.scene,card.question,...card.choices,card.why,card.cue]) {
        assert.ok(typeof x==="string" && x.trim());
        assert.doesNotMatch(x,/undefined|NaN/);
      }
      const blind=[card.scene,card.question,...card.choices].join(" ");
      assert.doesNotMatch(blind,/correct answer|recommended|Pip’s pick|answer key|field-v1-/i);
      assert.ok(!blind.includes(card.why) && !blind.includes(card.cue));
    }
    assert.ok(new Set(cards.map(x=>x.answer)).size>=2);
  }
  assert.equal(ids.size,8);assert.equal(titles.size,8);
});
test("Changing armies or sides changes appropriate actor labels only",()=>{
  for(const c of contexts){
    const full=field.cases(c);
    const scenes=full.map(x=>x.scene).join(" ");
    assert.ok(scenes.includes(c.own[0].name) && scenes.includes(c.enemy[0].name));
    for(const opts of [{game:c.game},{...c,side:c.side==="A"?"B":"A",own:c.enemy,enemy:c.own},
      {...c,own:[null,{}, {name:"Lone commander"}],enemy:undefined}]){
      const fresh=field.cases(opts);
      assert.deepEqual(fresh.map(x=>x.id),full.map(x=>x.id));
      assert.deepEqual(fresh.map(x=>x.answer),full.map(x=>x.answer));
      assert.deepEqual(fresh.map(x=>x.choices),full.map(x=>x.choices));
      const text=JSON.stringify(fresh);
      assert.doesNotMatch(text,/undefined|NaN|Lone commander/);
      if(!opts.side)assert.ok(!text.includes(c.own[0].name)&&!text.includes(c.enemy[0].name));
    }
    const noisy=field.cases({...c, own:[{name:c.own[0].name+" <img onerror=bad()>"}]});
    assert.doesNotMatch(JSON.stringify(noisy),/<img/);
    full[0].choices.length=0;
    assert.equal(field.cases(c)[0].choices.length,3);
  }
});
test("40K margin, seats, worst reply and flexible reserve use the stated values",()=>{
  const cards=field.cases(contexts[0]);
  const escort=6+2,screen=6,scorer=5;
  const plans=[[escort+scorer,screen],[escort+screen,scorer],[screen+scorer,escort]];
  const lanes=[[3,3],[7,0],[5,2]];
  const floor=5, payouts=[[6,6],[3,3+6],[5,6+2]];
  assert.deepEqual(cards.map(x=>x.answer),[
    best([Math.min(2,6),3+2,4]),
    plans.findIndex(([a,b])=>a<=12 && b<=8),
    best(lanes.map(xs=>Math.min(...xs))),
    best(payouts.map(([a,b])=>Math.min(a,b)>=floor?(a+b)/2:-Infinity))
  ]);
  assert.match(cards[3].why,/6\.5/);
  assert.doesNotMatch(JSON.stringify(cards),/priority roll|battle tactic/i);
});
test("AoS tactic expiry, geometry, fight order and priority floor use the stated values",()=>{
  const cards=field.cases(contexts[1]);
  const paths=[[7,13],[9,12]], outcomes=[[5,4],[8,2],[3,3]];
  assert.deepEqual(cards.map(x=>x.answer),[
    best([4-1+5,5,5]),
    paths.findIndex(xs=>Math.max(...xs)<=12),
    best([5+0,4+3]),
    outcomes.findIndex(xs=>Math.min(...xs)>=4)
  ]);
  assert.doesNotMatch(JSON.stringify(cards),/transport|primary VP|Command phase/i);
});
test("Standalone browser export and benchmark exclusions",()=>{
  const browser={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../../web/field_tests.js"),"utf8"),browser);
  for(const c of contexts){
    assert.deepEqual(JSON.parse(JSON.stringify(browser.WHFieldTests.cases(c))),field.cases(c));
    assert.deepEqual(field.cases({...c,benchmark:true}),[]);
    assert.deepEqual(field.cases({...c,setup:{benchmark:true}}),[]);
  }
  for(const c of [undefined,null,{game:"unsupported"}])assert.deepEqual(field.cases(c),[]);
});
