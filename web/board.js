/* Board geometry for 40K 11th edition deployments (Mission Deck 2026-27), read from Wahapedia's deployment card images.
 * Coordinates in inches on a 44" x 60" table: x runs across the 44" short edge, y along the 60" long edge.
 * Zone A is the attacker's (red on the cards), zone D the defender's (blue). Every card is symmetric by a half turn,
 * so gaps and distances are the same for both players.
 * Depends on index.html globals ($, esc, GAME, MATCH, state). */
"use strict";
const BOARD = {W: 44, H: 60, er: 2, dsGap: 8, src: "Wahapedia, Mission Deck 2026-27 deployment cards (read 2026-11-29)"};
const DEPLOY40K = {
  "Tipping Point": {A: {poly: [[0, 0], [44, 0], [44, 12], [22, 12], [22, 20], [0, 20]]}, D: {poly: [[0, 48], [22, 48], [22, 40], [44, 40], [44, 60], [0, 60]]},
    obj: [["Centre", 22, 30], ["Attacker home", 11, 14], ["Defender home", 33, 46], ["Expansion (attacker side)", 38, 24], ["Expansion (defender side)", 6, 36]],
    note: "Zones on the short edges, 12\" deep on one flank and 20\" on the other."},
  "Sweeping Engagement": {A: {poly: [[0, 0], [14, 0], [14, 30], [8, 30], [8, 60], [0, 60]]}, D: {poly: [[36, 0], [44, 0], [44, 60], [30, 60], [30, 30], [36, 30]]},
    obj: [["Centre", 22, 30], ["Attacker home", 10, 14], ["Defender home", 34, 46], ["Expansion (defender side)", 30, 10], ["Expansion (attacker side)", 14, 50]],
    note: "Zones on the long edges, 14\" deep on one half and 8\" on the other."},
  "Search and Destroy": {A: {poly: [[0, 0], [22, 0], [22, 30], [0, 30]], cut: [22, 30, 9]}, D: {poly: [[22, 30], [44, 30], [44, 60], [22, 60]], cut: [22, 30, 9]},
    obj: [["Centre", 22, 30], ["Attacker home", 10, 14], ["Defender home", 34, 46], ["Expansion", 34, 14], ["Expansion", 10, 46]],
    note: "Opposite table quarters, minus 9\" around the centre."},
  "Hammer and Anvil": {A: {poly: [[0, 0], [44, 0], [44, 18], [0, 18]]}, D: {poly: [[0, 42], [44, 42], [44, 60], [0, 60]]},
    obj: [["Centre", 22, 30], ["Attacker home", 10, 14], ["Defender home", 34, 46], ["Expansion (attacker side)", 36, 24], ["Expansion (defender side)", 8, 36]],
    note: "Zones 18\" deep on the short edges."},
  "Dawn of War": {A: {poly: [[0, 0], [12, 0], [12, 60], [0, 60]]}, D: {poly: [[32, 0], [44, 0], [44, 60], [32, 60]]},
    obj: [["Centre", 22, 30], ["Attacker home", 10, 30], ["Defender home", 34, 30], ["Expansion", 25, 10], ["Expansion", 19, 50]],
    note: "Zones 12\" deep on the long edges."},
  "Crucible of Battle": {A: {poly: [[0, 0], [44, 0], [0, 30]]}, D: {poly: [[44, 30], [44, 60], [0, 60]]},
    obj: [["Centre", 22, 30], ["Attacker home", 10, 12], ["Defender home", 34, 48], ["Expansion (attacker side)", 34, 15], ["Expansion (defender side)", 10, 45]],
    note: "Triangular zones from the short edges, split by parallel diagonals."}};

/* Age of Sigmar 4 battleplans (General's Handbook 2026-27), read from Wahapedia's battleplan maps.
 * 60" x 44" battlefield: x along the 60" edge, y along the 44" edge. Territories are drawn on a 4 x 4 grid of 15" x 11" blocks
 * (rows top to bottom; A = one player's territory, D = the other's, N = neutral). Tokens: SS Sun Seekers, GL Golden Lions,
 * HH Heldenhain, SC Scions of the Comet. Units deploy wholly within their territory and more than 9" from enemy territory. */
const BOARD_AOS = {W: 60, H: 44, er: 0.5, dsGap: 9, ctrl: 3, src: "Wahapedia, General's Handbook 2026-27 battleplan maps (read 2026-11-29)"};
const AOS_TOKENS = {SS: "Sun Seekers", GL: "Golden Lions", HH: "Heldenhain", SC: "Scions of the Comet"};
const AOS_MAPS = {
  "Into the Fire": [["ANNN", "AADD", "AADD", "NNND"], "SS 30 5, GL 15 22, SC 30 22, GL 45 22, HH 30 38.5"],
  "Bloodstained Coasts": [["NAAA", "NAAA", "NDDD", "NDDD"], "GL 45 11, SS 30 16.5, SC 15 22, HH 45 22, SS 30 27.5, GL 45 33"],
  "Avalanche of Ash": [["AANN", "AADD", "AADD", "NNDD"], "GL 15 11, HH 30 11, SS 44.5 11, SS 15 33, SC 30 33, GL 45 33"],
  "Caverns of Slaughter": [["NNNN", "AADD", "AADD", "NNNN"], "GL 15 11, SS 30 11, SC 30 22, GL 30 33, SS 44.5 33"],
  "What's Yours Is Ours": [["AANA", "AANN", "DDNN", "DDND"], "SS 44.5 11, GL 15 22, SC 30 22, GL 45 22, SS 44.5 33"],
  "Hidden Under Ash-Clouds": [["AAAA", "ANNA", "DNND", "DDDD"], "GL 38 11, SC 30 22, SS 15 22, SS 44.5 22, GL 22.5 33"],
  "Warped Ruins": [["AAAA", "AAAA", "DDDD", "DDDD"], "GL 38 11, SS 22.5 11, HH 15 22, SC 45 22, GL 22.5 33, SS 37.5 33"],
  "Curse of the Gnaw": [["NDDD", "ANDD", "AAND", "AAAN"], "GL 15 11, HH 22.5 22, SC 37.5 22, SS 44.5 33"],
  "Seize the Embers": [["ADDD", "ADDD", "AAAD", "AAAD"], "GL 45 11, SS 15 11, HH 30 22, GL 15 33, SS 44.5 33"],
  "Treacherous Ground": [["AAAA", "NAAN", "NDDN", "DDDD"], "SS 15 11, SS 44.5 11, SC 7.5 22, HH 52.5 22, GL 15 33, GL 45 33"],
  "Escape from the Coast": [["AAAA", "AANN", "DDNN", "DDDD"], "GL 8 11, SS 44.5 11, SC 22.5 22, HH 45 22, GL 8 33, SS 44.5 33"],
  "Power of the Realms": [["AAAA", "AAAA", "DDDD", "DDDD"], "GL 30 11, SC 15 22, SS 30 22, HH 45 22, GL 30 33"]};
const DEPLOYAOS = {};
for (const [n, [rows, toks]] of Object.entries(AOS_MAPS)) {
  const z = k => ({blocks: rows.flatMap((r, ry) => [...r].map((c, cx) => c === k ? [cx, ry] : null).filter(Boolean))});
  const cnt = {}, obj = toks.split(/,\s*/).map(t => { const [k, x, y] = t.split(" "); cnt[k] = (cnt[k] || 0) + 1; return [AOS_TOKENS[k], +x, +y, k]; });
  const nb = k => rows.join("").split(k).length - 1;
  DEPLOYAOS[n] = {A: z("A"), D: z("D"), obj, rows, note: `Territories ${nb("A") * 15 * 11} and ${nb("D") * 15 * 11} sq in${nb("N") ? `, ${nb("N")} neutral block${nb("N") > 1 ? "s" : ""}` : ""}; ${obj.length} objectives.`};
}

function bdInPoly(p, x, y) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function bdOnEdge(p, x, y) { for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, ay] = p[j], [bx, by] = p[i], l = Math.hypot(bx - ax, by - ay), t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l * l))); if (Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y) < 1e-6) return true; } return false; }
const bdGeo = name => DEPLOYAOS[name] ? BOARD_AOS : BOARD;
const bdDef = name => DEPLOYAOS[name] || DEPLOY40K[name];
function bdIn(z, x, y) { if (z.blocks) return z.blocks.some(([c, r]) => x >= c * 15 - 1e-9 && x <= c * 15 + 15 + 1e-9 && y >= r * 11 - 1e-9 && y <= r * 11 + 11 + 1e-9); if (!(bdInPoly(z.poly, x, y) || bdOnEdge(z.poly, x, y))) return false; return !(z.cut && Math.hypot(x - z.cut[0], y - z.cut[1]) < z.cut[2]); }
// boundary points of a zone, sampled every 0.25"
const BD_CACHE = {};
function bdEdge(name, key) {
  const k = name + key; if (BD_CACHE[k]) return BD_CACHE[k];
  const z = bdDef(name)[key], G = bdGeo(name), st = 0.25, pts = [];
  if (!z.blocks || !z.blocks.length) { if (!z.poly) return (BD_CACHE[k] = pts); }
  for (let x = 0; x <= G.W + 1e-9; x += st) for (let y = 0; y <= G.H + 1e-9; y += st) {
    if (!bdIn(z, x, y)) continue;
    if ([[st, 0], [-st, 0], [0, st], [0, -st]].some(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && nx <= G.W && ny >= 0 && ny <= G.H && !bdIn(z, nx, ny); })) pts.push([x, y]);
  }
  return (BD_CACHE[k] = pts);
}
function bdGap(name) { // closest distance between the two deployment zones
  if (BD_CACHE[name + "gap"]) return BD_CACHE[name + "gap"];
  const a = bdEdge(name, "A"), d = bdEdge(name, "D"); let m = 1e9;
  for (const [x1, y1] of a) for (const [x2, y2] of d) { const v = Math.hypot(x1 - x2, y1 - y2); if (v < m) m = v; }
  return (BD_CACHE[name + "gap"] = Math.round(m * 10) / 10);
}
function bdToPoint(name, key, x, y) { const z = bdDef(name)[key];
  if (z.blocks) { let m = 1e9; for (const [c, r] of z.blocks) { const dx = Math.max(c * 15 - x, 0, x - c * 15 - 15), dy = Math.max(r * 11 - y, 0, y - r * 11 - 11); m = Math.min(m, Math.hypot(dx, dy)); } return Math.round(m * 10) / 10; } if (bdIn(z, x, y)) return 0; let m = 1e9; for (const [px, py] of bdEdge(name, key)) m = Math.min(m, Math.hypot(px - x, py - y)); return Math.round(m * 10) / 10; }
// AoS: where a player can actually deploy (wholly within territory, more than 9" from enemy territory), sampled every 0.5"
function bdDeployPts(name, key) {
  const k = name + key + "dep"; if (BD_CACHE[k]) return BD_CACHE[k];
  const z = bdDef(name)[key], other = key === "A" ? "D" : "A", G = bdGeo(name), out = [];
  for (let x = 0; x <= G.W + 1e-9; x += 0.5) for (let y = 0; y <= G.H + 1e-9; y += 0.5) if (bdIn(z, x, y) && bdToPoint(name, other, x, y) >= G.dsGap) out.push([x, y]);
  return (BD_CACHE[k] = out);
}
function bdToDeploy(name, key, x, y) { let m = 1e9; for (const [px, py] of bdDeployPts(name, key)) m = Math.min(m, Math.hypot(px - x, py - y)); return Math.round(m * 10) / 10; }
function bdDeployGap(name) {
  const k = name + "dgap"; if (BD_CACHE[k] != null) return BD_CACHE[k];
  const A = bdDeployPts(name, "A"), D = bdDeployPts(name, "D"), has = new Set(A.map(p => p.join())), m0 = 1e9;
  const edge = A.filter(([x, y]) => [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([dx, dy]) => !has.has([x + dx, y + dy].join())));
  let m = m0; for (const [x1, y1] of edge) for (const [x2, y2] of D) { const v = Math.hypot(x1 - x2, y1 - y2); if (v < m) m = v; }
  return (BD_CACHE[k] = Math.round(m * 10) / 10);
}
const bdP2D6 = need => { if (need <= 2) return 1; if (need > 12) return 0; let c = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= need) c++; return c / 36; };
function bdLayout(lay) { const k = Object.keys(typeof GAME !== "undefined" && GAME === "aos" ? DEPLOYAOS : DEPLOY40K).find(n => String(lay || "").toLowerCase().includes(n.toLowerCase())); return k || null; }

// Advance and charge (40K). An ability that lets the unit itself charge after advancing is "always"; one that needs a
// choice, a condition or another unit (the Assault doctrine, Waaagh!, "If your Army Faction is...") is named, not assumed.
const BD_ADV = /advance move does not prevent (?:this|that) (?:unit|model) from being eligible to (?:shoot and (?:eligible to )?)?declare a charge|(?:shoot and )?declare a charge in a turn in which (?:it|they) advanced/i;
function bdAdvCharge(abilities) {
  const why = []; let always = null;
  for (const a of abilities || []) {
    const t = String(a.text || "");
    if (/ASSAULT DOCTRINE/.test(t) && BD_ADV.test(t)) { why.push("Assault doctrine"); continue; }
    const line = t.split(/[.\n]/).map(x => x.trim()).find(x => BD_ADV.test(x)); if (!line) continue;
    if (/^(?:when this (?:unit|model) is selected to make an advance move, that|this (?:unit|model) is eligible to)/i.test(line)) always = always || a.name; else if (/^(?:in addition, )?(?:until|if|while|when|once|at|in|you)/i.test(line)) why.push(a.name);
  }
  return always ? {always: true, source: always} : why.length ? {always: false, source: [...new Set(why)].join(" or ")} : null;
}
// D6 advance, then 2D6 to cover what is left of the gap
const bdAdvP = left => [1, 2, 3, 4, 5, 6].reduce((t, a) => t + bdP2D6(Math.max(3, Math.ceil(left - a))) / 6, 0);
// A detachment ability of exactly "Friendly KEYWORDS units have +N" M." (a slash means either keyword)
function bdMoveBonus(unit, detachments) {
  let n = 0; const why = [];
  const kws = (unit.keywords || []).map(k => k.toLowerCase()).sort((a, b) => b.length - a.length);
  for (const d of detachments || []) for (const a of d.abilities || []) {
    const m = String(a.text || "").trim().match(/^Friendly ([A-Za-z' \/-]+?) units have \+(\d+)" M\.?$/i); if (!m) continue;
    const slash = m[1].split(" ").find(w => w.includes("/")), forms = slash ? slash.split("/").map(w => m[1].replace(slash, w)) : [m[1]];
    if (forms.some(f => { let x = " " + f.toLowerCase() + " "; for (const k of kws) x = x.replace(" " + k + " ", "  "); return !x.trim(); })) { n += +m[2]; why.push(a.name); }
  }
  return {n, why};
}

// what each unit can reach: turn-1 charge and shooting from deployment, Scouts/Infiltrators/Deep Strike, objective timing
function bdUnitFacts(e, gap, name, group = null, dets = null) {
  const u = e.unit, m = (u.models || [])[0] || {}, base = parseInt(m.M) || 0, up = base ? bdMoveBonus(u, dets) : {n: 0, why: []}, M = base + up.n, ab = (typeof urAbilitiesOn === "function" ? urAbilitiesOn(u, e) : (u.abilities || [])).map(a => (a.name || "") + " " + (a.text || "")).join(" | ");
  const pre = group && typeof WHRulesInPlay !== "undefined" && WHRulesInPlay.preBattle ? WHRulesInPlay.preBattle(group) : null;
  const scouts = pre ? pre.scouts : (ab.match(/scouts (\d+)/i) || [])[1], infil = pre ? pre.infiltrators : /infiltrators/i.test(ab), ds = group && typeof WHRulesInPlay !== "undefined" ? WHRulesInPlay.hasDeepStrike(group) : /deep strike/i.test(ab);
  const ranges = (u.weapons || []).filter(w => w.type !== "Melee").map(w => parseInt(w.range) || 0), rng = ranges.length ? Math.max(...ranges) : 0;
  let start = gap, how = "from its deployment zone";
  if (infil) { start = Math.min(start, BOARD.dsGap + 0.01); how = "if legally deployed as Infiltrators"; }
  if (scouts) { const v = Math.max(BOARD.dsGap + 0.01, gap - +scouts); if (v < start) { start = v; how = `if eligible for a ${scouts}" Scouts move`; } }
  if (e.deploy && e.deploy.kind === "reserves") return {name: u.name, M, rng, how: `starts in ${e.deploy.text} (stated)`, start: null, charge1: 0, shoot1: false, dsCharge: ds ? bdP2D6(Math.ceil(BOARD.dsGap + 0.01)) : null};
  if (e.deploy && e.deploy.kind === "embarked") return {name:u.name,M,rng,how:e.deploy.text+" (stated; disembark path unknown)",start:null,charge1:null,shoot1:null,dsCharge:null};
  const need = Math.max(3, Math.ceil(start - M));
  const c = {name: u.name, M, rng, how, start: Math.round(start * 10) / 10,
    charge1: M ? bdP2D6(need) : 0, shoot1: rng ? M + rng >= start : false,
    dsCharge: ds ? bdP2D6(Math.ceil(BOARD.dsGap + 0.01)) : null};
  if (up.n) c.moveUp = {n: up.n, source: up.why.join(" and ")};
  const adv = M && c.charge1 < 1 ? bdAdvCharge(group ? group.members.flatMap(x => x.unit.abilities || []) : typeof urAbilitiesOn === "function" ? urAbilitiesOn(u, e) : u.abilities) : null;
  if (adv && (u.weapons || []).some(w => w.type === "Melee")) { const p = bdAdvP(start - M); if (p > c.charge1 + 0.005) c.advance = {...adv, p}; }
  if (name) { const dc = bdToPoint(name, "A", 22, 30); c.centreTurn = M ? Math.max(1, Math.ceil(Math.max(0, dc - 3) / M)) : null; }
  return c;
}
// AoS: charge is 2D6 after the normal move and must end within 1/2" of the target; reserves arrive more than 9" away
function bdUnitFactsAos(e, gap) {
  const u = e.unit || {}, st = u.stats || {}, M = parseInt(st.Move) || 0, ab = (u.abilities || []).map(a => (a.name || "") + " " + (a.text || "")).join(" | ");
  const ranges = (u.weapons || []).filter(w => /RANGED/i.test(w.type || "")).map(w => parseInt(w.range) || 0), rng = ranges.length ? Math.max(...ranges) : 0;
  const res = /set (?:it |the target |this unit |them )?up[^|]{0,120}more than 9" from all (?:other )?enemy units/i.test(ab);
  const need = Math.ceil(gap - M - BOARD_AOS.er);
  return {name: u.name, M, rng, how: "from its deployment area", start: gap, charge1: M ? bdP2D6(need) : 0, shoot1: rng ? M + rng >= gap : false,
    dsCharge: res ? bdP2D6(Math.ceil(BOARD_AOS.dsGap + 0.01 - BOARD_AOS.er)) : null};
}
function boardFactsAos(s) {
  const name = bdLayout(s.lay); if (!name) return {name: null, aos: true};
  const L = DEPLOYAOS[name], tgap = bdGap(name), gap = bdDeployGap(name);
  const objs = L.obj.map(([n, x, y]) => ({n, a: bdToDeploy(name, "A", x, y), d: bdToDeploy(name, "D", x, y), ta: bdToPoint(name, "A", x, y), td: bdToPoint(name, "D", x, y)}));
  const near = k => Math.min(...objs.filter(o => (k === "A" ? o.ta : o.td) > 0).map(o => k === "A" ? o.a : o.d));
  const side = (m, k) => { const out = []; for (const e of (m && m.found ? m.found : [])) { const f = bdUnitFactsAos(e, gap); if (!f.M) continue; f.objTurn = Math.max(1, Math.ceil(Math.max(0, near(k) - BOARD_AOS.ctrl) / f.M)); const o = out.find(x => x.name === f.name); if (o) o.n++; else out.push({...f, n: 1}); } return out; };
  return {name, aos: true, gap, tgap, note: L.note, objs, a: side(MATCH.a, "A"), b: side(MATCH.b, "D")};
}
function boardFacts(s) {
  if (GAME === "aos") return boardFactsAos(s);
  if (GAME !== "40k") return null;
  const name = bdLayout(s.lay); if (!name) return {name: null};
  const L = DEPLOY40K[name], gap = bdGap(name);
  if (typeof urDeployPlan === "function") { try { urDeployPlan("a"); urDeployPlan("b"); } catch (e) {} }
  const objs = L.obj.map(([n, x, y]) => ({n, a: bdToPoint(name, "A", x, y), d: bdToPoint(name, "D", x, y)}));
  // identical datasheets are listed once with a count
  const side = (m, k) => {
    const out = [], picked = String(s["d" + k] || "").split(" + "), dets = typeof RS !== "undefined" && RS && RS[k] ? (RS[k].detachments || []).filter(d => picked.includes(d.name)) : [];
    for (const e of (m?.found || []).filter(e => e.group == null || e.role === "bodyguard")) {
      const members = e.group == null ? [e] : m.found.filter(x => x.group === e.group);
      const group = {members: members.map(x => ({unit: {abilities: typeof urAbilitiesOn === "function" ? urAbilitiesOn(x.unit,x) : x.unit.abilities}}))};
      const f = bdUnitFacts(e, gap, name, group, dets);
      const o = out.find(x => x.name === f.name && x.how === f.how && x.dsCharge === f.dsCharge && x.advance?.source === f.advance?.source);
      if (o) o.n++; else out.push({...f, n: 1});
    }
    return out;
  };
  return {name, gap, note: L.note, objs, a: side(MATCH.a, "a"), b: side(MATCH.b, "b")};
}
function boardTextAos(s, B) {
  if (!B.name) return `BOARD: battleplan not given${s.lay ? ` ("${s.lay}" not recognised)` : ""}. Battleplans this season: ${Object.keys(DEPLOYAOS).join(", ")}.`;
  const pc = v => Math.round(v * 100) + "%";
  const line = (f, xs) => `${f}: ${xs.filter(x => x.charge1 > 0 || x.shoot1 || x.dsCharge != null || x.start === null).slice(0, 12).map(x => `${x.name}${x.n > 1 ? " x" + x.n : ""} (Move ${x.M}"${x.rng ? `, ${x.rng}" ranged` : ""}) ${x.charge1 > 0 ? `turn-1 charge ${pc(x.charge1)}` : "no turn-1 charge"}${x.shoot1 ? ", can shoot the enemy's front line turn 1" : ""}${x.dsCharge != null ? `, charge after arriving from reserve ${pc(x.dsCharge)}` : ""}`).join("; ") || "nothing reaches the enemy on turn 1"}.`;
  return `BOARD FACTS (${B.name}; ${BOARD_AOS.src}; computed by the page, tag [Maths]): 60" x 44" battlefield. ${B.note} Territories are ${B.tgap}" apart at the closest; because units deploy more than 9" from enemy territory, the two armies start at least ${B.gap}" apart. The players roll off to pick territories, so "territory A/B" is not fixed to either player.
Objectives, distance from where territory A / territory B can deploy: ${B.objs.map(o => `${o.n} ${o.a}" / ${o.d}"`).join("; ")} (contested within 3").
Turn-1 threats (open ground, going first, no run; charge is 2D6 and must end within 1/2", so it needs 2D6 >= gap - Move - 0.5; abilities that set a unit up more than 9" from all enemy units need a 9):
${line(s.fa, B.a)}
${line(s.fb, B.b)}
Terrain, bases, screens and pre-battle moves change these; treat them as the best case.`;
}
function boardText(s) {
  const B = boardFacts(s); if (!B) return ""; if (B.aos) return boardTextAos(s, B);
  if (!B.name) return `BOARD: deployment not given${s.lay ? ` ("${s.lay}" not recognised)` : ""}. Deployments in this mission deck: ${Object.keys(DEPLOY40K).join(", ")}.`;
  const pc = v => Math.round(v * 100) + "%";
  const line = (f, xs) => `${f}: ${xs.filter(x => x.charge1 > 0 || x.shoot1 || x.dsCharge != null).slice(0, 12).map(x => `${x.name}${x.n > 1 ? " x" + x.n : ""} (M${x.M}"${x.moveUp ? ` with +${x.moveUp.n}" from ${x.moveUp.source}` : ""}${x.rng ? `, ${x.rng}" guns` : ""}) ${x.start === null ? x.how : x.charge1 > 0 ? `turn-1 charge ${pc(x.charge1)} ${x.how}` : "no turn-1 charge" + (/\(stated\)/.test(x.how) ? ` (${x.how.split(";")[0]})` : "")}${x.shoot1 ? ", can shoot into the enemy zone turn 1" : ""}${x.dsCharge != null ? `, Deep Strike charge ${pc(x.dsCharge)}` : ""}`).join("; ") || "no unit threatens the enemy zone on turn 1"}.`;
  const advLine = (f, xs) => { const v = xs.filter(x => x.advance); return v.length ? `\n${f}, advancing first (D6, then a 2D6 charge): ${v.map(x => `${x.name} ${pc(x.advance.p)} ${x.advance.always ? `(${x.advance.source})` : `only with ${x.advance.source}`}`).join("; ")}.` : ""; };
  return `BOARD FACTS (${B.name}; ${BOARD.src}; computed by the page, tag [Maths]): ${B.note} 44" x 60" table. Closest gap between deployment zones: ${B.gap}".
Objectives, distance from the attacker's zone / defender's zone: ${B.objs.map(o => `${o.n} ${o.a}" / ${o.d}"`).join("; ")} (control range 3").
Turn-1 threats (open ground, edge of zone to edge of zone, going first, no advance; 2" engagement range; charge target must be within the rolled distance after movement; no subtraction for engagement range):
${line(s.fa, B.a)}${advLine(s.fa, B.a)}
${line(s.fb, B.b)}${advLine(s.fb, B.b)}
Terrain, models' bases and blocking units change these; treat them as the best case.`;
}
function boardHtmlAos(s, B) {
  if (!B.name) return `<p class="src">Pick a battleplan (e.g. "Into the Fire") in "Battleplan" to see distances and turn-1 threats.</p>`;
  const L = DEPLOYAOS[B.name], sx = 4, W = 60 * sx, H = 44 * sx, cls = {A: "bdA", D: "bdD", N: "bdN"};
  const blocks = L.rows.flatMap((r, ry) => [...r].map((c, cx) => c === "N" ? "" : `<rect class="${cls[c]}" x="${cx * 15 * sx}" y="${ry * 11 * sx}" width="${15 * sx}" height="${11 * sx}"/>`)).join("");
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="bdsvg bdaos" role="img" aria-label="${esc(B.name)} battleplan map"><rect class="bdtab" x="0" y="0" width="${W}" height="${H}"/>${blocks}${L.obj.map(([n, x, y, k]) => `<circle class="bdobj" cx="${x * sx}" cy="${y * sx}" r="${3 * sx}"><title>${esc(n)}</title></circle><text class="bdlbl" x="${x * sx}" y="${y * sx + 4}" text-anchor="middle">${k}</text>`).join("")}</svg>`;
  const pc = v => Math.round(v * 100) + "%";
  const tbl = (f, xs) => `<h4>${esc(f)}</h4><div class="scroll"><table><thead><tr><th>Unit</th><th class="num">Turn-1 charge</th><th>Shoots T1</th><th class="num">Charge from reserve</th><th class="num">Reaches nearest objective outside its territory</th></tr></thead><tbody>${xs.map(x => `<tr><td>${esc(x.name)}${x.n > 1 ? ` <b>×${x.n}</b>` : ""} <span class="src">Move ${x.M}"</span></td><td class="num">${x.charge1 ? pc(x.charge1) : "–"}</td><td>${x.shoot1 ? "yes" : "–"}</td><td class="num">${x.dsCharge != null ? pc(x.dsCharge) : "–"}</td><td class="num">${x.objTurn ? "turn " + x.objTurn : "–"}</td></tr>`).join("")}</tbody></table></div>`;
  return `<div class="bdwrap"><div>${svg}<p class="src">${esc(B.note)} Red and blue: the two territories (players roll off to choose); circles show each objective's 3" range. SS Sun Seekers, GL Golden Lions, HH Heldenhain, SC Scions of the Comet.</p></div><div><p><b>Armies start at least ${B.gap}" apart</b> <span class="src">(territories ${B.tgap}" apart; deploy more than 9" from enemy territory)</span></p><ul class="plan">${B.objs.map(o => `<li>${esc(o.n)}: ${o.a}" from territory A's deployment, ${o.d}" from territory B's</li>`).join("")}</ul></div></div>
    ${tbl(s.fa + " (territory A)", B.a)}${tbl(s.fb + " (territory B)", B.b)}
    <p class="src">Open ground, going first without running; charge is 2D6 and must end within 1/2". Terrain, bases and screens change these, so treat them as best cases. Map from ${esc(BOARD_AOS.src)}.</p>`;
}
function boardHtml(s) {
  const B = boardFacts(s); if (!B) return ""; if (B.aos) return boardHtmlAos(s, B);
  if (!B.name) return `<p class="src">Enter the deployment (e.g. "Search and Destroy") in "Battleplan / terrain" to see distances and turn-1 threats.</p>`;
  const L = DEPLOY40K[B.name], sx = 4, W = BOARD.W * sx, H = BOARD.H * sx;
  const poly = (z, cls) => `<polygon class="${cls}" points="${z.poly.map(([x, y]) => `${x * sx},${y * sx}`).join(" ")}"/>`;
  const cut = L.A.cut ? `<circle class="bdmid" cx="${L.A.cut[0] * sx}" cy="${L.A.cut[1] * sx}" r="${L.A.cut[2] * sx}"/>` : "";
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="bdsvg" role="img" aria-label="${esc(B.name)} deployment map"><rect class="bdtab" x="0" y="0" width="${W}" height="${H}"/>${poly(L.A, "bdA")}${poly(L.D, "bdD")}${cut}${L.obj.map(([n, x, y]) => `<circle class="bdobj" cx="${x * sx}" cy="${y * sx}" r="${3 * sx}"><title>${esc(n)}</title></circle><circle class="bdobjc" cx="${x * sx}" cy="${y * sx}" r="5"/>`).join("")}</svg>`;
  const pc = v => Math.round(v * 100) + "%";
  const tbl = (f, xs) => `<h4>${esc(f)}</h4><div class="scroll"><table><thead><tr><th>Unit</th><th class="num">Turn-1 charge</th><th>Shoots into zone T1</th><th class="num">Deep Strike charge</th><th class="num">Reaches centre</th></tr></thead><tbody>${xs.map(x => `<tr><td>${esc(x.name)}${x.n > 1 ? ` <b>×${x.n}</b>` : ""} <span class="src">M${x.M}"${x.moveUp ? ` (+${x.moveUp.n}" ${esc(x.moveUp.source)})` : ""}${x.how !== "from its deployment zone" ? " · " + esc(x.how) : ""}${x.advance ? ` · turn-1 charge ${pc(x.advance.p)} advancing first, ${x.advance.always ? "" : "only with "}${esc(x.advance.source)}` : ""}</span></td><td class="num">${x.charge1 ? pc(x.charge1) : "–"}</td><td>${x.shoot1 ? "yes" : "–"}</td><td class="num">${x.dsCharge != null ? pc(x.dsCharge) : "–"}</td><td class="num">${x.centreTurn ? "turn " + x.centreTurn : "–"}</td></tr>`).join("")}</tbody></table></div>`;
  return `<div class="bdwrap"><div>${svg}<p class="src">${esc(B.note)} Red: attacker, blue: defender; circles show each objective's 3" control range.</p></div><div><p><b>Closest gap between zones: ${B.gap}"</b></p><ul class="plan">${B.objs.map(o => `<li>${esc(o.n)}: ${o.a}" from the attacker's zone, ${o.d}" from the defender's</li>`).join("")}</ul></div></div>
    ${tbl(s.fa, B.a)}${tbl(s.fb, B.b)}
    <p class="src">Open ground, zone edge to zone edge, going first; the main figure is without advancing; 2" engagement range; ordinary Deep Strike is more than 8" away and normally requires a 9+ charge roll. Terrain, bases and screens change these, so treat them as best cases. Map from ${esc(BOARD.src)}.</p>`;
}
