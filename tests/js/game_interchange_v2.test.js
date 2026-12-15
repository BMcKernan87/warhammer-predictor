/* Only synthetic observations. No domain commands or network calls. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const I = require("../../web/game_interchange.js"), M = require("../../web/game_models.js");
const R = require("../../web/game_record.js");

function checksum(value) {
  const text = JSON.stringify(value, (_,v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i),16777619);
  return (h >>> 0).toString(16).padStart(8,"0");
}
const seal = ({checksum:ignored,...value}) => ({...value,checksum:checksum(value)});
function fixture(game) {
  const aos = game === "aos", frames = [];
  const phases = aos ? ["start","hero","movement","shooting","charge","combat","end"] :
    ["command","movement","shooting","charge","fight"];
  const unit = (side,name,pos) => ({id:"u"+side,name,side,pos,status:"active",healthRemaining:1,modelsRemaining:1,
    modelsLost:0,...(aos ? {allocatedDamage:0} : {}),models:[{id:"m"+side,pos,hp:1,maxHp:1,
      base:{shape:"round",widthMm:32,heightMm:32}}]});
  const a = unit("A",aos ? "Brutes" : "Immortals",[5,5]), b = unit("B",aos ? "Blood Knights" : "Boyz",[40,23]);
  function add(round, turn, phase, kind, activeBasis="unknown", unitId, units=[a,b]) {
    const id = "f"+frames.length;
    const movement = units.map(u => {
      const base = u === a ? 6 : 0, basis = u.side === turn ? activeBasis : "unknown";
      return {unitId:u.id,sourceFrame:id,profileRef:"move-"+checksum([game,u.id,base]),base,basis,
        allowance:{unknown:null,normal:base,spent:0,run:base+3}[basis]};
    });
    frames.push(structuredClone({id,round,turn,side:turn,phase,kind,unitId,units,movement,event:kind,result:"Test",
      dice:[],draws:[],score:{A:0,B:0},objectives:[{id:"o1",name:"Centre",pos:[30,22],owner:"unknown"}]}));
  }
  add(0,"A","deployment","deployment","unknown",a.id,[a]);
  add(0,"B","deployment","deployment","unknown",b.id);
  add(1,"A",phases[0],"opening");
  for (const round of [1,2,3]) for (const turn of ["A","B"]) for (const phase of phases) {
    if (phase === (aos ? "end" : "command")) add(round,turn,phase,"score");
    if (phase === "hero") add(round,turn,phase,"phase-end");
    if (phase === "movement" && turn === "A") {
      if (aos) add(round,turn,phase,"aos-run-roll","run",a.id);
      add(round,turn,phase,aos ? "aos-run-forfeit" : "tactical","spent",a.id);
    }
    add(round,turn,phase,"phase-end",phase === (aos ? "hero" : "command") ? "normal" : "unknown");
  }
  return seal({format:"coach-replay",version:2,movementVersion:1,recordingId:"vtt-12345678",game,frames,winner:"draw",
    rulesVersion:aos ? "aos-4e-autonomous-practice-15" : "40k-11e-autonomous-practice-1",
    domainVersion:aos ? "aos-4e-practice-9" : "40k-11e-practice-4",source:"simulation",mission:"Practice",
    sides:{A:{faction:aos ? "Orruk Warclans" : "Necrons"},B:{faction:aos ? "Soulblight Gravelords" : "Orks"}},
    board:{width:60,height:44,units:"in",origin:"upper-left",terrain:[
      {x:12,y:12,w:1,h:6,name:"Wall",kind:"impassable"},{x:13,y:20,w:2,h:2,name:"<tree>",kind:"decorative"}]}});
}
for (const game of ["40k","aos"]) {
  test(game+" · v2 retains distinct profile, unknown, zero and spent budgets at every cutoff", () => {
    const data = fixture(game), g = I.convert(data);
    assert.deepEqual(I.convert(JSON.stringify(data)),g);
    const restored = R.restore(R.exportText(g)).record;
    assert.deepEqual(restored,g);
    assert.deepEqual(g.spatial.terrain.map(t=>t.kind),["impassable","decorative"]);
    assert.match(M.inspect(restored,0,"uB").reason,/No placement/);
    for (const [i,f] of data.frames.entries()) for (const m of f.movement) {
      const snapshot = M.inspect(restored,i,m.unitId);
      assert.deepEqual(snapshot.movement,m);
      const html = I.details(restored,i,m.unitId,snapshot);
      assert.match(html,/data-vtt-terrain.*&lt;tree&gt; · decorative/);
      assert.ok(html.includes(m.profileRef));
      assert.ok(html.includes(m.allowance===null ? "budget unknown" : "budget "+m.allowance+"″ ("+m.basis+")"));
    }
  });

  test(game+" · v2 rejects stale and incompatible references even with a fresh checksum", () => {
    const data = fixture(game);
    const active = data.frames.findIndex(f => f.movement[0].basis==="normal");
    const spent = data.frames.findIndex(f => f.movement[0].basis==="spent");
    for (const edit of [
      d => d.version=1, d => d.movementVersion=2, d => d.rulesVersion+="-new",
      d => d.board.terrain[0].kind="unreviewed", d => delete d.board.terrain[0].kind,
      d => d.frames[0].movement[0].allowance=0, d => delete d.frames[1].movement,
      d => d.frames[1].movement.pop(), d => d.frames[1].movement[0].unitId="uB",
      d => d.frames[active].movement[0].sourceFrame="f"+(active+1),
      d => d.frames[active].movement[0].profileRef="move-deadbeef",
      d => Object.assign(d.frames[active].movement[0],{base:8,allowance:8,profileRef:"move-"+checksum([game,"uA",8])}),
      d => d.frames[active].movement[0].allowance+=1,
      d => d.frames[active].movement[0].privateNote="excluded",
      d => Object.assign(d.frames[active].movement[1],{basis:"normal",allowance:0}),
      d => Object.assign(d.frames[active-1].movement[0],{basis:"normal",allowance:6}),
      d => Object.assign(d.frames[spent].movement[0],{basis:"normal",allowance:6}),
      d => Object.assign(d.frames[active].movement[0],{basis:"run",allowance:9})
    ]) {
      const invalid = structuredClone(data);
      edit(invalid);
      assert.throws(() => I.convert(seal(invalid)),undefined,String(edit));
    }
  });
}
test("AoS · a Run roll updates only the current unit after the second Hero close", () => {
  const data = fixture("aos"), g = I.convert(data);
  const step = data.frames.findIndex(f => f.kind==="aos-run-roll");
  assert.equal(M.inspect(g,step,"uA").movement.allowance,9);
  assert.equal(M.inspect(g,step,"uB").movement.allowance,null);
  const bad = structuredClone(data);
  bad.frames[step].movement[0].allowance=13;
  assert.throws(() => I.convert(seal(bad)),/Run/);
  g.events[step-1].movement[0].sourceFrame="f"+(step+2);
  assert.match(M.inspect(g,step,"uA").reason,/Unresolved/);
  Object.defineProperty(g.events,step-1,{get(){throw new Error("Future frame read");}});
  assert.equal(M.inspect(g,step-1,"uA").movement.allowance,6);
  assert.equal(M.inspect(g,step-2,"uA").movement.allowance,null);
});
