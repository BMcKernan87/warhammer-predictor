// Exercise actual scoring, charge and attached-unit kernels, then the local learner UI.
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const {JSDOM}=require("jsdom");
const P=require("../../web/practice.js");
const base={game:"40k",side:"B",deck:require("../../web/missions_40k.json"),
  setup:{ma:"Take and Hold",mb:"Take and Hold"},
  own:[{name:"Hexmark Destroyer"},{name:"Immortals"},{name:"Canoptek Wraiths"}],
  ownMatch:{found:[
    {unit:{name:"Alpha",abilities:[{name:"Watch",text:"When your turn ends…"}]}},
    {unit:{name:"Bravo",abilities:[{name:"Advance",text:"At the start of movement…"}]}}]},
  enemy:[{name:"Boyz"},{name:"Stormboyz"}]};
const cards=P.cases(base);
const by=(xs,s)=>xs.filter(q=>q.skill===s);
const key=(xs,s)=>by(xs,s).map(q=>q.answer);
const [stay,leave]=by(cards,"Scoring");
assert.match(stay.scene,/Wraiths in the centre.+Immortals/);
assert.match(stay.why,/8 VP or move for 6/);
assert.match(leave.why,/8 VP or move for 13/);
assert.match(leave.question,/Hexmark/);
assert.deepEqual(key(cards.filter(q=>!q.mission),"Scoring"),[0,1]);
assert.deepEqual(key(cards,"Counterplay"),[0,1]);
assert.deepEqual(key(cards,"Timing"),[0,1,0,1]);
const fights=cards.filter(q=>q.title==="Which fight comes first?");
assert.deepEqual(fights.map(q=>q.choices[q.answer]),["Your Canoptek Wraiths","Their Boyz"]);
assert.match(fights[1].why,/active player starts the Fights First sequence/);
assert.deepEqual(key(cards,"Roles"),[1,0]);
assert.deepEqual(P.cases({...base,benchmark:true}),[]);
assert.deepEqual(P.cases({...base,setup:{benchmark:true}}),[]);
assert.match(P.cases({...base,setup:{}})[0].scene,/practice only/);

const orks={...base,own:[{name:"Gretchin"},{name:"Gretchin"},{name:"Meganobz",leaders:["Nazdreg"]},...base.enemy],enemy:base.own,side:"A"};
const orkCards=P.cases(orks);
assert.deepEqual(key(orkCards,"Denial"),[0,1]);
assert.match(by(orkCards,"Denial")[0].choices.join(" "),/Stormboyz.+Boyz/);
assert.match(by(orkCards,"Denial")[1].why,/3.5 VP.+5 VP/);
assert.match(by(orkCards,"Roles")[0].scene,/Gretchin #1.+Gretchin #2/);
assert.match(by(orkCards,"Delivery")[0].why,/22.4%.+26.6%/);
assert.match(by(orkCards,"Delivery")[1].why,/47.1%.+26.6%/);
assert.deepEqual(key(orkCards,"Delivery"),[1,0]);
for(const ma of base.deck.force_dispositions)for(const mb of base.deck.force_dispositions) {
  const questions=P.cases({...base,setup:{ma,mb}});
  assert.ok(questions[0].scene.startsWith(base.deck.matrix[mb][ma]));
  const deny=by(questions,"Denial")[0];
  if(deny)assert.ok(deny.scene.startsWith(base.deck.matrix[ma][mb]));
  for(const q of questions){
    assert.ok(q.choices[q.answer]);
    assert.doesNotMatch(q.why,/undefined|NaN/);
  }
}
const aos={game:"aos",deck:require("../../web/missions_aos.json"),own:[{name:"Gore-gruntas"},{name:"Ardboyz"}],enemy:[{name:"Blood Knights"}]};
const sigmar=P.cases(aos);
assert.deepEqual(key(sigmar.filter(q=>!q.mission),"Scoring"),[3,1]);
assert.match(sigmar[0].why,/10 and 6/);
assert.match(sigmar[1].why,/10 and 11/);
assert.deepEqual(key(sigmar,"Priority"),[1,0,1]);
assert.deepEqual(by(sigmar,"Timing").filter(q=>q.title==="How many turns in a row?").map(q=>q.choices[q.answer]),["Two","One"]);
assert.match(by(sigmar,"Priority")[0].scene,/Gore-gruntas.+Ardboyz.+Blood Knights/);
assert.equal(by(sigmar,"Counterplay").length,0);
assert.doesNotMatch(JSON.stringify(sigmar),/Command phase|Meganobz|Heroic Intervention/);
assert.deepEqual(key(P.cases({...aos,battleplan:"Caverns of Slaughter"}).filter(q=>!q.mission),"Scoring"),[3,3]);
// N12: Severed Connection, power-level unbinds, At the Double and wards (answers from the dice)
const titled=t=>sigmar.filter(q=>q.title===t).map(q=>q.choices[q.answer]);
assert.deepEqual(titled("Banish it or kill its summoner?"),["Banish it","Kill the summoner"]);
assert.deepEqual(titled("How many unbinds can they make?"),["About 1 in 4","About 1 in 5"]);
assert.deepEqual(titled("Is At the Double worth it?"),["Roll the run","Use At the Double"]);
assert.deepEqual(titled("How much gets through the ward?"),["5","4"]);
assert.match(sigmar.find(q=>q.title==="Banish it or kill its summoner?").scene,/Severed Connection/);
// N17: cases from this matchup's own units (Move, charge reach and ward from the list profile)
const mine=P.cases({...aos,enemy:[{name:"Blood Knights",move:10,charge50:17.5,ward:6},{name:"Prince Vhordrai",move:12,charge50:19.5,ward:5}]});
const mt=t=>mine.filter(q=>q.title===t);
assert.deepEqual(mt("Out of their charge?").map(q=>q.choices[q.answer]),["Yes","No"]);
assert.match(mt("Out of their charge?")[0].scene,/18″ from Prince Vhordrai \(Move 12″/);
assert.match(mt("Out of their charge?")[0].why,/6\+ on 2D6, 72.2%/);
assert.deepEqual(mt("How much gets past their ward?").map(q=>q.choices[q.answer]),["4","6"]);
assert.match(mt("How much gets past their ward?")[0].scene,/Prince Vhordrai.+Ward \(5\+\)/);
assert.equal(sigmar.filter(q=>/Out of their charge|past their ward/.test(q.title)).length,0);

function browser(storage=true) {
  const {window:w}=new JSDOM('<div id="host"></div>',{url:storage?"https://example.invalid/":"about:blank",runScripts:"outside-only"});
  for(const script of ["calc","mission_planner","tactics","aos_play","delivery","scenario_contract","practice"]){
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",script+".js"),"utf8"));
  }
  return w;
}
const w=browser(),api=w.WHPractice,el=w.document.querySelector("#host"),q=sel=>el.querySelector(sel);
const pos=(n)=>{const x=q("select[name=position]");x.value=String(n);x.dispatchEvent(new w.Event("change"));};
const check=(n)=>{q('[name="pip-choice"][value="'+n+'"]').click();q('[type="submit"]').click();};
let updates=0;
w.addEventListener("pip-practice",()=>updates++);
api.render(el,base);
assert.doesNotMatch(el.textContent,/Stay for|8 VP|13 VP|You met|My practice/);
q('[type="submit"]').click();
assert.equal(api.history("40k").length,0);
q('[name=reply]').value="counterattack";
q('[name=confidence]').value="90";
q('[name=reason]').value='<img src=x onerror="alert(1)">';
q('[name=fallback]').value="retreat";
check(1);
assert.match(el.textContent,/Review this choice/);
assert.match(el.textContent,/8 VP or move for 6/);
const one=api.history("40k")[0];
assert.equal(one.fallback,"retreat");
assert.equal(one.confidence,90);
assert.equal(one.reply,"counterattack");
assert.equal(one.ok,false);
assert.ok(one.position);
assert.equal(q("img"),null);
assert.equal(updates,1);
assert.match(el.textContent,/Grade · Exact under the stated facts/);
assert.match(el.textContent,/Challenge this feedback/);
q("[name=dispute-reason]").value="missing";
q("[name=dispute-note]").value="Cover was in play";
q("[data-challenge-send]").click();
assert.match(q("[data-challenge-status]").textContent,/Challenge saved/);
assert.deepEqual([api.history("40k")[0].dispute.status,api.history("40k")[0].dispute.reason],["open","missing"]);
q("[data-challenge-withdraw]").click();
assert.match(q("[data-challenge-status]").textContent,/withdrawn/);
assert.equal(api.history("40k")[0].dispute.status,"withdrawn");
updates=1;
assert.equal(api.suggest(cards,api.history("40k")),1);
q("[data-retry]").click();
assert.doesNotMatch(el.textContent,/8 VP or move for 6/);
check(0);
assert.equal(api.history("40k")[1].retry,true);
assert.match(el.textContent,/You met the goal/);
q("[data-next]").click();
assert.match(el.textContent,/Hexmark/);
check(1);
assert.match(el.textContent,/8 VP or move for 13/);
pos(3);
assert.doesNotMatch(el.textContent,/3.5 VP/);
check(1);
assert.match(el.textContent,/3.5 VP/);
assert.equal(api.history("aos").length,0);
api.record({id:"game-id",game:"40k",source:"game",skill:"Delivery",choice:"hold",ok:null,position:"Round three"});
assert.match(api.progressHTML("40k"),/Round three/);
assert.equal(api.history("40k").length,5);
assert.equal(api.history("40k")[4].ok,null);
const storage=w.localStorage;
w.eval(fs.readFileSync(path.join(__dirname,"../../web/practice.js"),"utf8"));
assert.equal(w.WHPractice.history("40k").length,5);
w.benchmarkMode=()=>true;
assert.equal(api.progressHTML("40k"),"");
assert.equal(api.history("40k").length,0);
assert.equal(api.record(one).saved,false);
api.render(el,base);
assert.doesNotMatch(el.textContent,/Immortals/);
w.benchmarkMode=()=>false;
assert.equal(api.history("40k").length,5);
api.render(el,aos);
assert.doesNotMatch(el.textContent,/counterattack|8 VP/);
check(3);
assert.match(el.textContent,/10 and 6/);
assert.equal(api.history("aos").length,1);
// Timed decision: the clock paces the answer and is recorded, never locks it.
api.render(el,{...base});
q("[name=clock]").value="60";q("[name=clock]").dispatchEvent(new w.Event("change"));
assert.match(q("[data-clock]").textContent,/60 seconds left|59 seconds left/);
check(0);
const timed=api.history("40k").at(-1).timed;
assert.equal(timed.limit,60);assert.ok(timed.used>=0&&timed.used<5);
assert.match(el.textContent,/answered in \d+ s of 60/);
q("[data-retry]").click();
const attemptCount=api.history("40k").length;
q("[name=pip-choice]").checked=true;
q("[name=reason]").value="Screen the marker";q("[name=confidence]").value="90";
for(const value of ["90",""]){
  q("[name=clock]").value=value;q("[name=clock]").dispatchEvent(new w.Event("change"));
  assert.ok(q("[name=pip-choice]").checked);
  assert.equal(q("[name=reason]").value,"Screen the marker");assert.equal(q("[name=confidence]").value,"90");
  assert.equal(api.history("40k").length,attemptCount);
}
assert.equal(q("[data-clock]").textContent,"");
// 97: persist the original queue, leave after two and resume the same third decision.
const picks=api.cases(base).filter(q=>!q.swap).slice(0,3);
api.session.start(base,picks,picks.map((_,index)=>({index,reason:"Saved reason "+index})));
api.render(el,base,"id:"+picks[0].id);
for(let i=0;i<2;i++){
  assert.match(q("[data-session-reason]").textContent,new RegExp("Saved reason "+i));
  check((picks[i].answer+1)%picks[i].choices.length);
  if(i===0)q("[data-next]").click();
}
const resumed=browser();
for(let i=0;i<w.localStorage.length;i++){
  const k=w.localStorage.key(i);resumed.localStorage.setItem(k,w.localStorage.getItem(k));
}
const host=resumed.document.querySelector("#host");
resumed.WHPractice.render(host,base);
assert.match(host.querySelector("[data-session-reason]").textContent,/Decision 3 of 3 · Saved reason 2/);
host.querySelector("[name=pip-choice]").click();host.querySelector('[type="submit"]').click();
assert.equal(host.querySelectorAll("[data-session-recap] li").length,3);
assert.match(host.querySelector("[data-session-recap]").textContent,/Missed cue/);
assert.equal(host.querySelectorAll("[data-session-next]").length,1);
resumed.close();
const detached=browser(false).WHPractice;
assert.equal(detached.record(one).saved,false);
assert.equal(detached.history("40k").length,1);
for(let i=0; i<12; ++i)detached.record({game:"40k",source:"drill",skill:"Test",id:String(i),ok:i>=6});
assert.match(detached.progressHTML("40k"),/previous six 0 \/ 6.+latest six 6 \/ 6/);
console.log("Practice decisions · 25 mission pairings, both systems, hidden feedback, retries, local history, benchmark isolation passed");
