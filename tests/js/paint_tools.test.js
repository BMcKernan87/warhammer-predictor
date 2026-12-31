// Paint tools: recipes and their fixes, photo color, buying advice, the preview figure and batches, alone and in the real page.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const W = "../../web/", M = require(W + "paint_mix.js"), P = require(W + "paint.js"), L = require(W + "paint_log.js"), Photo = require(W + "paint_photo.js"), R = require(W + "paint_recipes.js"), Buy = require(W + "paint_buy.js"), F = require(W + "paint_figure.js"), B = require(W + "paint_batch.js");
const {open} = require("./fixtures/page.js"), ALL = {sets: ["base", "vince", "contrast"], added: []};
const mem = () => { const m = {}; return {getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; }}; }, lab = h => M.toLab(M.toLinear(h));

test("a fix moves the mix the right way", () => {
  let found = 0;
  for (const hex of ["#ed3814", "#3daf44", "#bcbb7e", "#7658a5", "#3877bf"]) { const list = M.recipe(hex).parts, was = lab(M.estimate(list, hex).hex);
    for (const [why, ok] of [["dark", (a, b) => b[0] > a[0]], ["light", (a, b) => b[0] < a[0]], ["dull", (a, b) => Math.hypot(b[1], b[2]) > Math.hypot(a[1], a[2])], ["vivid", (a, b) => Math.hypot(b[1], b[2]) < Math.hypot(a[1], a[2])]]) {
      const fix = M.fix(list, why); if (!fix) continue; found++; const next = R.apply(list, fix);
      assert.ok(ok(was, lab(M.estimate(next, hex).hex)), `${hex} ${why}: ${fix.name}`); }
    assert.ok(M.fix(list, "dark") && M.fix(list, "light"), hex); }
  assert.ok(found > 12); assert.equal(M.fix(M.recipe("#ed3814").parts, "worked"), null);
  const one = [{name: "A", from: "x", hex: "#ff0000", parts: 1}]; assert.deepEqual(R.change(one, 0, -1), one, "the last paint stays"); assert.equal(R.amount(.5), "half a part");
});

test("the log cleans, saves and merges between devices", async () => {
  const good = {name: "Skin", hex: "#5f8f3a", parts: [{name: "Green", from: "Base Set", hex: "#0d6b25", parts: 2}]};
  assert.equal(L.clean(null), null); assert.equal(L.clean({...good, id: "paintlog-recipe-1", type: "recipe", parts: []}), null); assert.equal(L.clean({...good, id: "bad id", type: "recipe"}), null);
  const docs = {"att-1": {id: "att-1"}, "paint-x": {id: "paint-x"}}, col = {doc: k => ({set: async v => { docs[k] = JSON.parse(JSON.stringify(v)); }}), get: async () => ({docs: Object.keys(docs).map(id => ({id, data: () => docs[id]}))})};
  const db = {collection: path => { assert.equal(path, "data/users/u"); return col; }}, user = {id: async () => "u"}; let t = 1000;
  const phoneStore = mem(), phone = L.create(phoneStore, () => t), desk = L.create(mem(), () => t), r = phone.add("recipe", good), b = phone.add("batch", {name: "Boyz", count: 10, steps: [{name: "Prime", done: 99}]});
  assert.equal(b.steps[0].done, 10, "no more done than there are models"); assert.equal(phone.add("recipe", {name: "x"}), null);
  await phone.connect(db, user); await desk.connect(db, user); assert.equal(desk.list("recipe")[0].name, "Skin"); assert.deepEqual(docs["paint-x"], {id: "paint-x"});
  t = 2000; desk.update(r.id, {result: "worked"}); desk.remove(b.id); await new Promise(ok => setTimeout(ok, 5));
  const again = L.create(phoneStore, () => t); await again.connect(db, user); assert.equal(again.get(r.id).result, "worked"); assert.equal(again.list("batch").length, 0); assert.equal(docs[b.id].steps, undefined, "a removed item keeps no content");
});

test("photo colors: an even spot, and light corrected from a white", () => {
  const w = 20, data = new Uint8ClampedArray(w * w * 4); for (let i = 0; i < w * w; i++) data.set(i % w < 10 ? [200, 160, 100, 255] : [100, 40, 20, 255], i * 4);
  const s = Photo.sample(data, w, w, 4, 10); assert.equal(Photo.toHex(s), "#c8a064"); assert.equal(Photo.toHex(Photo.sample(data, w, w, 0, 0)), "#c8a064", "the edge is safe");
  const gain = Photo.whiteGain(s), [r, g, b] = Photo.toHex(Photo.correct(s, gain)).match(/\w\w/g); assert.ok(r === g && g === b && parseInt(r, 16) > 235, "the white spot turns neutral");
  assert.equal(Photo.whiteGain([.01, .01, .01]), null); assert.equal(Photo.whiteGain(null), null);
});

test("buying advice favors a paint that fills a gap over one like those owned", async () => {
  const goals = Buy.targets(P.HUES, P.shades); assert.equal(goals.length, 60);
  const lilac = {name: "Lilac", brand: "X", hex: "#c3b4d2", kind: "paint"}, red = {name: "Another Red", brand: "X", hex: "#c51518", kind: "paint"};
  const best = await Buy.rank(goals, [red, lilac], ALL); assert.equal(best[0].name, "Lilac"); assert.match(best[0].helped[0].name, /violet/i); assert.ok(!best.some(p => p.name === "Another Red"));
  assert.ok(!(await Buy.rank(goals, [lilac], {...ALL, added: [lilac]})).length, "a paint already owned adds nothing");
});

test("figures start from the scheme and every area can be painted", () => {
  for (const [f, x] of Object.entries(F.FIGURES)) { const c = F.start(f, P.harmony("green", "triangle")), html = F.svg(f, c, P.shades);
    assert.equal(c[F.areasOf(f)[0].id], P.HUES.find(h => h.id === "green").hex); assert.ok(Object.values(F.start(f, P.harmony("red", "opposite"))).every(h => /^#/.test(h)), "two-color schemes fill every area");
    for (const a of Object.keys(x.areas)) assert.ok(html.includes(`data-fig-area="${a}"`), a); assert.ok(x.art.every(([a]) => a === "-" || x.areas[a]), f); assert.ok(!/NaN|undefined/.test(html)); }
});

test("batch progress and timers", () => {
  const b = {count: 4, steps: [{name: "Prime", done: 4, until: 5000}, {name: "Base", done: 1, until: 0}]};
  assert.equal(B.progress(b), 63); assert.equal(B.next(b, 1000).text, "Prime is drying. Next: Base, 3 models to go."); assert.equal(B.next(b, 6000).wet, false);
  assert.equal(B.next({count: 1, steps: [{name: "a", done: 1, until: 0}]}, 0).done, true); assert.equal(B.clock(61000), "1:01"); assert.equal(B.clock(3661000), "1:01:01");
});

test("the page: tabs, saving a recipe, fixing it and reusing it", async () => {
  const p = await open({hash: "#paint"}), tab = id => p.q(`[data-paint-tab="${id}"]`).click(), key = "red|Citadel|Highlight";
  assert.equal(p.q("#paint-p-recipes").hidden, true); p.q(`[data-paint-mix="${key}"]`).click(); p.q("[data-paint-save]").click(); assert.equal(p.q("[data-paint-save]").disabled, true);
  tab("recipes"); assert.equal(p.q("#paint-p-colors").hidden, true); assert.equal(p.q("#paint-p-recipes").hidden, false); assert.match(p.q(".paint-recipe").textContent, /Wild Rider Red/);
  p.q('[data-r-result="dark"]').click(); assert.match(p.q(".paint-fix").textContent, /Try adding/); const was = p.d.querySelectorAll(".paint-parts li").length; p.q("[data-r-fix]").click();
  assert.equal(p.q(".paint-fix"), null); assert.ok(p.d.querySelectorAll(".paint-parts li").length >= was);
  const note = p.q("[data-r-note]"); note.value = "Two <b>coats</b>"; note.dispatchEvent(new p.w.Event("focusout", {bubbles: true}));
  p.q('[data-r-result="worked"]').click(); assert.equal(p.d.activeElement.dataset.rResult, "worked", "focus stays on the pressed button"); assert.equal(p.q("[data-r-note]").value, "Two <b>coats</b>");
  tab("colors"); p.q("[data-paint-close]").click(); p.q(`[data-paint-mix="${key}"]`).click(); assert.match(p.q(".paint-mix .paint-tested").textContent, /Your recipe · worked.*Two <b>coats<\/b>/s);
  tab("recipes"); p.q("[data-r-remove]").click(); assert.ok(p.q(".paint-recipe"), "one tap does not delete"); p.q("[data-r-remove]").click(); assert.match(p.q("#paint-p-recipes").textContent, /No recipes yet/);
  p.q('[data-paint-tab="recipes"]').dispatchEvent(new p.w.KeyboardEvent("keydown", {key: "ArrowRight", bubbles: true})); assert.equal(p.q("#paint-p-preview").hidden, false);
  assert.deepEqual(p.errors, []);
});

test("the page: preview, batches and buying", async () => {
  const p = await open({hash: "#paint"}), send = (q, type) => p.q(q).dispatchEvent(new p.w.Event(type, {bubbles: true, cancelable: true}));
  const armor = () => p.q(".paint-fig").getAttribute("style").match(/--armor-m:(#\w+)/)[1], first = armor(); p.q('button[data-paint-pick="blue"]').click(); assert.notEqual(armor(), first, "it follows the scheme");
  p.q('[data-fig-pick="armor"]').click(); p.q('[data-fig-color="#c2932f"]').click(); assert.equal(armor(), "#c2932f"); p.q('button[data-paint-pick="red"]').click(); assert.equal(armor(), "#c2932f", "a chosen color stays");
  p.q('[data-fig-mix="armor"]').click(); assert.match(p.q("#paint-p-preview .paint-mix").textContent, /Mix for armor/); p.q("[data-fig-reset]").click(); assert.equal(armor(), "#c01f2b"); p.q('[data-fig="brute"]').click(); assert.equal(p.q(".paint-fig").getAttribute("aria-label"), "Brute in your colors");
  p.q("#paint-b-name").value = "Hobgrot <i>Slittaz</i>"; p.q("#paint-b-count").value = "3"; p.q("#paint-b-steps").value = "Prime\n\nPaint"; send(".paint-new", "submit");
  assert.match(p.q(".paint-batch h3").textContent, /Hobgrot <i>Slittaz<\/i> · 3/); assert.equal(p.d.querySelectorAll(".paint-steps li").length, 2);
  p.q("[data-b-all]").click(); assert.match(p.q(".paint-next").textContent, /50% painted\. Next: Paint, 3 models/); p.q("[data-b-start]").click(); assert.match(p.q(".paint-next").textContent, /Prime is drying/); assert.match(p.q("[data-until]").textContent, /^(30:00|29:59)$/); p.q("[data-b-stop]").click();
  p.q("[data-buy]").click(); for (let i = 0; i < 200 && !/Best of|None of/.test(p.q("#paint-buy-msg").textContent); i++) await p.wait(50);
  assert.match(p.q("#paint-buy-msg").textContent, /Best of \d+ Pro Acryl paints/); assert.equal(p.d.querySelectorAll(".paint-buys li").length, 5); assert.ok(p.d.querySelectorAll("#paint-buy-range option").length > 40);
  p.q(".paint-buys [data-paint-add]").click(); assert.match(p.q("#paint-buy-msg").textContent, /Your paints changed/); assert.equal(p.q(".paint-buys [data-paint-add]").disabled, true);
  assert.deepEqual(p.errors, []);
});
