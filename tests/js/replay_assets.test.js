"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const web = name => require("node:fs").readFileSync(__dirname + "/../../web/" + name,"utf8");
const tick = () => new Promise(resolve => setImmediate(resolve));
function setup(t) {
  const dom = new JSDOM('<input value="notes"><div></div>',{runScripts:"outside-only"});
  t.after(() => dom.window.close());
  const w = dom.window;
  w.eval(web("replay_assets.js"));
  return {w, assets:w.WHReplayAssets, host:w.document.querySelector("div"),
    script: () => w.document.head.lastElementChild};
}
test("Practice keeps core maps, never eagerly requests optional trial views or frame scripts", () => {
  const html = web("index.html");
  assert.doesNotMatch(html,/src="game_(?:frame_|screen_view|reach_view|loss_view|overlays|reply_view|pressure_view)/);
  for (const file of ["game_stepper","game_model_view","replay_assets","game_move_view"])
    assert.ok(html.includes('src="' + file + '.js"'));
});
test("Retry a missing view without losing notes. Ignore a stale render on switching trials", async t => {
  const {assets,host,w,script} = setup(t);
  let renders = 0;
  assets.trial("reach",host,()=>renders++);
  script().onerror();
  await tick();
  host.querySelector("button").click();
  assert.equal(script().src,"game_reach_view.js");
  w.eval(web(script().src));
  script().onload();
  await tick();
  assert.equal(renders,1);
  assert.equal(w.document.querySelector("input").value,"notes");
  assets.trial("loss",host,()=>renders++);
  host.replaceChildren();
  w.eval(web(script().src));
  script().onload();
  await tick();
  assert.equal(renders,1);
});
test("Concurrent frame mounts share dependencies and release only the active session", async t => {
  const {assets,host,script,w} = setup(t);
  const session = assets.frames();
  const first = session.mount(host,{});
  first();
  let mounts = 0, releases = 0;
  const cleanup = session.mount(host,{});
  for (const name of ["match","motion","identity","media","scan","queue","review"]) {
    assert.equal(script().src, "game_frame_" + name + ".js");
    w.eval(web(script().src));
    if (name === "review") w.WHGameFrameReview = {session:()=>({
      mount() { mounts++; return () => releases++; }, clear() {}
    })};
    script().onload();
    await tick();
  }
  assert.equal(w.document.scripts.length,7);
  assert.equal(mounts,1);
  cleanup();
  session.clear();
  assert.equal(releases,1);
});
