// Army book (web/army_book.js) in jsdom: themes per army, lessons that exist as practice,
// notes kept by unit name through a list edit, and escaped text.
"use strict";
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const dom = new JSDOM('<!doctype html><div id="b"></div>');
globalThis.window = dom.window; globalThis.document = dom.window.document;
const W = require("../../web/coach_record.js");
const mem = () => { const m = new Map(); return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
globalThis.WHRecord = W.create({storage: mem()}); globalThis.WHRecord.init();
globalThis.WHPractice = require("../../web/practice.js");
const B = require("../../web/army_book.js");
const deck = require("../../web/missions_aos.json");
const el = document.getElementById("b");
const started = [];
const c = {game: "aos", side: "A", ownName: "Soulblight Gravelords", deck, battleplan: "Into the Fire",
  own: [{name: "Blood Knights", oc: 2, move: 10}, {name: "Deathrattle Skeletons", oc: 1, move: 4}, {name: "Vampire Lord on Nightmare Steed", oc: 2, move: 10}, {name: "<b>x</b>"}],
  enemy: [{name: "Gore-gruntas"}], setup: {}};
B.render(el, c, {start: id => started.push(id), job: () => "Hold a marker"});
assert.match(el.textContent, /Soulblight Gravelords army book/);
assert.match(el.textContent, /Pair fast threats with screens/);
assert.equal(el.querySelector("b x"), null);
assert.equal(el.querySelectorAll(".pip-card b")[3].textContent, "<b>x</b>", "unit names are escaped");
const buttons = [...el.querySelectorAll("[data-book-start]")].map(b => b.textContent);
assert.ok(buttons.includes("Practise Trading") && buttons.includes("General exercise · Practise Magic") && buttons.includes("Practise Roles") && buttons.includes("General exercise · Practise Deployment"), buttons.join());
const items = globalThis.WHPractice.cases(c);
for (const b of el.querySelectorAll("[data-book-start]")) assert.ok(items.some(q => q.id === b.dataset.bookStart), "every lesson button opens a real position");
el.querySelector("[data-book-start]").dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
assert.equal(started.length, 1);
assert.match(items.find(q=>q.id===started[0]).scene,/Blood Knights/);
const mixed={...c,own:[{name:"Dire Wolves"}, {...c.own[0],name:"Blood Knights #2"}]};
B.render(el,mixed,{start:id=>started.push(id)});
el.querySelectorAll(".pip-card")[1].querySelector("[data-book-start]").click();
assert.match(globalThis.WHPractice.cases(mixed).find(q=>q.id===started.at(-1)).scene,/Blood Knights #2/);
assert.match(el.querySelectorAll(".pip-card")[1].textContent,/General exercise · Practise Deployment/);
B.render(el,c,{});
const ta = el.querySelector('[data-book-note="0"]');
ta.value = "Hammer for the right flank";
ta.dispatchEvent(new dom.window.Event("change", {bubbles: true}));
assert.equal(globalThis.WHRecord.note("aos", "Soulblight Gravelords", "Blood Knights"), "Hammer for the right flank");
// A list edit reorders units; the note follows the unit name.
B.render(el, {...c, own: [c.own[1], c.own[0]]}, {});
assert.equal(el.querySelector('[data-book-note="1"]').value, "Hammer for the right flank");
// 40K: Necron lessons include the beam family; Orks do not.
const n = B.lessons({name: "Canoptek Wraiths"}, "40k", "Necrons"), o = B.lessons({name: "Boyz"}, "40k", "Orks");
assert.ok(n.includes("Resources") && !o.includes("Resources") && o.includes("Battle-shock"));
B.render(el, {...c, benchmark: true}, {});
assert.equal(el.innerHTML, "");
console.log("army_book ok");
