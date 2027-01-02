// Paint: the color triangle on the painter's wheel, alone and in the real page.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const P = require("../../web/paint.js"), {open} = require("./fixtures/page.js");
const ids = id => P.triad(id).map(h => h.id);

test("the triangles are the ones taught in art", () => {
  assert.deepEqual(ids("red"), ["red", "blue", "yellow"]);
  assert.deepEqual(ids("orange"), ["orange", "violet", "green"]);
  assert.deepEqual(ids("yellow-orange"), ["yellow-orange", "red-violet", "blue-green"]);
  assert.deepEqual(ids("red-orange"), ["red-orange", "blue-violet", "yellow-green"]);
  assert.equal(P.triad("beige"), null); assert.equal(P.triad(null), null);
});

test("every corner of a triangle gives the same triangle", () => {
  assert.equal(new Set(P.HUES.map(h => h.id)).size, 12);
  for (const h of P.HUES) for (const other of ids(h.id)) assert.deepEqual(ids(other).sort(), ids(h.id).sort());
});

const hue = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const [x, y, z] = [(.4124 * r + .3576 * g + .1805 * b) / .9505, .2126 * r + .7152 * g + .0722 * b, (.0193 * r + .1192 * g + .9505 * b) / 1.089].map(v => v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return Math.atan2(200 * (y - z), 500 * (x - y)) * 180 / Math.PI;
};
test("every color has a Citadel and a Pro Acryl paint, and one that is off in hue says so", () => {
  assert.deepEqual(Object.keys(P.PAINTS), P.HUES.map(h => h.id));
  for (const h of P.HUES) {
    const two = P.paints(h.id);
    assert.deepEqual(two.map(p => p.brand), ["Citadel", "Pro Acryl"]);
    assert.match(two[0].code, /^(Base|Layer)$/); assert.match(two[1].code, /^(\d{3}|S\d\d)$/);
    for (const p of two) {
      const off = ((hue(p.hex) - hue(h.hex) + 540) % 360) - 180;
      assert.equal(!!p.leans, Math.abs(off) > 12, `${h.id}: ${p.name} is ${off.toFixed(0)} degrees off`);
      assert.ok(Math.abs(off) < 25, p.name);
      // Round the CIELAB circle red is about 30, green 145 and blue 280 degrees.
      if (p.leans) assert.equal(p.leans, {"red-violet": "redder", violet: "redder", "blue-green": off < 0 ? "greener" : "bluer"}[h.id], p.name);
    }
  }
  const names = Object.values(P.PAINTS).flat().map(p => p[0]); assert.equal(new Set(names).size, 24);
});

test("each brand's set runs from dark to light, and a step that shifts in hue says so", () => {
  assert.deepEqual(Object.keys(P.STEPS), P.HUES.map(h => h.id));
  const seen = {};
  for (const h of P.HUES) for (const s of P.sets(h.id)) {
    const at = `${h.id}, ${s.brand}`, [dark, main, light] = s.paints;
    assert.deepEqual(s.paints.map(p => p.role), ["Shadow", "Main", "Highlight"]);
    assert.ok(P.lightness(dark.hex) < P.lightness(main.hex) && P.lightness(main.hex) < P.lightness(light.hex), at);
    for (const p of s.paints) {
      assert.match(p.code, s.brand === "Citadel" ? /^(Base|Layer)$/ : /^(\d{3}|S\d\d)$/, at);
      // The same paint has the same number and swatch wherever it appears.
      const k = s.brand + p.name, v = p.code + p.hex; assert.equal(seen[k] ??= v, v, k);
    }
    for (const p of [dark, light]) {
      const off = ((hue(p.hex) - hue(main.hex) + 540) % 360) - 180;
      assert.equal(!!p.leans, Math.abs(off) > 25, `${at}: ${p.name} is ${off.toFixed(1)} degrees off`);
    }
  }
});

test("schemes and facts follow the traditional wheel", () => {
  const set = (id, scheme) => P.harmony(id, scheme).map(h => h.id);
  assert.deepEqual(P.SCHEMES.map(s => s.id), ["mono", "neighbors", "opposite", "split", "triangle", "square"]);
  assert.deepEqual(P.SCHEMES.map(s => s.term), ["Monochromatic", "Analogous", "Complementary", "Split-complementary", "Triad", "Tetradic"]);
  for (const h of P.HUES) { const [main, deep, pale] = P.harmony(h.id, "mono"); assert.equal(main.hex, h.hex); assert.ok(P.lightness(deep.hex) < P.lightness(h.hex) && P.lightness(h.hex) < P.lightness(pale.hex), h.id); }
  for (const [a, b] of [["red", "green"], ["blue", "orange"], ["yellow", "violet"]]) { assert.deepEqual(set(a, "opposite"), [a, b]); assert.deepEqual(set(b, "opposite"), [b, a]); }
  assert.deepEqual(set("red", "split"), ["red", "blue-green", "yellow-green"]);
  assert.deepEqual(set("red", "neighbors"), ["red", "red-violet", "red-orange"]);
  assert.deepEqual(set("red", "square"), ["red", "blue-violet", "green", "yellow-orange"]);
  assert.equal(P.harmony("red", "nope"), null);
  assert.equal(P.facts("blue").kind, "Primary"); assert.equal(P.facts("blue").from, null);
  assert.deepEqual(P.facts("green").from, ["Blue", "Yellow"]); assert.deepEqual(P.facts("blue-green").from, ["Blue", "Green"]);
  assert.equal(P.facts("orange").warm, true); assert.equal(P.facts("blue").warm, false);
  assert.equal(P.lightness("#ffffff"), 100); assert.equal(P.lightness("#000000"), 0);
  for (const h of P.HUES) { const L = P.shades(h.hex).map(x => P.lightness(x.hex)); assert.deepEqual(L, [...L].sort((a, b) => a - b), h.id); assert.equal(P.shades(h.hex)[2].hex, h.hex); }
});

test("the page: pick by button or wheel, and the choice is remembered", async () => {
  const p = await open({hash: "#paint"}), names = () => [...p.d.querySelectorAll(".paint-chip > div > b")].map(b => b.textContent);
  assert.equal(p.q("#v-paint").hidden, false);
  assert.deepEqual(names(), ["Red", "Blue", "Yellow"]);
  p.q('button[data-paint-pick="green"]').click();
  assert.deepEqual(names(), ["Green", "Orange", "Violet"]);
  assert.deepEqual([...p.d.querySelectorAll('.paint-picks [aria-pressed="true"]')].map(b => b.dataset.paintPick), ["green"]);
  assert.deepEqual([...p.d.querySelectorAll(".paint-main .paint-names b")].map(b => b.textContent), ["Caliban Green", "Warpstone Glow", "Moot Green", "Green", "Bright Green", "Bright Yellow Green"]);
  assert.equal(p.q(".paint-tri").getAttribute("points").split(" ").length, 6);
  p.q('path[data-paint-pick="blue"]').dispatchEvent(new p.w.MouseEvent("click", {bubbles: true}));
  assert.deepEqual(names(), ["Blue", "Yellow", "Red"]);
  assert.equal(p.w.localStorage.getItem(P.KEY), "blue");
  p.q('[data-paint-scheme="square"]').click();
  assert.equal(names().length, 4); assert.equal(p.w.localStorage.getItem(P.SCHEME_KEY), "square");
  assert.match(p.q(".paint-facts").textContent, /About blue.*Primary/s);
  p.q('.paint-facts [data-paint-pick="orange"]').click();
  assert.equal(names()[0], "Orange"); assert.equal(p.d.activeElement.dataset.paintPick, "orange");
  assert.deepEqual(p.errors, []);
  const again = await open({hash: "#paint", storage: {[P.KEY]: "violet"}});
  assert.equal(again.q(".paint-main b").textContent, "Violet");
  const bad = await open({hash: "#paint", storage: {[P.KEY]: "beige"}});
  assert.equal(bad.q(".paint-main b").textContent, "Red");
});

const M = require("../../web/paint_mix.js"), own = (...sets) => ({sets, added: []}), ALL = own("base", "vince", "contrast"), rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
test("mixing behaves like paint, not light", () => {
  const [r, g, b] = rgb(M.blend(["Blue", "Golden Yellow"], [1, 3])); assert.ok(g > r && g > b, "blue and yellow make green");
  const pink = rgb(M.blend(["Bold Pyrrole Red", "Bold Titanium White"], [1, 4])); assert.ok(pink[0] > 200 && pink[1] > 50, "red and white make pink");
  const grey = rgb(M.blend(["Coal Black", "Bold Titanium White"], [1, 1])); assert.ok(grey[0] < 90, "black overpowers white");
  assert.equal(M.lift("#cbcbcb"), "#ffffff");
  // Published CIEDE2000 check pair (Sharma et al., pair 1).
  assert.equal(M.difference([50, 2.6772, -79.7751], [50, 0, -82.7485]).toFixed(4), "2.0425");
});

test("the owned sets are the real ones, and recipes use nothing else", () => {
  assert.deepEqual(M.SETS.map(s => s.paints.length), [24, 6]); assert.equal(new Set(M.CONTRAST.map(c => c[0])).size, 61);
  const base = new Set(M.SETS[0].paints.map(p => p[0]));
  for (const h of P.HUES) for (const s of P.sets(h.id)) for (const p of s.paints) {
    const r = M.recipe(p.hex, ALL), only = M.recipe(p.hex, own("base"));
    assert.ok(r.parts.length <= 3 && r.difference < 16, `${p.name}: ${r.difference.toFixed(1)}`);
    assert.ok(only.parts.every(x => base.has(x.name)), p.name);
    const names = r.parts.map(x => x.name);
    if (["red", "red-orange", "orange"].includes(h.id)) assert.ok(!names.some(n => /Blue|Green$|^Green|Jade/.test(n)), `${p.name}: ${names}`);
  }
  assert.equal(M.recipe("#ff0000", own("contrast")), null); assert.equal(M.contrast("#ff0000", own("base")), null);
  assert.equal(M.ownedIn("Pro Acryl", "Royal Purple", ALL), "Vince Venturella set"); assert.equal(M.ownedIn("Pro Acryl", "Royal Purple", own("base")), "");
  assert.equal(M.ownedIn("Citadel", "Green", ALL), "");
});

test("the page: tapping a paint shows a mix, and the owned sets can be changed", async () => {
  const p = await open({hash: "#paint"}), key = "red|Citadel|Highlight", btn = () => p.q(`[data-paint-mix="${key}"]`), text = () => p.q(".paint-mix").textContent;
  btn().click();
  assert.equal(btn().getAttribute("aria-expanded"), "true"); assert.equal(p.d.activeElement.id, "paint-mix-h");
  assert.match(text(), /Make Wild Rider Red.*parts? .*Base Set.*Citadel Contrast.*estimates/s);
  p.q('[data-paint-own="contrast"]').click(); assert.doesNotMatch(text(), /Or use one coat/);
  assert.deepEqual(JSON.parse(p.w.localStorage.getItem(S.KEY)).sets.on, ["base", "vince"]);
  p.q('[data-paint-own="base"]').click(); p.q('[data-paint-own="vince"]').click(); assert.match(text(), /Nothing you own is near/);
  p.q('[data-paint-own="base"]').click();
  p.q('[data-paint-mix="red|Pro Acryl|Main"]').click(); assert.match(text(), /You already have it.*Pro Acryl Base Set/s); assert.equal(p.d.querySelectorAll(".paint-mix").length, 1);
  p.q("[data-paint-close]").click(); assert.equal(p.q(".paint-mix"), null); assert.equal(p.d.activeElement.dataset.paintMix, "red|Pro Acryl|Main");
  btn().click(); p.q('button[data-paint-pick="blue"]').click(); assert.equal(p.q(".paint-mix"), null);
  assert.deepEqual(p.errors, []);
});

const S = require("../../web/paint_shelf.js");
test("an added paint of any brand changes the recipes", () => {
  const before = M.recipe("#ee8d9c", ALL), pink = {brand: "Vallejo", name: "Rose", hex: "#ec8b9b", kind: "paint"}, added = {...ALL, added: [pink]}, after = M.recipe("#ee8d9c", added);
  assert.ok(before.difference > 10); assert.ok(after.difference < 2); assert.deepEqual(after.parts.map(p => [p.name, p.from]), [["Rose", "Vallejo"]]);
  const wash = M.contrast("#ee8d9c", {sets: [], added: [{...pink, kind: "wash"}]}); assert.equal(wash.name, "Rose"); assert.equal(M.recipe("#ee8d9c", {sets: [], added: [{...pink, kind: "wash"}]}), null);
  assert.equal(M.ownedIn("vallejo", "ROSE", added), "your added paints");
  const big = Array.from({length: 400}, (_, i) => ({brand: "X", name: "P" + i, hex: "#" + ((i * 7919 * 41) % 0xffffff).toString(16).padStart(6, "0"), kind: "paint"})), t = Date.now();
  M.recipe("#239489", {...ALL, added: big}); assert.ok(Date.now() - t < 4000, "a full shelf stays usable");
});

test("the shelf cleans, saves, removes and merges between devices", async () => {
  const mem = () => { const m = {}; return {getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; }}; };
  assert.equal(S.clean({brand: "", name: "x", hex: "#ffffff"}), null); assert.equal(S.clean({brand: "a", name: "b", hex: "red"}), null); assert.equal(S.clean(null), null);
  const docs = {}, col = {doc: k => ({set: async v => { docs[k] = JSON.parse(JSON.stringify(v)); }}), get: async () => ({docs: Object.keys(docs).map(id => ({id, data: () => docs[id]}))})};
  const db = {collection: path => { assert.equal(path, "data/users/u"); return col; }}, user = {id: async () => "u"};
  let t = 100; const sets = ["base", "vince", "contrast"], phoneStore = mem(), phone = S.create(sets, phoneStore, () => t), desk = S.create(sets, mem(), () => t);
  phone.add({brand: "Vallejo", name: "Dead White", hex: "#F0F0F0"}); phone.toggle("vince");
  docs["att-1"] = {id: "att-1"}; // another feature's private document
  assert.equal(await phone.connect(db, user), true); assert.equal(await desk.connect(db, user), true);
  assert.deepEqual(desk.paints().map(p => p.name), ["Dead White"]); assert.deepEqual(desk.owned().sets, ["base", "contrast"]); assert.deepEqual(docs["att-1"], {id: "att-1"});
  t = 200; desk.remove(desk.paints()[0].id); await new Promise(r => setTimeout(r));
  const again = S.create(sets, phoneStore, () => t); assert.equal(again.paints().length, 1); await again.connect(db, user); assert.equal(again.paints().length, 0, "a removal on one device reaches the other");
  assert.ok(again.add({brand: "Vallejo", name: "dead white", hex: "#f0f0f0"})); assert.equal(again.paints().length, 1, "and it can be bought again");
  assert.equal(await S.create(sets, mem()).connect(null, null), false);
});

test("the page: add any brand, buy a suggestion, remove it", async () => {
  const p = await open({hash: "#paint"}), type = (id, v) => { p.q(id).value = v; p.q(id).dispatchEvent(new p.w.Event("input", {bubbles: true})); }, send = () => p.q(".paint-add").dispatchEvent(new p.w.Event("submit", {bubbles: true, cancelable: true}));
  assert.match(p.q(".paint-shelf").textContent, /Rick Fleuren/);
  type("#paint-brand", "citadel"); type("#paint-name", "Mephiston Red"); assert.equal(p.q("#paint-hex").value, "#960c09"); assert.ok(p.d.querySelectorAll("#paint-known option").length > 80);
  type("#paint-brand", "Pro Acryl"); type("#paint-name", "Orange"); send(); assert.match(p.q("#paint-add-msg").textContent, /already in your Pro Acryl Base Set/);
  type("#paint-brand", "My <b>Brand</b>"); type("#paint-name", "Hot & Red"); type("#paint-hex", "nope"); send(); assert.match(p.q("#paint-add-msg").textContent, /six-digit/);
  p.q('[data-paint-mix="red|Citadel|Highlight"]').click(); type("#paint-hex", "e82e1b"); send();
  assert.equal(p.q(".paint-stock .paint-added b").textContent, "Hot & Red"); assert.equal(p.q(".paint-stock .paint-added .src").textContent, "My <b>Brand</b>");
  assert.match(p.q(".paint-mix").textContent, /Use what you have.*Hot & Red/s, "the open mix updates");
  p.q("[data-paint-bought]").click(); assert.match(p.q(".paint-mix").textContent, /You already have it.*your added paints/s); assert.equal(p.d.querySelectorAll(".paint-stock .paint-added li").length, 2);
  assert.match(p.q('[data-paint-mix="red|Citadel|Highlight"]').textContent, /you own this/);
  p.d.querySelectorAll("[data-paint-remove]").forEach(() => p.q("[data-paint-remove]").click()); assert.equal(p.q(".paint-stock .paint-added"), null);
  assert.deepEqual(p.errors, []);
});

const CAT = JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "../../web/paint_catalog.json"), "utf8"));
test("the paint list is clean and carries its license", () => {
  assert.match(CAT.license, /MIT License[\s\S]*Rick Fleuren/); assert.ok(CAT.paints.length > 8000);
  const ids = new Set(), kind = {};
  for (const [name, number, hex, at] of CAT.paints) { const [brand, k] = CAT.ranges[at], row = S.clean({brand, name, hex, kind: k});
    assert.ok(row && row.brand === brand && row.name === name && row.kind === k && typeof number === "string", brand + " " + name); ids.add(row.id); kind[brand + "|" + name] = k; }
  assert.ok(CAT.paints.length - ids.size < 40, `${CAT.paints.length - ids.size} ids are shared`);
  assert.equal(kind["Citadel|Leadbelcher"], "metal"); assert.equal(kind["Citadel|Mephiston Red"], "paint"); assert.equal(kind["Citadel Shade|Agrax Earthshade"], "wash");
  assert.equal(kind["Vallejo Game Air|Bronze Flesh Tone"], "paint"); assert.equal(kind["Golden Fluid|Green Gold"], "paint"); assert.equal(kind["Pro Acryl|Beige Red"], "paint");
  assert.ok(!CAT.paints.some(p => /primer|varnish/i.test(p[0]) || /^null$/i.test(p[1])));
});

test("metallics stay out of mixes", () => {
  const gold = {brand: "X", name: "Gold", hex: "#0f702a", kind: "metal"};
  assert.equal(M.recipe("#0f702a", {sets: [], added: [gold]}), null); assert.equal(M.contrast("#0f702a", {sets: [], added: [gold]}), null);
});

test("the page: search every brand and add from the results", async () => {
  const p = await open({hash: "#paint"}), find = async v => { p.q("#paint-find").value = v; p.q("#paint-find").dispatchEvent(new p.w.Event("input", {bubbles: true})); await p.wait(50); }, first = () => p.q(".paint-found li").textContent;
  await find("averland"); assert.match(first(), /Averland Sunset.*Citadel/);
  const [name, number, , at] = CAT.paints.find((x) => CAT.ranges[x[3]][0] === "Vallejo Model Color" && CAT.ranges[x[3]][1] === "paint"), brand = CAT.ranges[at][0];
  await find(number + " model color"); assert.ok(p.q(".paint-found").textContent.includes(name));
  await find("leadbelcher"); p.q("[data-paint-add]").click(); assert.match(p.q("#paint-find-msg").textContent, /not used in mixes/); assert.match(first(), /You own this/); assert.match(p.q(".paint-stock").textContent, /Leadbelcher/);
  await find("bold pyrrole red"); assert.match(first(), /You own this/, "a paint in an owned set is marked");
  await find("zzzz"); assert.match(p.q("#paint-find-msg").textContent, /No paint found/);
  await find("red"); assert.match(p.q("#paint-find-msg").textContent, /Showing 25 of/); await find(""); assert.equal(p.q(".paint-found").innerHTML, "");
  assert.ok(brand); assert.deepEqual(p.errors, []);
});

test("each scheme shows its wheel with an arrow per color, and one color uses one hue's own paints", async () => {
  const p = await open({hash: "#paint"}), pick = id => p.q(`[data-paint-scheme="${id}"]`);
  assert.deepEqual(P.SCHEMES.map(s => pick(s.id).querySelectorAll(".paint-arrows path").length / 2), [1, 3, 2, 3, 3, 4]); assert.match(pick("split").textContent, /Split opposite.*Split-complementary/); assert.equal(pick("triangle").getAttribute("aria-pressed"), "true");
  p.q('button[data-paint-pick="blue"]').click(); assert.ok([...p.d.querySelectorAll(".paint-arrows")].every(g => g.getAttribute("transform") === "rotate(240 32 32)"), "arrows turn to blue");
  pick("mono").click(); const chips = [...p.d.querySelectorAll(".paint-chip")]; assert.deepEqual(chips.map(c => c.querySelector("div + div b").textContent), ["Blue", "Deep blue", "Pale blue"]); assert.deepEqual(chips.map(c => c.querySelectorAll("[data-paint-mix]").length), [2, 2, 2]);
  const dots = [...p.d.querySelectorAll(".paint-dots circle")].map(c => c.getAttribute("cx")); assert.equal(new Set(dots).size, 3); chips[1].querySelector("[data-paint-mix]").click(); assert.match(p.q("#paint-mix-h").textContent, /Night Lords Blue/);
  p.q('[data-paint-tab="preview"]').click(); assert.match(p.q("#paint-p-preview").textContent, /Deep blue/); assert.deepEqual(p.errors, []);
});
