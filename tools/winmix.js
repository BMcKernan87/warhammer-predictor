// Build meta_winmix_<game>.json for "Compare to winning lists": runs the page's own Unit review role scorer
// (urReview against the reference units) over every winning list in meta_<game>.json (40k or aos), then summarises the role
// mixes with web/winmix.js. Headless (jsdom; same pin as CI). Reads private-derived data: run only with Bryan's
// inputs; the output goes next to the other meta_*.json files (stage_web --extras), never into git.
// usage: NODE_PATH=/tmp/wh-ui/node_modules node tools/winmix.js <staged-web-dir with rules/ and meta_<game>.json> <out.json> [40k|aos]
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const { JSDOM, VirtualConsole } = require("jsdom");
const [, , stage, outPath, game = "40k"] = process.argv;
if (!stage || !outPath || !["40k", "aos"].includes(game)) { console.error("usage: node tools/winmix.js <staged-web-dir> <out.json> [40k|aos]"); process.exit(2); }
const WM = require("../web/winmix.js");
const META = JSON.parse(fs.readFileSync(path.join(stage, "meta_" + game + ".json"), "utf8"));
const html = fs.readFileSync(path.join(stage, "index.html"), "utf8")
  .replace(/<script src="https:[^"]*"><\/script>/g, "")            // no CDN scripts
  .replace(/<script src="([^"]+)"><\/script>/g, (m, f) => "<script>" + fs.readFileSync(path.join(stage, f), "utf8").replace(/<\/script/gi, "<\\/script") + "</script>");
const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", e => errors.push(String(e.message || e)));
vc.on("error", (...a) => errors.push(a.join(" ")));
const dom = new JSDOM(html, {
  url: "https://coach.local/index.html",
  runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    w.fetch = async (u) => {
      const p = path.join(stage, String(u).replace(/^https:\/\/coach\.local\//, "").split("?")[0]);
      if (!fs.existsSync(p)) return { ok: false, status: 404, json: async () => { throw Error("404 " + u); }, text: async () => "" };
      const t = fs.readFileSync(p, "utf8");
      return { ok: true, status: 200, json: async () => JSON.parse(t), text: async () => t };
    };
    w.marked = { parse: s => String(s) };
    w.DOMPurify = { sanitize: s => String(s) };
    w.crypto.subtle || Object.defineProperty(w.crypto, "subtle", { value: crypto.webcrypto.subtle });
    w.TextEncoder = TextEncoder;
    w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {};
    w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
    w.localStorage.clear();
  }
});
const w = dom.window, $ = s => w.document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fire = (el, t = "change") => el.dispatchEvent(new w.Event(t, { bubbles: true }));
(async () => {
  for (let i = 0; i < 100 && !($("#fa") && $("#fa").options.length > 2); i++) await sleep(100);
  if (!$("#fa").options.length) throw Error("page did not boot: " + errors.join(" | "));
  if (game === "aos") { w.eval('setGame("aos")'); for (let i = 0; i < 100 && !(w.eval("GAME") === "aos" && $("#fa").options.length > 2); i++) await sleep(100); await sleep(500); }
  const lists = [];
  for (const [faction, v] of Object.entries(META.factions || {})) {
    for (const L of v.lists || []) {
      const rec = {faction, patch: L.patch || "", record: L.record, detachments: L.detachments || [], disposition: L.disposition || "", rows: [], missed: []};
      const o = [...$("#fa").options].find(o => o.value === faction || o.textContent.trim() === faction);
      if (!o) { lists.push(rec); continue; }
      $("#fa").value = o.value; fire($("#fa")); await sleep(300);
      $("#la").value = L.text || ""; $("#lb").value = "";
      await w.eval("refreshMatches()");
      try {
        w.__R = null; await w.eval("urReview('a',{ref:true}).then(r=>window.__R=r)");
        const R = w.__R;
        if (R && !R.error) rec.rows = R.rows.map(x => ({name: x.name, n: x.n, pts: x.pts, role: x.ranked[0], oc: x.me.oc, ldr: x.e.role || null, group:x.e.group}));
        rec.missed = w.eval("(MATCH.a.missed||[]).slice()");
      } catch (e) { rec.error = String(e.message || e); }
      lists.push(rec); process.stderr.write(".");
    }
  }
  const S = WM.summarize(lists, {source: META.source || "winning lists in meta_" + game + ".json", collected: META.collected || "", game});
  fs.writeFileSync(outPath, JSON.stringify(S));
  console.log(`\nwrote ${outPath}: ${S.n} of ${S.total} lists used, ${S.skipped} left out; page errors ${errors.length}`);
  process.exit(0);
})().catch(e => { console.error("FAIL", e.message, errors.slice(0, 5)); process.exit(1); });
