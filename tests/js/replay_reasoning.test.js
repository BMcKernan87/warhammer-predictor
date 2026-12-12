/* Exercise the pre-decision boundary without an AI provider or shared game store. */
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const script = fs.readFileSync(path.join(__dirname,"../../web/replay_practice.js"),"utf8");
const next = () => new Promise(resolve => setImmediate(resolve));

async function test() {
  const dom = new JSDOM('<input type="checkbox" id="benchmark-mode"><div id="host"></div>',{runScripts:"outside-only"});
  const w = dom.window, host = w.document.querySelector("#host");
  w.eval(script);
  const calls = [], saved = [], attached = [];
  w.WHReasoning = {mount(node, packet, callback) {
    assert.equal(node.dataset.r,"reasoning");
    assert.doesNotMatch(host.textContent,/LEAK|90–42/,"the coaching input is prepared before the reveal");
    calls.push({packet, callback});
  }};
  w.WHPractice = {attachReview(...args){ attached.push(args); return {saved:true}; }};
  const q = key => host.querySelector('[data-r="' + key + '"]');
  const set = (key,value,type="change") => {
    q(key).value=value;
    q(key).dispatchEvent(new w.Event(type));
  };
  const log = entry => {
    saved.push(entry);
    return {attemptId:"attempt-"+saved.length,saved:true,retry:false};
  };
  const answer = (choice="Charge onto the flank") => {
    q("choice").value=choice;
    q("reason").value="Contest the marker";
    q("feasibility").value="Measure the route and check the charge roll";
    q("reply").value="They can screen";
    q("fallback").value="Stay in cover";
    q("answer").querySelector("button").click();
  };
  const record = {
    game:"40k",id:"LEAK-id",source_hash:"LEAK-hash",title:"LEAK-title",armies:{A:{faction:"Orks"},B:{faction:"Necrons"}},
    events:[
      {side:"B",phase:"Movement",round:1,unit:"Immortals",event:"LEAK-earlier-prose"},
      {side:"A",phase:"Charge",round:2,unit:"Boyz",target:"Wraiths",event:"LEAK-observed <b>action</b>",result:"LEAK-event"},
      {side:"B",phase:"Fight",round:2,unit:"Wraiths",event:"LEAK-future"}
    ],
    destroyed:[{side:"B",unit:"Wraiths",round:2}],
    reserves:[{side:"A",unit:"Stormboyz",arrived_round:1}],
    final:{a:90,b:42,verified:true,note:"LEAK-final"},decisive:["LEAK"],deployment:"LEAK"
  };
  const args = {game:"40k", factions:["Orks","Necrons"], log,
    rulesFor:async f=>({units:(f==="Orks"?["Stormboyz","Boyz"]:["Immortals","Wraiths"]).map(name=>({name}))})};
  const panel=w.WHReplay.mount(host,args);
  panel.update([record]);
  set("game","0");set("round","2");set("phase","Charge");
  set("board","Home secured. Flank distance unknown.","input");
  q("start").click(); await next();
  assert.equal(calls.length,0);assert.doesNotMatch(host.innerHTML,/LEAK|90–42|Wraiths/);
  answer();
  const packet=calls[0].packet;
  assert.deepEqual(Object.keys(packet).sort(),["choice","fallback","feasibility","game","position","reason","reply","skill","source"]);
  assert.ok(Object.values(packet).every(v=>typeof v==="string"));
  assert.equal(packet.source,"game");assert.equal(packet.skill,"Delivery");
  assert.match(packet.feasibility,/route/);
  for (const cue of ["Orks","Necrons","Immortals","Stormboyz","Home secured"]) assert.ok(packet.position.includes(cue));
  assert.doesNotMatch(JSON.stringify(packet),/LEAK|Wraiths|90–42/);
  assert.match(q("alternative").textContent,/Immortals/);
  assert.match(q("alternative").textContent,/staging/);
  assert.equal(q("played").closest("details").open,false);
  assert.equal(q("outcome").closest("details").open,false);
  assert.match(q("played").textContent,/LEAK-observed/);
  assert.equal(q("played").children.length,0,"observed text is not interpreted as markup");
  assert.doesNotMatch(q("played").textContent,/90–42/);
  assert.match(q("outcome").textContent,/90–42/);
  assert.doesNotMatch(q("feedback").textContent,/LEAK-future|LEAK-final/);
  calls[0].callback({summary:"Before saving"});
  q("save").click();
  assert.equal(saved[0].review.summary,"Before saving");assert.equal(attached.length,0);
  assert.doesNotMatch(JSON.stringify(saved),/LEAK|Wraiths|90–42/);

  const firstAlternative=q("alternative").textContent;
  panel.update([{...record,final:{a:2,b:3},events:record.events.map((x,i)=>i===1?{...x,event:"Different move",result:"Changed result"}:x)}]);
  assert.equal(q("answer"),null);
  calls[0].callback({summary:"Stale"});assert.equal(attached.length,0);
  set("board","Home secured. Flank distance unknown.","input");
  q("start").click();await next();answer();
  assert.deepEqual(calls[1].packet,packet);
  assert.equal(q("alternative").textContent,firstAlternative,"future results cannot change the advice");
  q("save").click();assert.equal(calls[1].callback({summary:"After saving"}).saved,true);
  assert.deepEqual(attached,[["40k","attempt-2",{summary:"After saving"}]]);
  set("round","1"); assert.equal(q("board").value,"");
  set("game","");set("position","Two flanks and only one screen.","input");
  q("start").click();await next();answer("Hold the centre");
  assert.equal(calls[2].packet.source,"manual");
  assert.equal(calls[2].packet.position,"Two flanks and only one screen.");
  assert.doesNotMatch(q("alternative").textContent,/Immortals/);
  assert.match(q("alternative").textContent,/second unit/);
  assert.equal(q("outcome"),null);
  const staleSave=q("save");
  set("position","New position","input");staleSave.click();assert.equal(saved.length,2);
  q("start").click();await next();
  w.document.querySelector("#benchmark-mode").checked=true;
  answer();assert.equal(calls.length,3);
  w.document.querySelector("#benchmark-mode").checked=false;
  const aos=w.WHReplay.mount(host,{...args,game:"aos"});
  aos.update([]);
  set("position","Take a battle tactic?","input");
  q("start").click();answer("Shoot the screen");
  assert.equal(calls[3].packet.game,"aos");
  assert.match(q("alternative").textContent,/winning priority/);
  assert.match(q("alternative").textContent,/scoring unit/);
  q("save").click();
  w.document.querySelector("#benchmark-mode").checked=true;
  calls[3].callback({summary:"Should not be retained"});
  assert.equal(attached.length,1);
  // Exercise the real shared renderer with a local prompt preview. The
  // provider must remain idle until the player explicitly requests it.
  w.document.querySelector("#benchmark-mode").checked=false;
  for (const f of ["decision_critique.js","reasoning.js"]) w.eval(fs.readFileSync(path.join(__dirname,"../../web",f),"utf8"));
  let requests=0;
  w.WHCritique.request=async()=>{requests++;};
  w.WHReplay.mount(host,args).update([record]);
  set("game","0");set("round","2");set("phase","Charge");
  q("start").click();await next();
  for (const field of ["choice","reason","reply","fallback"]) set(field,"Test "+field);
  q("answer").querySelector("button").click();
  const preview=q("reasoning").querySelector("pre").textContent;
  assert.doesNotMatch(preview,/LEAK|90–42|Wraiths/);
  assert.match(preview,/Test fallback/);assert.match(preview,/Immortals/);
  assert.match(q("reasoning").textContent,/Feasibility/);
  assert.equal(requests,0);
  dom.window.close();
}
test().then(()=>console.log("Game and manual coaching packets, spoiler control, review timing and stale forms passed"))
  .catch(error=>{console.error(error);process.exitCode=1;});
