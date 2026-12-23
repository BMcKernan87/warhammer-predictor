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
  assert.match(by["1GEMdzhU8tc"], /may not be a battle report/);
  assert.match(by.C82uP7U2sZ8, /too short/);
  assert.match(by["9FysrCdSrv0"], /blind evaluation/);
  assert.match(by["5-8gHq90Mx0"], /already imported/);
  assert.equal(G.HELD_OUT.size, 23);
});
