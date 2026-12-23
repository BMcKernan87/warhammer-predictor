// Choosing which transcript files to import (web/game_import.js). File names only.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const G = require("../../web/game_import.js");
const f = (name, size = 100000) => ({name, size});

test("held-out, non-game, empty, repeated, War Room and already-imported files are skipped", () => {
  const r = G.plan([
    f("Black Templars vs World Eaters Competitive Battle Report - MNHrnypcEfM.md"),
    f("Black Templars vs World Eaters Competitive Battle Report (War Room) - WcLCUxVXBcs.md"),
    f("Drukhari vs Chaos Daemons Competitive Battle Report (War Room) - Jq9LVGvumSQ.md"),
    f("Codex Adeptus Custodes vs Codex Orks Battle Report - w92mZKpJgok (1).md"),
    f("Codex Adeptus Custodes vs Codex Orks Battle Report - w92mZKpJgok.md", 99000),
    f("Scouting report - Death Guard - 1GEMdzhU8tc.md"),
    f("Grey Knights vs Salamanders Competitive Battle Report (War Room) - C82uP7U2sZ8.md", 638),
    f("Necrons vs Night Lords _ Warhammer 40K Battle Report - 9FysrCdSrv0.md"),
    f("Chaos Space Marines vs Imperial Knights - 11th Edition Warhammer 40k Battle Report - 5-8gHq90Mx0.md")
  ], [{source: "file: Chaos Space Marines vs Imperial Knights - 11th Edition Warhammer 40k Battle Report - 5-8gHq90Mx0.md"}]);
  const by = Object.fromEntries(r.map(x => [x.name.match(/- ([\w-]{11})/)[1], x.skip]));
  assert.equal(by.MNHrnypcEfM, "");
  assert.match(by.WcLCUxVXBcs, /War Room/);
  assert.equal(by.Jq9LVGvumSQ, "", "a War Room video with no other copy is imported");
  assert.equal(by["w92mZKpJgok"] === "" || by["w92mZKpJgok"] === "another copy of the same video", true);
  assert.equal(r.filter(x => /w92mZKpJgok/.test(x.name) && !x.skip).length, 1);
  assert.match(by["1GEMdzhU8tc"], /not a battle report/);
  assert.match(by.C82uP7U2sZ8, /too short/);
  assert.match(by["9FysrCdSrv0"], /blind evaluation/);
  assert.match(by["5-8gHq90Mx0"], /already imported/);
  assert.equal(G.HELD_OUT.size, 23);
});

test("batch preview lets ambiguous names through but enforces exclusions and retries only failures", async t => {
  const {JSDOM}=require("jsdom"), fs=require("node:fs");
  const {window:w}=new JSDOM('<input type="file" id="gx-file"><button id="gx-go"></button><div id="out"></div>',{runScripts:"outside-only"});
  t.after(()=>w.close());
  const $=s=>w.document.querySelector(s);
  Object.assign(w,{$,TextEncoder,esc:String,WHGameImport:G,WHGameRecord:require("../../web/game_record.js")});
  Object.defineProperty(w.crypto,"subtle",{value:require("node:crypto").webcrypto.subtle});
  w.eval(fs.readFileSync(require.resolve("../../web/app2.js"),"utf8")+"\nwindow.batch=runMany;");
  const files=["A vs B.txt","A v B.md","A versus B.txt","Ambiguous title.txt","A v B - 9FysrCdSrv0.md"].map((name,i)=>
    ({...f(name),text:async()=>String(i===2?1:i).repeat(5000)}));
  let calls=0;
  const sample={json:async prompt=>{
    if (++calls && prompt.endsWith("33333") && calls<=3) throw Error("temporarily unavailable");
    return {game:"40k",armies:{A:{faction:"A"},B:{faction:"B"}}};
  }};
  w.batch(sample,{doc:()=>({set:async()=>{}})},files,262144,$("#gx-go"),$("#out"));
  const picks=[...w.document.querySelectorAll("[data-gx-choose]")];
  assert.equal(picks.filter(x=>x.checked).length,3);
  assert.equal(calls,0);
  picks.forEach(x=>x.checked=true);
  assert.equal(picks.filter(x=>x.disabled).length,1);
  await $("#gx-start").onclick();
  assert.match($("[role=status]").textContent,/New 2 · Unchanged 1 · Skipped 1 · Failed 1/);
  const old=calls;
  await $("#gx-retry").onclick();
  assert.equal(calls,old+1);
  assert.match($("[role=status]").textContent,/New 3 · Unchanged 1 · Skipped 1 · Failed 0/);
});
