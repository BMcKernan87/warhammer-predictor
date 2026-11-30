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

function bdInPoly(p, x, y) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function bdOnEdge(p, x, y) { for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, ay] = p[j], [bx, by] = p[i], l = Math.hypot(bx - ax, by - ay), t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l * l))); if (Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y) < 1e-6) return true; } return false; }
function bdIn(z, x, y) { if (!(bdInPoly(z.poly, x, y) || bdOnEdge(z.poly, x, y))) return false; return !(z.cut && Math.hypot(x - z.cut[0], y - z.cut[1]) < z.cut[2]); }
// boundary points of a zone, sampled every 0.25"
const BD_CACHE = {};
function bdEdge(name, key) {
  const k = name + key; if (BD_CACHE[k]) return BD_CACHE[k];
  const z = DEPLOY40K[name][key], st = 0.25, pts = [];
  for (let x = 0; x <= BOARD.W + 1e-9; x += st) for (let y = 0; y <= BOARD.H + 1e-9; y += st) {
    if (!bdIn(z, x, y)) continue;
    if ([[st, 0], [-st, 0], [0, st], [0, -st]].some(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && nx <= BOARD.W && ny >= 0 && ny <= BOARD.H && !bdIn(z, nx, ny); })) pts.push([x, y]);
  }
  return (BD_CACHE[k] = pts);
}
function bdGap(name) { // closest distance between the two deployment zones
  if (BD_CACHE[name + "gap"]) return BD_CACHE[name + "gap"];
  const a = bdEdge(name, "A"), d = bdEdge(name, "D"); let m = 1e9;
  for (const [x1, y1] of a) for (const [x2, y2] of d) { const v = Math.hypot(x1 - x2, y1 - y2); if (v < m) m = v; }
  return (BD_CACHE[name + "gap"] = Math.round(m * 10) / 10);
}
function bdToPoint(name, key, x, y) { const z = DEPLOY40K[name][key]; if (bdIn(z, x, y)) return 0; let m = 1e9; for (const [px, py] of bdEdge(name, key)) m = Math.min(m, Math.hypot(px - x, py - y)); return Math.round(m * 10) / 10; }
const bdP2D6 = need => { if (need <= 2) return 1; if (need > 12) return 0; let c = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= need) c++; return c / 36; };
function bdLayout(lay) { const k = Object.keys(DEPLOY40K).find(n => String(lay || "").toLowerCase().includes(n.toLowerCase())); return k || null; }

// what each unit can reach: turn-1 charge and shooting from deployment, Scouts/Infiltrators/Deep Strike, objective timing
function bdUnitFacts(e, gap, name) {
  const u = e.unit, m = (u.models || [])[0] || {}, M = parseInt(m.M) || 0, ab = (u.abilities || []).map(a => (a.name || "") + " " + (a.text || "")).join(" | ");
  const scouts = (ab.match(/scouts (\d+)/i) || [])[1], infil = /infiltrators/i.test(ab), ds = /deep strike/i.test(ab);
  const ranges = (u.weapons || []).filter(w => w.type !== "Melee").map(w => parseInt(w.range) || 0), rng = ranges.length ? Math.max(...ranges) : 0;
  let start = gap, how = "from its deployment zone";
  if (infil) { start = Math.min(start, BOARD.dsGap + 0.01); how = "deployed as Infiltrators (more than 8\" away)"; }
  if (scouts) { const v = Math.max(BOARD.dsGap + 0.01, gap - +scouts); if (v < start) { start = v; how = `after a ${scouts}" Scouts move`; } }
  const need = Math.ceil(start - M - BOARD.er);
  const c = {name: u.name, M, rng, how, start: Math.round(start * 10) / 10,
    charge1: M ? bdP2D6(need) : 0, shoot1: rng ? M + rng >= start : false,
    dsCharge: ds ? bdP2D6(Math.ceil(BOARD.dsGap + 0.01 - BOARD.er)) : null};
  if (name) { const dc = bdToPoint(name, "A", 22, 30); c.centreTurn = M ? Math.max(1, Math.ceil(Math.max(0, dc - 3) / M)) : null; }
  return c;
}
function boardFacts(s) {
  if (GAME !== "40k") return null;
  const name = bdLayout(s.lay); if (!name) return {name: null};
  const L = DEPLOY40K[name], gap = bdGap(name);
  const objs = L.obj.map(([n, x, y]) => ({n, a: bdToPoint(name, "A", x, y), d: bdToPoint(name, "D", x, y)}));
  // identical datasheets are listed once with a count
  const side = m => { const out = []; for (const e of (m && m.found ? m.found.filter(e => e.role !== "leader") : [])) { const f = bdUnitFacts(e, gap, name), o = out.find(x => x.name === f.name && x.how === f.how); if (o) o.n++; else out.push({...f, n: 1}); } return out; };
  return {name, gap, note: L.note, objs, a: side(MATCH.a), b: side(MATCH.b)};
}
function boardText(s) {
  const B = boardFacts(s); if (!B) return "";
  if (!B.name) return `BOARD: deployment not given${s.lay ? ` ("${s.lay}" not recognised)` : ""}. Deployments in this mission deck: ${Object.keys(DEPLOY40K).join(", ")}.`;
  const pc = v => Math.round(v * 100) + "%";
  const line = (f, xs) => `${f}: ${xs.filter(x => x.charge1 > 0 || x.shoot1 || x.dsCharge != null).slice(0, 12).map(x => `${x.name}${x.n > 1 ? " x" + x.n : ""} (M${x.M}"${x.rng ? `, ${x.rng}" guns` : ""}) ${x.charge1 > 0 ? `turn-1 charge ${pc(x.charge1)} ${x.how}` : "no turn-1 charge"}${x.shoot1 ? ", can shoot into the enemy zone turn 1" : ""}${x.dsCharge != null ? `, Deep Strike charge ${pc(x.dsCharge)}` : ""}`).join("; ") || "no unit threatens the enemy zone on turn 1"}.`;
  return `BOARD FACTS (${B.name}; ${BOARD.src}; computed by the page, tag [Maths]): ${B.note} 44" x 60" table. Closest gap between deployment zones: ${B.gap}".
Objectives, distance from the attacker's zone / defender's zone: ${B.objs.map(o => `${o.n} ${o.a}" / ${o.d}"`).join("; ")} (control range 3").
Turn-1 threats (open ground, edge of zone to edge of zone, going first, no advance; 2" engagement range; charge needs 2D6 >= distance - move - 2):
${line(s.fa, B.a)}
${line(s.fb, B.b)}
Terrain, models' bases and blocking units change these; treat them as the best case.`;
}
function boardHtml(s) {
  const B = boardFacts(s); if (!B) return `<p class="src">Board maps for Age of Sigmar battleplans aren't included yet.</p>`;
  if (!B.name) return `<p class="src">Enter the deployment (e.g. "Search and Destroy") in "Battleplan / terrain" to see distances and turn-1 threats.</p>`;
  const L = DEPLOY40K[B.name], sx = 4, W = BOARD.W * sx, H = BOARD.H * sx;
  const poly = (z, cls) => `<polygon class="${cls}" points="${z.poly.map(([x, y]) => `${x * sx},${y * sx}`).join(" ")}"/>`;
  const cut = L.A.cut ? `<circle class="bdmid" cx="${L.A.cut[0] * sx}" cy="${L.A.cut[1] * sx}" r="${L.A.cut[2] * sx}"/>` : "";
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="bdsvg" role="img" aria-label="${esc(B.name)} deployment map"><rect class="bdtab" x="0" y="0" width="${W}" height="${H}"/>${poly(L.A, "bdA")}${poly(L.D, "bdD")}${cut}${L.obj.map(([n, x, y]) => `<circle class="bdobj" cx="${x * sx}" cy="${y * sx}" r="${3 * sx}"><title>${esc(n)}</title></circle><circle class="bdobjc" cx="${x * sx}" cy="${y * sx}" r="5"/>`).join("")}</svg>`;
  const pc = v => Math.round(v * 100) + "%";
  const tbl = (f, xs) => `<h4>${esc(f)}</h4><div class="scroll"><table><thead><tr><th>Unit</th><th class="num">Turn-1 charge</th><th>Shoots into zone T1</th><th class="num">Deep Strike charge</th><th class="num">Reaches centre</th></tr></thead><tbody>${xs.map(x => `<tr><td>${esc(x.name)}${x.n > 1 ? ` <b>×${x.n}</b>` : ""} <span class="src">M${x.M}"${x.how !== "from its deployment zone" ? " · " + esc(x.how) : ""}</span></td><td class="num">${x.charge1 ? pc(x.charge1) : "–"}</td><td>${x.shoot1 ? "yes" : "–"}</td><td class="num">${x.dsCharge != null ? pc(x.dsCharge) : "–"}</td><td class="num">${x.centreTurn ? "turn " + x.centreTurn : "–"}</td></tr>`).join("")}</tbody></table></div>`;
  return `<div class="bdwrap"><div>${svg}<p class="src">${esc(B.note)} Red: attacker, blue: defender; circles show each objective's 3" control range.</p></div><div><p><b>Closest gap between zones: ${B.gap}"</b></p><ul class="plan">${B.objs.map(o => `<li>${esc(o.n)}: ${o.a}" from the attacker's zone, ${o.d}" from the defender's</li>`).join("")}</ul></div></div>
    ${tbl(s.fa, B.a)}${tbl(s.fb, B.b)}
    <p class="src">Open ground, zone edge to zone edge, going first without advancing; 2" engagement range; Deep Strike arrives more than 8" away. Terrain, bases and screens change these, so treat them as best cases. Map from ${esc(BOARD.src)}.</p>`;
}
