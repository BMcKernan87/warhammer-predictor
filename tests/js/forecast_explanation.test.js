"use strict";
const {test} = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const html = fs.readFileSync(path.resolve(__dirname, "../../web/index.html"), "utf8");
const ctx = vm.createContext({esc: String, pct: x => Math.round(x * 100) + "%"});
function load(fn) {
  const start = html.indexOf("function " + fn + "(");
  assert.ok(start >= 0);
  vm.runInContext(html.slice(start, html.indexOf("\n}", start) + 2), ctx);
}
test("forecast bands distinguish winner accuracy from calibration and leave empty bins open", () => {
  load("calibrationRows");
  const row = b => ctx.calibrationRows("German", [{band: "0.70-1.00", ...b}]);
  assert.match(row({n: 100, mean_pred: .9, accuracy: .6}), /30.0 pts overconfident/);
  assert.match(row({n: 10, accuracy: .8}), /Mean unavailable · small sample/);
  assert.match(row({n: 0, accuracy: null}), /No observation/);
  assert.match(ctx.calibrationRows("World"), /Calibration unknown/);
  assert.doesNotMatch(html, /percentages are well calibrated/);
});

test("world history, draw and skill reconcile separately from the local model", () => {
  load("predict"); load("explainForecast");
  ctx.D = require("../../web/data.json");
  const s = {fa: "Orks", fb: "Necrons"};
  const local = d => ctx.predict({faction_diff: -.7, detachment_diff: d});
  const r = local(1), draw = r.p.draw;
  const world = {a:{name:s.fa,wr:.52,games:140},b:{name:s.fb,wr:.47,games:112},pf:.55,h:{games:30,wr:.65},
    p0:.6,sk:{la:"strong",lb:"typical"},A:.7*(1-draw),B:.3*(1-draw),draw};
  const render = (r, w) => ctx.explainForecast(s, r, w, ctx.D.meta, "40k");
  const selected = render(r, world).split("<details>")[0];
  assert.match(selected, /Worldwide faction history.*140 games.*112 games.*55.0%.*60.0%.*strong vs typical.*70.0%/);
  assert.ok(selected.includes((100*world.A).toFixed(1) + "%"));
  assert.equal(selected, render(local(-1), world).split("<details>")[0]);
  assert.doesNotMatch(selected, /After detachment choices/);
  assert.match(render(r, null), /German army model.*2026-11-28.*After detachment choices/);
  assert.ok(Math.abs(r.stages.at(-1).p * (1 - draw) - r.p.A) < 1e-10);
});
