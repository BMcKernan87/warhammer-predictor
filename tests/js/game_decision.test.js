"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), {JSDOM} = require("jsdom");
function session(game, {blocked=false, stored}={}) {
  const {window:w} = new JSDOM('<main></main>', {runScripts:"outside-only",url:"https://example.invalid"});
  if (stored) w.localStorage.setItem("pip-record-v2",stored);
  if (blocked) Object.defineProperty(w,"localStorage",{get() { throw Error("blocked"); }});
  Object.assign(w,{GAME:game, benchmarkMode:()=>false});
  for (const name of ["game_record","game_map","game_stepper","replay_practice","coach_record",
    "practice","decision_critique","reasoning","game_decision"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
  const host = w.document.querySelector("main"), find = selector => host.querySelector(selector);
  const g = {game, source_hash:"SECRET-source", title:"SECRET-title",
    armies:{A:{faction:game==="aos"?"Orruk Warclans":"Necrons",list:["Squad","Squad"]},
      B:{faction:game==="aos"?"Soulblight Gravelords":"Orks",list:["Screen"]}},
    events:[{round:1,side:"A",phase:"Movement",unit:"Squad",event:"SECRET-move",result:"SECRET-result",
      spatial:{unitId:"u1",to:null,region:"centre",objectiveId:"o",owner:"A",evidence:"SECRET-quote"}},
      {round:1,side:"B",phase:game==="aos"?"Combat":"Fight",unit:"HIDDEN-actor",event:"HIDDEN-event"}],
    spatial:{version:1,units:[{id:"u1",name:"Squad",side:"A"},{id:"u2",name:"Squad",side:"A",region:"left",evidence:"Earlier raw prose"}],
      objectives:[{id:"o",name:"Centre",owner:"B",evidence:"Earlier raw prose"}]},
    final:{a:888,b:999,note:"HIDDEN-final"}};
  const step = w.WHGameStepper, ref = step.reference(g,g.events[0],"map-v2");
  const opts = {view:step.view(g,0),ref,prompt:{side:"A",phase:"Movement",round:1},reveal:()=>step.view(g,1)};
  const mount = (extra={}) => w.WHGameDecision.mount(host,{...opts,...extra});
  function answer() {
    for (const [k,v] of Object.entries({choice:"Hold <img src=x>",reason:"Deny a score",reply:"They can attack",
        fallback:"Move the replacement",region:"centre",confidence:"75"})) find('[name="'+k+'"]').value = v;
    find("[data-decision-plan] button").click();
  }
  return {w, host, find, g, ref, opts, mount, answer, S:w.WHRecord, rows:()=>w.WHPractice.history(game)};
}
for (const game of ["40k","aos"]) test(game+" commit, critique, reveal and self-review share one pinned private attempt", async()=>{
  const {w,host,find,g,ref,opts,mount,answer,S,rows} = session(game);
  const army = S.saveArmy({game,faction:g.armies.A.faction,text:"Squad\nSquad"});
  let revealed=0, next=0;
  const c = mount({reveal:()=>{revealed++;return opts.reveal();},next:()=>next++,retry:()=>mount()});
  assert.match(host.textContent,game==="aos"?/next activation/:/move a holder/);
  assert.doesNotMatch(host.innerHTML,/SECRET|HIDDEN|888|999/);
  c.select("u2");
  assert.equal(find('[name="unitId"]').value,"u2");
  answer(); c.select("u1");
  assert.equal(revealed,0);
  assert.equal(rows().length,1);
  const original = rows()[0];
  for (const k of Object.keys(ref)) assert.equal(original.replay[k],ref[k]);
  assert.equal(original.replay.unitId,"u2");assert.equal(original.replay.region,"centre");
  assert.equal(original.army.id,army.id);assert.equal(original.confidence,75);
  assert.equal(original.seen,"new");assert.equal(original.retry,false);
  assert.equal(original.replay.revealed,false);assert.equal(find("img"),null);
  const preview = find(".pip-packet").textContent;
  assert.doesNotMatch(host.innerHTML,/SECRET|HIDDEN|888|999|Earlier raw prose/);
  assert.match(preview,/Deny a score/);assert.match(preview,/left/);
  let sent;
  w.askFor=async()=>({json:async prompt=>{
    sent=prompt;
    const axes={};
    for (const [k,quote] of Object.entries({scoring:"Deny",feasibility:"",counterplay:"attack",fallback:"replacement"}))
      axes[k]={level:quote?"partial":"unknown",quote,feedback:"Check opposing resources."};
    return {axes, alternative:"Test a second screen.",trigger:"If the holder is exposed.",tradeoff:"That frees the flank.",question:"Can they reach the flank?"};
  }});
  find("[data-decision-reveal]").click();
  assert.equal(revealed,1);
  assert.match(host.textContent,/SECRET-result/);assert.match(host.textContent,/different unit/);
  assert.match(host.textContent,/Centre · B → A/);
  assert.doesNotMatch(host.innerHTML,/HIDDEN|888|999/);
  assert.equal(find(".pip-packet").textContent,preview);
  find("[data-critique]").click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sent,preview);
  assert.equal(rows()[0].review.axes.scoring.quote,"Deny");
  const beforeLesson = S.exportText();
  find('[name="assessment"]').value="counterplay";
  find('[name="lesson"]').value="Check their fastest reply <svg>";
  find("[data-decision-lesson] button").click();
  const r=rows()[0];assert.equal(r.replay.revealed,true);assert.equal(r.ok,false);
  assert.equal(r.gap,"counterplay");assert.match(r.lesson,/fastest reply/);
  assert.equal(r.choice,original.choice);assert.equal(r.attemptId,original.attemptId);
  assert.doesNotMatch(JSON.stringify(rows()),/SECRET-result|HIDDEN|SECRET-quote/);
  const ledger = w.WHPractice.progressHTML(game,true);
  assert.match(ledger,/fastest reply &lt;svg&gt;/);
  assert.match(ledger,/data-practice-target="counterplay"/);
  assert.equal(S.progress(game).skills.length,0);
  const recommended=S.recommend(game,[{skill:game==="aos"?"Priority":"Counterplay",id:"drill",title:"Test"}])[0];
  assert.equal(recommended.kind,"replay");
  assert.ok(S.importText(beforeLesson).ok);assert.equal(rows()[0].lesson,r.lesson);
  find("[data-decision-next]").click();assert.equal(next,1);
  find("[data-decision-retry]").click();answer();
  assert.equal(rows()[1].retry,true);assert.equal(rows()[0].lesson,r.lesson);
  w.close();
});
test("prior viewing, changed revisions and reloads cannot manufacture a fresh attempt",()=>{
  const x=session("40k");
  x.w.WHGameDecision.seen("40k",{...x.ref,eventId:"all"});
  x.mount();x.answer();
  assert.equal(x.rows()[0].seen,"viewed");
  const y=session("40k",{stored:x.w.localStorage.getItem("pip-record-v2")});
  y.mount({ref:{...x.ref,mapRevision:"edited",revisionId:"new-rev"}});y.answer();
  assert.equal(y.rows()[1].seen,"retry");
  y.mount({ref:{...x.ref,eventId:"split",revisionId:"new-rev"}});y.answer();
  assert.equal(y.rows()[2].seen,"viewed");
  y.mount({ref:{...x.ref,sourceHash:"unrelated"}});y.answer();
  assert.equal(y.rows()[3].seen,"new");
  const z=session("40k"); z.mount();z.answer();
  z.mount({ref:{...z.ref,eventId:"renamed",revisionId:"other"}});z.answer();
  assert.equal(z.rows()[1].seen,"viewed");
  const old = JSON.parse(z.S.exportText());delete Object.values(old.record.attempts)[0].replay.cutoffId;
  assert.equal(z.S.importText(JSON.stringify(old)).ok,false);
  x.w.close();y.w.close();z.w.close();
});
test("no storage or assistant still permits local review, stale and benchmark actions stay inert",()=>{
  const {w,mount,answer,find,host,rows} = session("aos",{blocked:true});
  delete w.WHCritique;
  mount();answer();const stale=find("[data-decision-reveal]");
  mount();stale.click();assert.equal(rows()[0].replay.revealed,false);
  answer();find("[data-decision-reveal]").click();
  find('[name="lesson"]').value="Check priority";find("[data-decision-lesson] button").click();
  assert.match(host.textContent,/Session only/);
  assert.equal(rows()[1].lesson,"Check priority");
  mount();w.benchmarkMode=()=>true;answer();
  assert.equal(w.WHRecord.attempts("aos").length,2);
  w.close();
});
test("the original saved-position exercise shares action IDs with map practice", async()=>{
  const {w,g,S,ref,mount,answer,rows}=session("aos");
  const host=w.document.createElement("section");
  w.document.body.append(host);
  const ui=w.WHReplay.mount(host,{game:"aos",factions:["Orruk Warclans","Soulblight Gravelords"],
    rulesFor:async()=>({units:[]}),log:x=>w.WHPractice.record(x)});
  ui.update([g]);
  const field=k=>host.querySelector('[data-r="'+k+'"]');
  field("game").value="0";field("game").dispatchEvent(new w.Event("change"));
  assert.match(field("phase").textContent,/Combat/);
  assert.doesNotMatch(field("phase").textContent,/Command|Fight/);
  assert.equal(w.WHReplay.phaseName("aos","Fight"),"Combat");
  assert.equal(w.WHReplay.phaseName("40k","Hero"),"");
  field("start").click();await new Promise(resolve=>setImmediate(resolve));
  for (const k of ["choice","reason","reply","fallback"]) field(k).value="My "+k;
  field("answer").querySelector("button").click();
  field("save").click();
  assert.equal(rows()[0].replay.eventId,ref.eventId);
  const played=field("played").closest("details");
  played.open=true;played.dispatchEvent(new w.Event("toggle"));
  assert.equal(rows()[0].replay.revealed,true);
  mount();answer();assert.equal(rows()[1].retry,true);
  const withMissingProfile=S.record();
  withMissingProfile.exposure={};
  const restored=w.WHRecord.lib.create({storage:null});
  assert.ok(restored.importText(JSON.stringify({format:"pip-coaching-record",record:withMissingProfile})).ok);
  assert.equal(restored.addAttempt({game:"aos",...restored.replayPin("aos",ref),source:"game",skill:"Counterplay"}).retry,true);
  w.close();
});
test("offline lessons and reveals advance the same private attempt on reconnect",async()=>{
  const {w,mount,answer,find,S,rows}=session("40k");
  mount();answer();
  const id="att-"+rows()[0].attemptId, docs=new Map([[id,rows()[0]]]);
  find("[data-decision-reveal]").click();
  find('[name="lesson"]').value="Count the backup scorers";find("[data-decision-lesson] button").click();
  const col={get:async()=>({docs:[...docs].map(([id,v])=>({id,data:()=>v}))}),
    doc:id=>({set:async v=>docs.set(id,v)})};
  await S.connect({collection:()=>col},{id:async()=>"synthetic"});
  assert.equal(docs.get(id).lesson,"Count the backup scorers");
  assert.equal(docs.get(id).replay.revealed,true);
  assert.equal(rows().length,1);
  w.close();
});

test("the browser's lexical rules index supplies separate practice and planning snapshots",()=>{
  const {window:w}=new JSDOM("",{url:"https://example.invalid",runScripts:"outside-only"});
  w.eval('let IDX={aos:{edition:"exercise",last_update:"A",snapshot_sha256:"0123456789abcdef"}};\n'+
    fs.readFileSync(path.join(__dirname,"../../web/coach_record.js"),"utf8")+
    '\nwindow.changeRules=()=>{IDX.aos.last_update="B";};');
  assert.equal(w.IDX,undefined);
  const S=w.WHRecord;
  const game="aos",pin=S.replayPin(game,{sourceHash:"sample",gameId:"aos-sample",revisionId:"rev-sample",
    mapRevision:"original",cutoffId:"start",eventId:"movement"});
  const a=S.addAttempt({game,source:"game",skill:"Movement",...pin});
  assert.equal(a.bundle.sha,"0123456789ab");
  S.revealReplay(a.attemptId);S.replayLesson(a.attemptId,"Keep the screen","keep");
  w.changeRules();
  const planned=S.saveGame({game,next:true,lessonId:a.attemptId});
  assert.equal(planned.bundle.date,"B");
  assert.equal(S.attempts(game)[0].bundle.date,"A");
  w.close();
});
