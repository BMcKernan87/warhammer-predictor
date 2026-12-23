// Burndown 144 to 147 on the real page in jsdom, with the small made-up catalogue. The browser-only parts are in tools/journeys.js.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {open} = require("./fixtures/page.js");
const key = (w, el, k, o = {}) => el.dispatchEvent(new w.KeyboardEvent("keydown", {key: k, bubbles: true, cancelable: true, ...o}));

async function board() {
  const p = await open({}); await p.change("#fa", "Orks"); await p.list("a", "10 Boyz (100 points)\n10 Gretchin (40 points)"); await p.change("#fb", "Necrons"); await p.list("b", "Immortals (70 points)");
  p.q("#lv-wrap").open = true; p.run("lvRender()"); await p.wait(5); const q = s => p.q("#lv-panel " + s);
  return {...p, q, S: () => JSON.parse(JSON.stringify(p.run("LV.state()"))), click: async s => { q(s).click(); await p.wait(2); }, set: async (s, v) => { const x = q(s); x.value = v; x.dispatchEvent(new p.w.Event("change", {bubbles: true})); await p.wait(2); }};
}
const place = async (b, x, y) => { b.q('[data-lv-xy="0"]').value = x; b.q('[data-lv-xy="1"]').value = y; b.q("[data-lv-place]").dispatchEvent(new b.w.Event("submit", {bubbles: true, cancelable: true})); await b.wait(2); };
test("144: a group is placed in inches from the keyboard", async () => {
  const b = await board(); await b.click('[data-lv-pick="A1"]'); await place(b, "10.5", "20");
  assert.deepEqual(b.S().units.A1.pos, [10.5, 20]); assert.equal(b.d.activeElement.dataset.lvPick, "A1"); assert.match(b.q("").parentNode.querySelector("p.sr").textContent, /A1 is now 10.5" from the left and 20" from the top/);
  const x = b.q('[data-lv-xy="0"]'); key(b.w, x, "ArrowUp"); assert.equal(x.value, "10.75"); key(b.w, x, "ArrowDown"); key(b.w, x, "ArrowDown"); assert.equal(x.value, "10.25"); assert.deepEqual(b.S().units.A1.pos, [10.5, 20], "nothing moves before it is confirmed");
  for (const bad of [["-1", "20"], ["999", "20"], ["", "20"]]) { await place(b, ...bad); assert.match(b.q("#lv-place-e").textContent, /has not moved/); assert.deepEqual(b.S().units.A1.pos, [10.5, 20]); }
  b.close();
});
test("145: board edits come undone in reverse, exactly, and only on this board", async () => {
  const b = await board(), other = {id: "g2", label: "Another game", side: "A"}; b.run("LV").game(other); await b.wait(2);
  await b.click('[data-lv-pick="A1"]'); await place(b, "5", "5"); const elsewhere = JSON.stringify(b.S().units); b.run("LV").game(null); await b.wait(2);
  const states = [b.S().units]; await b.click('[data-lv-pick="A1"]'); await place(b, "10", "10"); states.push(b.S().units);
  await b.set('[data-lv-left="A1"]', "4"); states.push(b.S().units); await b.set('[data-lv-where="A1"]', "reserve");
  await b.click("[data-lv-go]"); assert.match(b.q("[data-lv-res]").textContent, /moves to look at|No move/);
  assert.match(b.q("[data-lv-undo]").textContent, /A1 status/); await b.click("[data-lv-undo]"); assert.equal(b.q("[data-lv-res]").textContent, "", "the old ranking is gone");
  assert.deepEqual(b.S().units.A1, states[2].A1); await b.click("[data-lv-undo]"); assert.deepEqual(b.S().units.A1, states[1].A1); await b.click("[data-lv-undo]"); assert.deepEqual(b.S().units, states[0]); assert.equal(b.q("[data-lv-undo]"), null);
  b.run("LV").game(other); await b.wait(2); assert.equal(JSON.stringify(b.S().units), elsewhere); b.close();
});

test("146: on a phone Tab stays in the More sheet; closing returns to More and a link lands on its section", async () => {
  const p = await open({}), more = p.q(".nav-more"), sum = p.q(".nav-more>summary"), last = p.q(".nav-more-close"), links = [...p.d.querySelectorAll(".nav-more-list a")], phone = v => { p.w.matchMedia = () => ({matches: v, addEventListener() {}}); };
  phone(true); const show = async () => { more.open = true; more.dispatchEvent(new p.w.Event("toggle")); await p.wait(10); };
  await show(); assert.ok(links.includes(p.d.activeElement)); last.focus(); key(p.w, last, "Tab"); assert.equal(p.d.activeElement, links[0]); key(p.w, links[0], "Tab", {shiftKey: true}); assert.equal(p.d.activeElement, last);
  key(p.w, last, "Escape"); assert.equal(more.open, false); assert.equal(p.d.activeElement, sum); await show(); last.click(); assert.equal(p.d.activeElement, sum);
  await show(); const a = links.find(x => x.dataset.view === "tactics"); a.click(); await p.wait(30); await p.wait(30); assert.ok(p.q("#v-tactics").contains(p.d.activeElement));
  phone(false); sum.focus(); await show(); assert.equal(p.d.activeElement, sum); last.focus(); const e = new p.w.KeyboardEvent("keydown", {key: "Tab", bubbles: true, cancelable: true}); last.dispatchEvent(e); assert.equal(e.defaultPrevented, false); p.close();
});

test("147: a screen left before the page was ready doesn't open later, and coming back opens it once", async () => {
  const p = await open({}), start = p.q("#pip-start"), opened = [], go = async h => { p.w.location.hash = h; await p.wait(20); };
  p.w.WHLearning.open = a => { opened.push(a); }; start.hidden = true;
  await go("#practice"); await go("#review"); start.hidden = false; await p.wait(600); assert.deepEqual(opened, ["review"]);
  start.hidden = true; await go("#practice"); await go("#review"); await go("#practice"); start.hidden = false; await p.wait(600); assert.deepEqual(opened, ["review", "practice"]); p.close();
});

