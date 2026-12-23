// The real page in jsdom with a small synthetic catalogue: every local script in page order, no network, no rules bundle.
// open({db, game, hash, storage, eval}) -> {w, d, q, errors, change, set, list, wait}. db: true gives an in-memory
// stand-in for the page's database. Heavy background panels, which have their own tests, are switched off.
"use strict";
const fs = require("node:fs"), path = require("node:path");
const {JSDOM, VirtualConsole} = require("jsdom");
const {unit, boyz, leader, termies, gunline} = require("./ab_roster.js"), aos = require("./aos_roster.js");
const web = file => fs.readFileSync(path.join(__dirname, "../../../web", file), "utf-8");
const PANELS = ["acRender", "otRender", "mcRender", "abRender", "drRender", "scRender", "urRenderComposition", "wmRender", "tpContext", "renderDets", "renderFactions", "renderMethod"];
const INDEX = {"40k": {last_update: "test", factions: [{id: "ORK", faction: "Orks"}, {id: "NEC", faction: "Necrons"}]},
  aos: {last_update: "test", factions: [{id: "IJ", faction: "Ironjawz"}, {id: "KB", faction: "Kruleboyz"}, {id: "SB", faction: "Soulblight Gravelords"}]}};
const UNITS = {
  ORK: [boyz, {...leader, name: "Nazdreg", leads: ["Meganobz"]}, {...termies, name: "Meganobz"}, unit("Gretchin", {n: 10, pts: 40})],
  NEC: [{...gunline, name: "Immortals"}, unit("Canoptek Wraiths", {n: 6})],
  IJ: [{...aos.knights, name: "Gore-gruntas"}], KB: [aos.archers], SB: [{...aos.knights, name: "Blood Knights"}]};
function rulesFor(units = UNITS) {
  const out = {"rules/index.json": INDEX};
  for (const [game, info] of Object.entries(INDEX)) for (const {id, faction} of info.factions) {
    const names = id === "ORK" ? ["Brute Bosses", "Bully Boyz", "Green Tide", "Runt Swarm"] : ["Awakened Dynasty", "Hypercrypt Legion"];
    out[`rules/${game}/${id}.json`] = {game, id, faction, units: units[id] || UNITS[id], enhancements: [], army_rules: [], faction_rules: [], stratagems: [],
      detachments: names.map(name => ({name, dp: 1, abilities: [], force_disposition: "Take and Hold"}))};
  }
  return out;
}
function memoryDb(docs = {}) {
  const subs = [], snap = (id, v) => ({id: id.split("/")[1], exists: !!v, data: () => JSON.parse(JSON.stringify(v || null))});
  const query = col => { const all = () => ({docs: Object.keys(docs).filter(k => k.startsWith(col + "/")).map(k => snap(k, docs[k]))});
    const Q = {onSnapshot: f => { subs.push(() => f(all())); f(all()); return () => {}; }, get: async () => all(), orderBy: () => Q, limit: () => Q, where: () => Q}; return Q; };
  const tell = () => subs.forEach(f => f());
  return {docs, collection: query, doc: id => ({get: async () => snap(id, docs[id]), set: async v => { docs[id] = JSON.parse(JSON.stringify(v)); tell(); },
    update: async v => { Object.assign(docs[id], v); tell(); }, delete: async () => { delete docs[id]; tell(); }, onSnapshot: f => { subs.push(() => f(snap(id, docs[id]))); f(snap(id, docs[id])); return () => {}; }})};
}
async function open(o = {}) {
  const html = web("index.html"), rules = {...rulesFor(o.units), ...(o.files || {})}, errors = [], log = new VirtualConsole();
  log.on("jsdomError", e => errors.push(e.detail?.stack || e.message));
  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ""), {url: "https://coach.invalid/" + (o.hash || ""), runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: log});
  const w = dom.window, d = w.document, q = s => d.querySelector(s);
  for (const [k, v] of Object.entries(o.storage || {})) w.localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
  w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = function () { w.lastScroll = this; };
  const db = o.db ? memoryDb(o.db === true ? {} : o.db) : null;
  if (db) w.claude = {use: async what => what === "db" ? db : null};
  if (!w.crypto?.subtle) Object.defineProperty(w, "crypto", {value: require("node:crypto").webcrypto, configurable: true});
  w.TextEncoder ||= TextEncoder;
  w.fetch = async file => { const data = rules[file] || (/^meta_|^release\./.test(file) ? null : JSON.parse(web(file))); return {ok: true, json: async () => JSON.parse(JSON.stringify(data))}; };
  for (const [, src, inline] of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    if (src?.startsWith("https:")) continue;
    const s = d.createElement("script"); s.textContent = src ? web(src) : inline.replace("boot().catch(", "window.ready = boot().catch("); d.body.appendChild(s);
  }
  // jsdom fetches no scripts, so files the page loads later are read from disk. o.tools can stand in for the network.
  if (w.WHReplayTools) w.WHReplayTools.insert = async src => { await o.tools?.(src); const s = d.createElement("script"); s.textContent = web(src); d.head.appendChild(s); };
  for (const p of PANELS) if (!(o.keep || []).includes(p)) w[p] = () => {};
  await w.ready;
  const wait = (ms = 0) => new Promise(ok => w.setTimeout(ok, ms));
  const change = (sel, value) => { const el = typeof sel === "string" ? q(sel) : sel; if (value !== undefined) { if (el.type === "checkbox") el.checked = value; else el.value = value; } el.dispatchEvent(new w.Event("change", {bubbles: true})); return wait(5); };
  // put an army list on a side and let the page read it
  const list = async (side, text) => { q("#l" + side).value = text; await w.eval("(async()=>{clearTimeout(mt);await refreshMatches();render();})()"); await wait(); };
  return {w, d, q, errors, db, change, list, wait, run: code => w.eval(code), close: () => w.close()};
}
module.exports = {open, memoryDb, UNITS, INDEX, rulesFor, web};
