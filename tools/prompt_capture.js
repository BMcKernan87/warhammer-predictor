// Capture the page's exact Pip coach prompt for a pregame packet, headless (jsdom; same pin as CI).
// usage: NODE_PATH=/tmp/wh-ui/node_modules node tools/prompt_capture.js <staged-web-dir> <packet.json> <out.json>
// packet: {game ("40k" or "aos", default 40k), fa, fb, da:[detachments], db:[...], ma, mb, la, lb, ra, rb, ft, lay}. The staged dir needs the compiled rules bundle.
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const { JSDOM, VirtualConsole } = require("jsdom");
const [, , stage, packetPath, outPath] = process.argv;
const packet = JSON.parse(fs.readFileSync(packetPath, "utf8"));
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
  if (packet.game && packet.game !== "40k") { await w.eval(`setGame(${JSON.stringify(packet.game)})`); await sleep(800); }
  const pick = (sel, v) => {
    if (!v) return;
    const o = [...$(sel).options].find(o => o.value === v || o.textContent.trim() === v);
    if (!o) throw Error(`${sel}: no option "${v}" (have ${[...$(sel).options].map(o => o.value).slice(0, 60).join(", ")})`);
    $(sel).value = o.value; fire($(sel));
  };
  pick("#fa", packet.fa); pick("#fb", packet.fb);
  await sleep(800);
  for (const [box, dets] of [["#da", packet.da || []], ["#db", packet.db || []]]) {
    for (const d of dets) {
      const inp = [...w.document.querySelectorAll(box + " input")].find(i => i.value === d);
      if (!inp) throw Error(`${box}: no detachment "${d}" (have ${[...w.document.querySelectorAll(box + " input")].map(i => i.value).join(", ")})`);
      inp.checked = true;
    }
    fire($(box));
  }
  if (packet.ma) { $("#ma").value = packet.ma; fire($("#ma")); }
  if (packet.mb) { $("#mb").value = packet.mb; fire($("#mb")); }
  $("#la").value = packet.la || ""; $("#lb").value = packet.lb || "";
  $("#ra").value = packet.ra || ""; $("#rb").value = packet.rb || "";
  if (packet.ft) { $("#ft").value = packet.ft; }
  if (packet.lay) { $("#lay").value = packet.lay; }
  await sleep(300);
  await w.eval("refreshMatches()");
  await sleep(500);
  const s = w.eval("state()");
  const prompt = await w.eval("coachPrompt(state())");
  const unmatched = w.eval("[MATCH.a.missed||[], MATCH.b.missed||[]]");
  const matched = w.eval("[MATCH.a.found.length, MATCH.b.found.length]");
  const sha = crypto.createHash("sha256").update(prompt).digest("hex");
  fs.writeFileSync(outPath, JSON.stringify({ state: s, matched, unmatched, prompt_sha256: sha, prompt, errors }, null, 1));
  console.log(JSON.stringify({ out: outPath, chars: prompt.length, matched, unmatched_counts: unmatched.map(x => x.length), sha: sha.slice(0, 12), errors: errors.length }));
  process.exit(0);
})().catch(e => { console.error("FAIL", e.message, errors.slice(0, 5)); process.exit(1); });
