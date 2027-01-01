// Armies: every faction has sound color schemes, and the tab ties them to owned paints and the preview figure.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const W = "../../web/", D = require(W + "paint_armies_data.js"), A = require(W + "paint_armies.js"), F = require(W + "paint_figure.js"), P = require(W + "paint.js"), M = require(W + "paint_mix.js");
const {open} = require("./fixtures/page.js"), CAT = require(W + "paint_catalog.json"), ALL = {sets: ["base", "vince", "contrast"], added: []};

test("every faction has several complete schemes, including one from the lore where one is known", () => {
  assert.equal(Object.keys(D.armies["40k"]).length, 24); assert.equal(Object.keys(D.armies.aos).length, 27);
  for (const [g, list] of Object.entries(D.armies)) for (const [name, a] of Object.entries(list)) {
    assert.ok(a.schemes.length >= 3, name); assert.equal(a.schemes.some(s => s.lore), !["Chaos Knights", "Genestealer Cults"].includes(name), name); assert.ok(F.FIGURES[a.figure], name);
    assert.equal(new Set(a.schemes.map(s => s.name)).size, a.schemes.length, name);
    for (const s of a.schemes) { assert.ok(s.why && s.colors.length >= 3, `${g} ${name} ${s.name}`); assert.equal(new Set(s.colors.map(c => c.area)).size, s.colors.length, s.name);
      for (const c of s.colors) assert.match(c.hex, /^#[0-9a-f]{6}$/); assert.ok(!/know thy enemy/i.test(s.why + s.name)); }
  }
  assert.deepEqual(D.armies["40k"].Orks.schemes.slice(0, 6).map(s => s.name), ["Goffs", "Evil Sunz", "Bad Moons", "Deathskulls", "Snakebites", "Blood Axes"]);
});

test("each scheme covers a figure, with its main color in the largest area", () => {
  for (const list of Object.values(D.armies)) for (const a of Object.values(list)) for (const s of a.schemes) {
    const start = F.start(a.figure, P.harmony("red", "triangle")), c = A.toFigure(a.figure, s, start);
    assert.deepEqual(Object.keys(c).sort(), Object.keys(start).sort(), s.name); for (const h of Object.values(c)) assert.match(h, /^#[0-9a-f]{6}$/, s.name);
  }
  const ork = D.armies["40k"].Orks.schemes[1], c = A.toFigure("brute", ork, F.start("brute", P.harmony("red", "triangle")));
  assert.equal(c.skin, D.COLORS.orkgreen[1]); assert.equal(c.armor, D.COLORS.brightred[1]);
});

test("the metallics named are real ones, and are never given as a mix", () => {
  const metal = new Set(CAT.paints.filter(p => CAT.ranges[p[3]][1] === "metal").map(p => CAT.ranges[p[3]][0] + "|" + p[0]));
  assert.deepEqual(Object.keys(A.METALS).sort(), Object.entries(D.COLORS).filter(([, c]) => c[2]).map(([k]) => k).sort());
  for (const [k, [gw, pa]] of Object.entries(A.METALS)) { assert.ok(metal.has("Citadel|" + gw), gw); assert.ok(metal.has("Pro Acryl|" + pa), pa);
    const c = {key: k, hex: D.COLORS[k][1], metal: true}; assert.match(A.plan(c, ALL).text, /^Needs a metallic/); assert.match(A.plan(c, {...ALL, added: [{brand: "Citadel", name: gw, hex: "#888888", kind: "metal"}]}).text, /which you own/); }
  const red = A.plan({key: "red", hex: D.COLORS.red[1]}, ALL); assert.equal(red.have, true); assert.equal(A.plan({key: "red", hex: D.COLORS.red[1]}, {sets: [], added: []}).have, false);
  assert.ok(!metal.has("Citadel|Steel Legion Drab"));
});

test("the page: pick an army, see its paints, mix one, try it on, and follow the game switch", async () => {
  const p = await open({hash: "#paint"}), box = "#paint-p-armies"; p.q('[data-paint-tab="armies"]').click();
  const names = () => [...p.d.querySelectorAll(box + " article h3")].map(h => h.textContent); assert.equal(names()[0], "Goffs");
  p.q('[data-a-open="Evil Sunz"]').click(); assert.equal(p.q(".paint-army.is-open h3").textContent, "Evil Sunz"); assert.equal(p.d.querySelectorAll(".paint-plan li").length, 4);
  p.q('[data-a-mix="1"]').click(); assert.match(p.q(box + " .paint-mix").textContent, /Evil Sunz: armor/); p.q(box + " [data-paint-save]").click(); assert.equal(p.w.JSON.parse(p.w.localStorage.getItem("wh-paint-log-v1")) && p.d.querySelectorAll(".paint-recipe h3")[0].textContent, "Evil Sunz: Armor");
  p.q('[data-a-try="Evil Sunz"]').click(); assert.equal(p.q("#paint-p-preview").hidden, false); assert.equal(p.q(".paint-fig").getAttribute("aria-label"), "Brute in your colors"); assert.match(p.q(".paint-areas").textContent, /Evil Sunz: armor/);
  p.change("#paint-army", "Necrons"); assert.equal(names()[0], "Sautekh Dynasty");
  await p.run('setGame("aos")'); await p.wait(20); assert.equal(names()[0], "Classic Ironjawz"); assert.match(p.q("#paint-army").textContent, /Khazalite Holds \(with Fyreslayers\)/);
  await p.run('setGame("40k")'); await p.wait(20); assert.equal(names()[0], "Sautekh Dynasty", "the last army is remembered"); assert.deepEqual(p.errors, []);
});
