/* Reminders tab: turn checklists for 40K and Age of Sigmar.
   Uses the page's own rules files (rulesFor), list parser (matchUnits) and helpers (esc, norm). No AI.
   The only tournament data is each matched unit's share of real lists (unitShare in index.html). */
(function () {
  "use strict";
  const q = id => document.getElementById(id);
  const KEY = "rem40k-v1", USED = "rem40k-used-v1";
  const PH = [["pre", "Before the battle"], ["cmd", "Command phase"], ["mov", "Movement phase"], ["sht", "Shooting phase"], ["chg", "Charge phase"], ["fgt", "Fight phase"], ["end", "End of turn"], ["any", "When triggered"], ["aura", "Always on"]];
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let S = load(KEY, {f: "Orks", d: "", list: "", turn: "your", strats: true, aura: true});
  if (!Array.isArray(S.dets)) {
    S.dets = String(S.d || "").split(" + ").filter(Boolean);
    delete S.d;
    S.detect = true; // restore multiple names in lists saved by the single-selector version
  }
  let used = load(USED, {});
  let busy = 0;

  // ---------- classify a rule into phases and whose turn ----------
  const AP = "[’']";
  function phasesOf(t) {
    // "until the end of the turn" is a duration, not an end-of-turn trigger
    const s = String(t || "").replace(/until the end of (the|that|your|this) (turn|phase|battle round)/gi, ""), out = new Set();
    if (/declare battle formations|deploy armies|(both|all) (players|armies) (have )?(deployed|deploy)|before the battle|start of the (first )?battle(?![- ]?(round|shock))|redeploy|\bscouts\b|infiltrators/i.test(s)) out.add("pre");
    if (/command phase|start of (the|each|a|every) battle round/i.test(s)) out.add("cmd");
    if (/movement phase/i.test(s)) out.add("mov");
    if (/shooting phase/i.test(s)) out.add("sht");
    if (/charge phase/i.test(s)) out.add("chg");
    if (/fight phase/i.test(s)) out.add("fgt");
    if (new RegExp(`end of (the |your |your opponent${AP}s |each |either player${AP}s |a |the opponent${AP}s )?turn|end of the battle round`, "i").test(s)) out.add("end");
    if (/\bany phase\b/i.test(s)) out.add("any");
    if ([...out].some(p => p !== "pre")) return out;
    // nothing names a phase: infer from what the rule touches. "made a charge move this turn" is a condition, not a trigger.
    const c = s.replace(/(made|makes|ended) a charge move this turn/gi, "");
    // defensive rules ("attacks that target this unit…") apply all the time
    const defensive = /allocated to|\battacks? (that )?targets? (this|that|the bearer|a friendly|your|an? \w+ unit from your army)\b|\bwhen an attack targets\b/i.test(c) && !/\bthis (unit|model)[’']s (\w+ )?attacks\b/i.test(c);
    if (!defensive && /\b(makes? an attack|makes? attacks|attacks (have|can)|attacks? (made|that target))\b/i.test(c)) {
      const mel = /melee/i.test(c), rng = /ranged|shoot/i.test(c);
      if (rng || !mel) out.add("sht"); if (mel || !rng) out.add("fgt");
    }
    if (/advance|fall back|normal move|ingress|reserves|deep strike/i.test(c)) out.add("mov");
    if (/selected to shoot|\bshoots?\b/i.test(c) || (!defensive && /ranged attack|ranged weapon/i.test(c))) out.add("sht");
    if (/charge (move|roll)|declares? a charge|eligible to charge/i.test(c)) out.add("chg");
    if (/selected to fight|fights first|pile.in|consolidat/i.test(c) || (!defensive && /melee attack|melee weapon/i.test(c))) out.add("fgt");
    if (!out.size && /destroyed|battle-shock|mortal wound|stratagem/i.test(s)) out.add("any");
    if (!out.size) out.add("aura");
    return out;
  }
  function turnOf(t) {
    const s = String(t || "");
    const opp = new RegExp(`opponent${AP}s (\\w+ )?(phase|turn)`, "i").test(s);
    const mine = /\byour (?!opponent)(\w+ )?(phase|turn)\b/i.test(s);
    return opp && !mine ? "opp" : mine && !opp ? "your" : "either";
  }
  const STRAT_PH = {command: "cmd", movement: "mov", shooting: "sht", charge: "chg", fight: "fgt", any: "any"};
  function stratPhases(p) { const out = new Set(); String(p || "").toLowerCase().replace(/ phase/g, "").split(/ or |,|\//).forEach(x => { const k = STRAT_PH[x.trim()]; if (k) out.add(k); }); return out.size ? out : new Set(["any"]); }
  // core abilities that come as a bare name
  const CORE = [[/^deep strike/i, ["mov"], "your"], [/^(infiltrators|scouts)/i, ["pre"], "either"], [/^fights first/i, ["fgt"], "either"],
    [/^deadly demise/i, ["any"], "either"], [/^firing deck/i, ["sht"], "your"], [/^(feel no pain|stealth|lone operative|hover)/i, ["aura"], "either"]];
  const SKIP = /^(leader|support|damaged\b|super-heavy walker)/i;

  // ---------- timing: whose turn and which step of the phase ----------
  const kname = s => String(s || "").replace(/[’‘]/g, "'").replace(/[‐-–]/g, "-").toLowerCase().replace(/\s+/g, " ").trim();
  const PHN = {cmd: "command", mov: "movement", sht: "shooting", chg: "charge", fgt: "fight"};
  // a stratagem section; newer cards say TRIGGER where older ones say WHEN
  const part = (t, k) => { const m = String(t || "").match(new RegExp((k === "WHEN" ? "(?:WHEN|TRIGGER)" : k) + ":\\s*([\\s\\S]*?)(?=\\b(?:WHEN|TRIGGER|TARGET|EFFECT|RESTRICTIONS):|$)", "i")); return m ? m[1] : ""; };
  // "At the end of your opponent's Movement phase" -> end; anything else -> during
  function stepOf(t, ph) {
    const n = PHN[ph]; if (!n) return "during";
    const s = String(t || "").replace(/until the end of[^.;]*/gi, "");
    // "Start of your Movement or Charge phase" counts for both; tolerate "opponents" without the apostrophe
    const who = `(?:the |your |your opponent${AP}?s |the opponent${AP}?s |an? |each |either player${AP}?s |any )?`;
    const m = s.match(new RegExp(`\\b(?<!\\/)(start|end) of ${who}(?:\\w+ or )?${n}(?: or \\w+)? phase`, "i"));
    if (m) return m[1].toLowerCase();
    // the Reinforcements step is marked "start" in the hand-checked data; the Battle-shock step stays "during"
    if (ph === "mov" && /\bstart of (?:the |your |your opponent[’']?s )?reinforcements step/i.test(s)) return "start";
    return "during";
  }
  // whose turn a WHEN line names for one phase: "Your opponent's Shooting phase or the Fight phase" -> sht: opp, fgt: either
  function whenTurn(when, ph) {
    const n = PHN[ph]; if (!n) return "";
    const m = String(when || "").match(new RegExp(`\\b(your opponent${AP}?s|the opponent${AP}?s|opponent${AP}?s|your|the|either player${AP}?s|each|an?|any)\\s+(?:\\w+${AP}s\\s+)?${n} phase`, "i"));
    // a bare "Fight phase, just after …" at the start of the line names no player: either turn
    if (!m) return new RegExp(`^\\s*${n} phase\\b`, "i").test(String(when || "")) ? "either" : "";
    const w = m[1].toLowerCase();
    return /opponent/.test(w) ? "opp" : w === "your" ? "your" : "either";
  }
  // for "either player's turn" stratagems: is the shooting use defensive (opponent's turn) or offensive (your turn)?
  function attackSide(t) {
    const s = part(t, "WHEN") + " " + part(t, "TARGET");
    if (/selected as the target|has selected its targets|selected (one or more of )?(your|that|this) units? as (the )?targets?|targets? (one|a|that) unit from your army|attack is allocated|allocated to/i.test(s)) return "def";
    if (/selected to (shoot|fight)|not been selected to (shoot|fight)|has (shot|fought)|makes? (an )?attacks?|selected (its|their) targets?/i.test(s)) return "off";
    return "";
  }
  // which units a stratagem can target: the army's own keywords named in its TARGET line
  // (or, on TRIGGER cards, the EFFECT sentence that picks "one unit from your army").
  // "One ORKS INFANTRY or ORKS MOUNTED unit" -> [["orks","infantry"],["orks","mounted"]]; any one group must fit.
  const VOC = new WeakMap(), vocabOf = rules => VOC.get(rules) || VOC.set(rules, [...new Set(rules.units.flatMap(u => (u.keywords || []).concat(u.name).map(kname)))].sort((a, b) => b.length - a.length)).get(rules);
  const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function targetKeys(t, vocab) {
    let s = part(t, "TARGET");
    if (!s) { const e = part(t, "EFFECT").split(/(?<=\.)\s/)[0] || ""; if (/from your army/i.test(e)) s = e; }
    s = s.split(/\b(?:units?|models?)\b/i)[0];  // only the phrase naming the target, not other units it mentions
    s = s.replace(/\(?\bexcluding\b[^).;]*\)?/gi, "").replace(/\bnon-[\w-]+/gi, "");
    if (!s.trim() || !vocab) return null;
    let unknown = false;
    const groups = s.split(/\bor\b|,|\//i).map(raw => {
      const got = []; let chunk = kname(raw);
      for (const k of vocab) { const re = new RegExp(`(^|[^\\w'])${reEsc(k)}(?![\\w'])`); if (re.test(chunk)) { got.push(k); chunk = chunk.replace(re, "$1 "); } }
      // an ALL-CAPS word that isn't one of the army's keywords (e.g. a typo like "CHAPLIN"): don't guess
      if (!got.length && /\b[A-Z][A-Z'’-]{2,}\b/.test(raw)) unknown = true;
      return got;
    }).filter(g => g.length);
    return groups.length && !unknown ? groups : null;
  }
  const hasKw = (u, k) => (u.keywords || []).some(x => kname(x) === kname(k));
  const ranged = u => (u.weapons || []).some(w => /ranged/i.test(w.type || ""));
  const fitsRuns = (u, groups) => { const ks = new Set((u.keywords || []).concat(u.name).map(kname)); return groups.some(g => g.every(k => ks.has(k))); };
  // core stratagems (11th edition), summaries from the BMcKernan87 reminders repo
  const CORE_STRATS = [
    {name: "Command Re-roll", cp: "1", win: {any: ["either", "during"]}, text: "After an eligible Advance, Charge, Damage, Hazard, Hit, Save, Wound or weapon attack-count roll, re-roll one die (all dice for a Charge roll). Never re-roll a die twice. Battle-shock rolls are ineligible."},
    {name: "Insane Bravery", cp: "1", win: {cmd: ["your", "during"]}, text: "During the Battle-shock step of your Command phase, just before rolling battle-shock, automatically pass the test for a unit that is not already battle-shocked. Once per battle."},
    {name: "Rapid Ingress", cp: "1", win: {mov: ["opp", "end"]}, need: u => !hasKw(u, "Aircraft"), text: "End of the opposing Movement phase: an eligible non-Aircraft unit in Strategic Reserves makes an ingress move. Not in battle round one."},
    {name: "Fire Overwatch", cp: "1", win: {mov: ["opp", "end"]}, need: u => !hasKw(u, "Titanic") && ranged(u), text: "End of opponent's Movement phase: select an unengaged non-Titanic unit. Snap shoot one visible legal enemy within 24\". Normally only unmodified 6s hit; these are not critical hits. Hit rolls cannot be re-rolled. The firing unit cannot start an action for the rest of the phase. No Charge-phase Fire Overwatch."},
    {name: "Smokescreen", cp: "1", win: {sht: ["opp", "start"]}, need: u => hasKw(u, "Smoke"), text: "At the start of the opponent's Shooting phase, select a Smoke unit. It gains cover this phase. A target gains cover against an attacker if models in the Smoke unit stop that target being fully visible to the attacker."},
    {name: "Explosives", cp: "1", win: {sht: ["your", "during"]}, need: u => hasKw(u, "Explosives") || hasKw(u, "Grenades"), text: "In your Shooting phase choose a friendly unengaged unit eligible to shoot that did not Advance this turn. Choose an Explosives or Grenades model in it and a visible unengaged enemy within 8\" of that model. Roll six dice. Each 4+ inflicts one mortal wound on that enemy."},
    {name: "Crushing Impact", cp: "1", win: {chg: ["your", "during"]}, need: u => (hasKw(u, "Vehicle") || hasKw(u, "Monster")) && !hasKw(u, "Aircraft") && !hasKw(u, "Fortification"), text: "In your Charge phase, just after a Monster or Vehicle unit ends its charge move, pick an enemy engaged with it. Choose one model in the charging unit engaged with that enemy and roll dice equal to its Toughness: each 1 deals your unit a mortal wound; each 5+ deals the enemy one. Maximum six mortal wounds to either unit."},
    {name: "Heroic Intervention", cp: "1 (+1)", win: {chg: ["opp", "end"]}, need: u => !hasKw(u, "Aircraft") && !hasKw(u, "Fortification") && (!hasKw(u, "Vehicle") || hasKw(u, "Character") || hasKw(u, "Walker")), text: "At the end of the enemy Charge phase, an unengaged eligible unit within 12\" may charge. Choose the mode before the charge roll. Leap to Defend targets only enemies that charged this phase and are within the charge's maximum distance. Spend 1 more CP for Into the Fray: cap the modified charge roll at 6, then target any eligible enemy within both 6\" and the charge's maximum distance. Vehicles qualify only if Character or Walker."},
    {name: "Epic Challenge", cp: "1", win: {fgt: ["either", "during"]}, need: u => hasKw(u, "Character"), text: "Just after choosing a Character unit to fight, choose one Character model in it; that model's melee weapons gain Precision for this phase."},
    {name: "Counteroffensive", cp: "2", win: {fgt: ["opp", "during"]}, text: "In the opposing Fight phase, after an enemy unit resolves its attacks, choose a friendly unit eligible to fight. It gains Fights First for the phase and must be your next unit selected to fight."}
  ];
  let TIM = null, timP = null;
  const timings = () => timP || (timP = fetch("timings_40k.json").then(r => r.ok ? r.json() : null).catch(() => null).then(j => {
    // unit lists are stored as indexes into one name list per army
    if (j && j.units) for (const [fac, d] of Object.entries(j.strats || {})) for (const v of Object.values(d)) if (v.units) v.units = v.units.map(i => typeof i === "number" ? j.units[fac][i] : i);
    return (TIM = j);
  }));

  // ---------- build the reminder items ----------
  function build(rules, m, detNames, faction = S.f) {
    const items = [], add = (kind, name, src, text, phases, turn, extra = {}) => {
      const win = extra.win || Object.fromEntries([...phases].map(p => [p, [turn, stepOf(kind === "Stratagem" ? part(text, "WHEN") || text : text, p)]]));
      items.push({kind, name, src, text: String(text || ""), once: /once per (?:battle|game)\b(?![ -]round)/i.test(name + " " + text), ...extra, win, phases: Object.keys(win)});
    };
    const units = new Map();
    for (const e of (m ? m.found : [])) { const u = units.get(e.unit.name); if (u) u.n++; else units.set(e.unit.name, {unit: e.unit, n: 1}); }
    const listed = [...units.values()].map(x => x.unit);
    // true when a list is loaded and none of its units can use the rule
    const noUnit = test => listed.length > 0 && !listed.some(test);
    // hand-checked stratagems: the rules file's army (e.g. Space Marines), then the chosen chapter's own (e.g. Black Templars)
    // army names are matched loosely ("Emperor’s Children" in the rules data vs "Emperor's Children")
    const st = Object.fromEntries(Object.entries((TIM && TIM.strats) || {}).map(([a, v]) => [kname(a), v]));
    const at = a => st[kname(a)] || {};
    // chapters share the Space Marines rules file (id "SM") and can take every Space Marine detachment
    const cur = Object.assign({}, rules.id === "SM" ? at("Space Marines") : {}, at(rules.faction), kname(faction) !== kname(rules.faction) ? at(faction) : {});
    // army rule: Faction abilities, once
    const fac = new Map();
    for (const u of (units.size ? [...units.values()].map(x => x.unit) : rules.units)) for (const a of u.abilities || []) if (a.type === "Faction" && a.text && !fac.has(a.name)) fac.set(a.name, a.text);
    for (const [n, t] of fac) add("Army rule", n, rules.faction, t, phasesOf(t), turnOf(t));
    // detachment rules, stratagems and enhancements
    for (const dn of detNames) {
      const d = (rules.detachments || []).find(x => x.name === dn); if (!d) continue;
      const un = d.source ? " (from " + d.source + ")" : "";
      for (const a of d.abilities || []) add("Detachment", a.name, d.name + un, a.text, phasesOf(a.text), turnOf(a.text), {unverified: !!d.source});
      // a few stratagems have no detachment in the data; their type still names it ("Auxiliary Cadre Stratagem")
      // ("Eradication Cohort – Wargear Stratagem" names it too)
      for (const s of (rules.stratagems || []).filter(x => (x.detachment || String(x.type || "").replace(/\s+[–-]\s+.*$/, "").replace(/ Stratagem$/i, "")) === d.name)) {
        const tn = /opponent/i.test(s.turn || "") ? "opp" : /either/i.test(s.turn || "") ? "either" : "your";
        const c = cur[kname(d.name) + "|" + kname(s.name)], extra = {cp: s.cp};
        if (c) {
          extra.win = c.win; extra.checked = true;
          if (c.units) extra.noUnit = noUnit(u => c.units.some(n => kname(n) === kname(u.name)));
        } else {
          const ph = stratPhases(s.phase), when = part(s.text, "WHEN") || s.text;
          const side = tn === "either" ? attackSide(s.text) : "";
          // the WHEN line's own wording beats the card's coarse turn field: "Your opponent's Shooting phase or the Fight phase"
          // is opponent's turn for shooting, and either turn for fighting (both players fight in every Fight phase)
          extra.win = Object.fromEntries([...ph].map(p => {
            const wt = whenTurn(when, p);
            const turn = wt && wt !== "either" ? wt : wt === "either" && p === "fgt" ? "either" : p === "sht" && side ? (side === "def" ? "opp" : "your") : tn;
            return [p, [turn, stepOf(when, p)]];
          }));
          const runs = targetKeys(s.text, vocabOf(rules)); if (runs) extra.noUnit = noUnit(u => fitsRuns(u, runs));
        }
        add("Stratagem", s.name, d.name, s.text, [], tn, extra);
      }
      const taken = m && m.found.filter(e => e.enh);
      for (const x of (rules.enhancements || []).filter(z => z.detachment === d.name)) {
        const on = taken && taken.find(e => norm(e.enh).includes(norm(x.name)) || norm(x.name).includes(norm(e.enh)));
        if (taken && taken.length && !on) continue;
        add("Enhancement", x.name, on ? "on " + on.unit.name : d.name + " (pick in your list)", x.text, phasesOf(x.text), turnOf(x.text));
      }
    }
    // core stratagems, for every army
    // core turn-sequence rules every army uses (Gain Core CP, Battle-shock, Fight sequence...), from the repo's CORE_11TH
    for (const c of (TIM && TIM.core) || []) add("Core rule", c.name, "Core rules", c.text, [], "either", {win: c.win, checked: true});
    for (const c of CORE_STRATS) add("Core stratagem", c.name, "Core rules", c.text, [], "either", {cp: c.cp, win: c.win, checked: true, noUnit: c.need ? noUnit(c.need) : false});
    // unit abilities for the units in the list
    for (const {unit, n} of units.values()) {
      const src = unit.name + (n > 1 ? " ×" + n : "");
      for (const a of unit.abilities || []) {
        if (a.type === "Faction" || SKIP.test(a.name || "")) continue;
        if (!a.text) { const c = CORE.find(([re]) => re.test(a.name)); add("Unit", a.name, src, "", c ? c[1] : ["aura"], c ? c[2] : "either", {core: true}); continue; }
        add("Unit", a.name, src, a.text, phasesOf(a.text), turnOf(a.text));
      }
    }
    return items;
  }

  // ---------- render ----------
  function para(t) { return esc(t).replace(/\n/g, "<br>"); }
  function lead(it) {
    const t = it.text.replace(/\s+/g, " ").trim();
    if (it.kind === "Stratagem") { const w = t.match(/(?:WHEN|TRIGGER):\s*(.*?)(TARGET:|EFFECT:|$)/i); return w ? "When: " + w[1].trim() : ""; }
    return t.length > 150 ? t.slice(0, 147).replace(/\s\S*$/, "") + "…" : t;
  }
  function itemHtml(it, ph) {
    const id = S.f + "|" + it.kind + "|" + it.name;
    const tag = /stratagem/i.test(it.kind) ? `${esc(it.kind)} · ${esc(it.cp)} CP` : esc(it.kind);
    const w = it.win[ph] || ["either", "during"];
    const turn = w[0] === "opp" ? "Opponent's turn" : w[0] === "your" ? "Your turn" : "";
    const step = PHN[ph] && w[1] !== "during" ? (w[1] === "start" ? "Start of phase" : "End of phase") : "";
    const done = it.once && used[id];
    const cue = S.recall ? "Name the trigger, eligible unit, limits and reason to pass." : lead(it);
    return `<details class="rm-i k-${it.kind.replace(/\W/g, "").toLowerCase()}${done ? " used" : ""}${it.noUnit ? " nounit" : ""}"${S.open && !S.recall ? " open" : ""}><summary><span class="rm-tag">${tag}</span> <b>${esc(it.name)}</b>${step ? ` <span class="chip j rm-step">${step}</span>` : ""}${turn && ph !== "aura" ? ` <span class="chip j">${turn}</span>` : ""}${it.checked && /^(Stratagem|Core rule)$/.test(it.kind) ? ' <span class="gtag rm-chk" title="Timing hand-checked in the BMcKernan87 reminders repo">Checked</span>' : ""}${it.noUnit ? ' <span class="gtag rm-none">No eligible unit found in your list</span>' : ""}${it.unverified ? ' <span class="gtag t-unverified">Faction pack</span>' : ""}<span class="rm-src">${esc(it.src)}</span>${cue ? `<span class="rm-lead">${esc(cue)}</span>` : ""}</summary>`
      + (it.text ? `<p>${para(it.text)}</p>` : `<p class="src">Core rule: see the core rules for its full wording.</p>`)
      + (it.once ? `<label class="rm-used"><input type="checkbox" data-used="${esc(id)}"${done ? " checked" : ""}> Used this game</label>` : "") + `</details>`;
  }
  // Parse a list edit once. Manual additions and removals then survive filters and reloads.
  // A matchup's checked selection takes priority over stale detachment names in its text.
  function selectDetachments(rules, m) {
    const options = (rules.detachments || []).map(d => d.name);
    const clean = raw => String(raw).replace(/\s*(?:[-–—]\s*)?\(?\d+\s*(DP|detachment points?)\)?$/i, "").trim();
    const canonical = raw => {
      const name = clean(raw), alias = detAlias(name);
      return options.find(n => norm(n) === norm(alias)) || name;
    };
    const names = xs => [...new Set(xs.map(canonical).filter(Boolean))];
    const detected = [...(m?.dets || [])];
    // The shared parser accepts multi-line exports. Also preserve missing rules
    // from explicitly labelled selections and accept a plain "A + B + C" line.
    for (const line of S.list.split(/\r?\n/)) {
      const head = line.match(/^\s*detachments?\s*:\s*(.+)$/i);
      if (!head && !line.includes(" + ")) continue;
      const raw = head ? head[1] : line;
      if (options.includes(canonical(raw))) { detected.push(raw); continue; }
      const parts = names(raw.split(/\s+\+\s+|,|\s+and\s+(?=.+\(\d+ Detachment Points?\))/i));
      if (head || parts.every(n => options.includes(n))) detected.push(...parts);
    }
    const parsed = names(detected);
    if (S.detect && (parsed.length || S.parsed?.length) && JSON.stringify(parsed) !== JSON.stringify(S.parsed)) S.dets = parsed;
    S.dets = names(S.dets);
    S.parsed = parsed;
    S.detect = false;
    save(KEY, S);
    const active = S.dets.filter(n => options.includes(n));
    q("rm-dets").innerHTML = S.dets.map((n, i) => {
      const missing = !active.includes(n);
      return `<span class="pin"><button type="button" data-rm-remove="${i}" aria-label="Remove ${esc(n)}${missing ? ", rule unavailable" : ""}">${esc(n)}${missing ? " · rule unavailable" : ""} ×</button></span>`;
    }).join("");
    q("rm-d").innerHTML = '<option value="">Add a detachment…</option>' + options.filter(n => !active.includes(n)).sort((a, b) => a.localeCompare(b)).map(n => `<option>${esc(n)}</option>`).join("");
    return active;
  }

  // AoS uses the selected warscrolls and actual ability phase fields. Do not
  // categorise them with 40K text heuristics or mix in 40K stratagems.
  const AOS_PHASES = [
    ["Deployment", /deploy/i], ["Priority and start of turn", /priority|start of (?:\w+ )?(?:turn|battle round)/i],
    ["Hero phase", /hero phase/i], ["Movement phase", /movement phase|unit runs/i],
    ["Shooting phase", /shooting phase/i], ["Charge phase", /charge (phase|roll)/i],
    ["Combat phase", /combat phase/i], ["End of turn", /end of/i],
    ["Reactions and other triggers", /.*/]
  ];
  // Whose turn an AoS reminder belongs to: "your", "opp", "either", or null when the rules data does not say
  // (the compiled export keeps the phase but not "Your"/"Enemy"/"Any"; those show under both, marked Check timing).
  function aosTurn(phase, source, text) {
    const p = String(phase || ""), t = String(text || "");
    if (source === "Core command" || source === "Planning") return /enemy/i.test(p) ? "opp" : "either";
    if (/\byour turn\b/i.test(p)) return "your";
    if (/Tactic setup|Battleplan twist/.test(source) || /^Review before deployment|^Deployment$|^Priority$/i.test(p)) return "either";
    const mine = /\byour (?:turn|hero phase|movement phase|shooting phase|charge phase|combat phase)\b/i.test(t);
    const theirs = /\b(?:enemy|opponent[’']s) (?:turn|hero phase|movement phase|shooting phase|charge phase|combat phase)\b|opponent[’']s turn/i.test(t);
    return mine && !theirs ? "your" : theirs && !mine ? "opp" : null;
  }
  const aosOnce = (name, text) => /once per battle\b/i.test(String(name || "") + " " + String(text || ""));
  function aosItems(s, side, rules, match, d) {
    const formation = s["d" + side], bp = aosPlan(s.lay), plan = d?.battleplans?.[bp];
    const items = AOS_PHASES.map(() => []), seen = new Set();
    function add(name, phase, source, text, turn, more) {
      const key = JSON.stringify([name, phase, source, text]);
      if (seen.has(key)) return;
      seen.add(key);
      const i = AOS_PHASES.findIndex(([, re]) => re.test(phase || "Unknown"));
      items[i].push({name, phase, source, text, turn: turn || aosTurn(phase, source, text), once: aosOnce(name, text), more: more && typeof more === "object" ? more : null});
    }
    add("Who could act twice?", "Priority", "Planning", "Consider each possible next player. Which unit becomes exposed if the opponent acts next? Check initiative and battle tactic eligibility before committing.");
    for (const line of d?.structure || []) if (/initiative|underdog|battle tactics/i.test(line)) add(line.split(":")[0], "Priority", d.name, line);
    if (plan) {
      for (const line of plan.twist || []) add("Battleplan twist", "Review before deployment", bp, line);
      for (const x of plan.scoring || []) add(x.what + " · " + x.vp + " VP", x.when, bp, "Check control at " + x.when.toLowerCase() + ".");
    }
    for (const name of aosCards(s["m" + side])) {
      const card = d?.battle_tactics?.[name];
      if (card?.setup) add(name, "Deployment", "Tactic setup", card.setup);
      for (const [stage, title, text] of card?.tactics || []) add(title, "End of turn", name + " · " + stage, text, "your");
    }
    for (const [name, phase, text] of WHAoS.CORE_COMMANDS) add(name, phase, "Core command", text);
    for (const e of match?.found || []) for (const a of e.unit.abilities || []) add(a.name, a.phase, e.unit.name, a.text, null, a.more);
    const lores = typeof WHMagic === "undefined" ? {} : WHMagic.loresInList(rules, s["l" + side]);
    const renown = formation && WHAoS.formationEffects(rules, formation).renown;
    for (const a of rules?.faction_rules || []) {
      const selected = renown
        ? a.kind === formation && /^(Battle Traits|Spell Lore|Prayer Lore|Manifestation Lore)$/.test(a.group)
        : a.kind === "Battle Traits" || (formation && a.kind === "Battle Formations" && a.group === formation) || (lores[a.kind] && lores[a.kind] === a.group);
      if (selected) add(a.name, a.phase, [a.kind, a.group].filter(Boolean).join(" · "), a.text, null, a.more);
    }
    return {bp, items};
  }
  function renderAos(out) {
    const s = state(), side = S.aosSide === "b" ? "b" : "a", turn = ["your", "opp", "both"].includes(S.aosTurn) ? S.aosTurn : "both";
    const {bp, items} = aosItems(s, side, RS[side], MATCH[side], deck());
    const shown = x => turn === "both" || x.turn == null || x.turn === "either" || x.turn === turn;
    const groups = items.map((list, i) => [i, AOS_PHASES[i][0], list.filter(shown)]).filter(x => x[2].length);
    const label = {your: "Your turn", opp: "Opponent's turn", either: "Either turn"};
    const army = s["f" + side];
    const card = x => {
      const id = "aos|" + army + "|" + x.name, done = x.once && used[id];
      const chip = x.turn ? `<span class="chip j rm-step">${label[x.turn]}</span>` : `<span class="chip j rm-step">Check timing</span>`;
      const cue = S.aosRecall ? "Name the trigger, eligible unit, limits and reason to pass." : "";
      return `<details class="rm-i${done ? " used" : ""}"${S.aosOpen && !S.aosRecall ? " open" : ""}><summary><b>${esc(x.name)}</b> ${chip}${x.once ? ' <span class="chip j rm-step">Once per battle</span>' : ""}<span class="rm-src">${esc(x.source)} · ${esc(x.phase || "Check timing")}</span>${cue ? `<span class="rm-src">${cue}</span>` : ""}</summary><p>${para(x.text || "Check the full rule on the warscroll.")}</p>${x.more ? `<p class="src">Also in the rules export: ${Object.entries(x.more).map(([k, v]) => esc(k.replace(/_/g, " ")) + ": " + esc(v)).join("; ")}</p>` : ""}`
        + (x.once ? `<label class="rm-used"><input type="checkbox" data-used="${esc(id)}"${done ? " checked" : ""}> Used this game</label>` : "") + `</details>`;
    };
    const unknown = items.flat().filter(x => x.turn == null).length;
    out.innerHTML = `<div class="rm-bar"><div class="seg" role="group" aria-label="Age of Sigmar army">${["a","b"].map(k => `<button type="button" data-rm-side="${k}" aria-pressed="${side === k}">${k.toUpperCase()} · ${esc(s["f" + k])}</button>`).join("")}</div>
      <div class="seg" role="group" aria-label="Whose turn">${[["your","Your turn"],["opp","Opponent's turn"],["both","Both"]].map(([k, l]) => `<button type="button" data-rm-aosturn="${k}" aria-pressed="${turn === k}">${l}</button>`).join("")}</div>
      <label class="chk"><input type="checkbox" data-rm-aos="aosRecall"${S.aosRecall ? " checked" : ""}> Recall before reveal</label>
      <label class="chk"><input type="checkbox" data-rm-aos="aosOpen"${S.aosOpen ? " checked" : ""}> Show full text</label></div>
      <p class="src">Age of Sigmar · ${bp ? esc(bp) : "Choose a battleplan in Lists and analysis"} · ${esc(s["d" + side] || "No formation selected")}. Check each trigger, target and cost before acting. Includes matched abilities and command summaries. Check exact timing and restrictions in the current rules.${unknown ? ` ${unknown} reminder${unknown === 1 ? "" : "s"} marked Check timing: the rules data gives the phase but not whose turn, so they show under both.` : ""}</p>
      ${!MATCH[side]?.found?.length ? '<p class="warn">Add units in Lists and analysis for warscroll reminders.</p>' : ""}
      <nav class="rm-jump" aria-label="Jump to phase">${groups.map(([i, name]) => `<a href="#reminders" data-jump="rm-aos-${i}">${name}</a>`).join("")}</nav>
      ${groups.map(([i, name, list]) => `<section class="rm-ph" id="rm-aos-${i}"><h3>${name}</h3>${list.map(card).join("")}</section>`).join("")}`;
  }
  /* Tabletop mode: what one army can do in one phase, from the same readers as this tab. turn: "your" or "opp".
   * 40K phases: cmd mov sht chg fgt end; AoS phases by name (Hero, Movement, ... Priority roll). Rules that no unit in the
   * list can use are left out. Always-on rules and untimed AoS rules stay on this tab only. */
  const TABLE_40K = {Command: "cmd", Movement: "mov", Shooting: "sht", Charge: "chg", Fight: "fgt"};
  const TABLE_AOS = {"Priority roll": 1, Hero: 2, Movement: 3, Shooting: 4, Charge: 5, Combat: 6};
  async function atTable(army, phase, turn) {
    const rules = await rulesFor(army.faction); if (!rules) return [];
    const m = matchUnits(rules, army.text || "", [], null), mine = t => t === "either" || t == null || t === turn;
    if (army.game === "aos") {
      const s = {fa: army.faction, da: army.detachments || "", la: army.text || "", ma: army.mission || "", lay: army.layout || ""};
      const got = aosItems(s, "a", rules, m, deck()).items;
      return (got[TABLE_AOS[phase]] || []).concat(got[8].filter(x => x.source === "Core command")).filter(x => mine(x.turn))
        .map(x => ({id: "aos|" + army.faction + "|" + x.name, name: x.name, src: x.source, text: x.text, tag: x.source === "Core command" ? "Command" : "", once: x.once, step: "", timed: x.turn != null}));
    }
    await timings();
    const k = TABLE_40K[phase], known = (rules.detachments || []).map(d => d.name);
    const dets = String(army.detachments || "").split(" + ").map(d => known.find(n => norm(n) === norm(detAlias(d)))).filter(Boolean);
    const ord = {start: 0, during: 1, end: 2};
    return build(rules, m, dets, army.faction).filter(it => it.win[k] && mine(it.win[k][0]) && !it.noUnit)
      .sort((a, b) => (a.kind === "Core rule") - (b.kind === "Core rule") || ord[a.win[k][1]] - ord[b.win[k][1]])
      .map(it => ({id: army.faction + "|" + it.kind + "|" + it.name, name: it.name, src: it.src, text: it.text, tag: /stratagem/i.test(it.kind) ? it.cp + " CP" : it.kind,
        once: it.once, step: it.win[k][1] === "during" ? "" : it.win[k][1] === "start" ? "Start of phase" : "End of phase", timed: true}));
  }
  function render() {
    const out = q("rm-out"); if (!out) return;
    const my = ++busy;
    q("rm-tools").hidden = GAME !== "40k";
    if (GAME === "aos") { renderAos(out); return; }
    Promise.all([rulesFor(S.f), timings(), typeof urFreqLoad === "function" ? urFreqLoad() : null, typeof ufwLoad === "function" ? ufwLoad() : null]).then(([rules]) => {
      if (my !== busy || GAME !== "40k") return;
      if (!rules) {
        q("rm-units").textContent = "";
        q("rm-dets").textContent = "";
        q("rm-d").innerHTML = "";
        out.innerHTML = `<p class="empty">No rules data for ${esc(S.f)}.</p>`; return;
      }
      const m = S.list.trim() ? matchUnits(rules, S.list, [], null) : null;
      const dets = selectDetachments(rules, m);
      const items = build(rules, m, dets);
      const show = (it, k) => { const t = (it.win[k] || ["either"])[0]; return (S.strats || !/stratagem/i.test(it.kind)) && (S.turn === "both" || t === "either" || t === S.turn); };
      const ord = {start: 0, during: 1, end: 2}, rank = (it, k) => (ord[(it.win[k] || [])[1]] ?? 1) + (it.noUnit ? 10 : 0) - (it.kind === "Core rule" ? 0.5 : 0);
      const groups = PH.map(([k, label]) => [k, label, items.filter(it => it.phases.includes(k) && show(it, k) && (k !== "aura" || S.aura)).map((it, i) => [it, i]).sort((a, b) => rank(a[0], k) - rank(b[0], k) || a[1] - b[1]).map(x => x[0])]).filter(g => g[2].length);
      const nUnits = m ? new Set(m.found.map(e => e.unit.name)).size : 0;
      q("rm-units").innerHTML = m ? (m.found.length ? `<b>${nUnits} unit${nUnits === 1 ? "" : "s"} matched:</b> ${[...new Set(m.found.map(e => e.unit.name))].map(n => esc(n) + (typeof unitShareChip === "function" ? " " + unitShareChip(S.f, n, true) : "")).join(", ")}`
          + (typeof unitShare === "function" && m.found[0] && unitShare(S.f, m.found[0].unit.name) ? `<div class="src">% = share of the ${unitShare(S.f, m.found[0].unit.name).of} ${esc(S.f)} tournament lists in Germany (Tabletop Herald, 11th edition, collected 2026-11-29) that include the unit.${typeof unitShareWorld === "function" && unitShareWorld(S.f, m.found[0].unit.name) ? ` "n/N top" = how many of the ${unitShareWorld(S.f, m.found[0].unit.name).of} top-placing ${esc(S.f)} lists from major events outside Germany include it (GrimSlate archive, collected 2026-12-08).` : ""}</div>` : "") : "No units matched yet.") + (m.missed.length ? `<div class="miss">Not matched: ${esc(m.missed.slice(0, 8).join("; "))}</div>` : "")
        : `<span class="src">No list yet: showing the army rule${dets.length ? ", detachment rules, stratagems and enhancements" : ""}. Paste a list or type unit names to add their abilities.</span>`;
      out.innerHTML = (S.dets.length ? "" : `<p class="warn">Choose a detachment to add its rule, stratagems and enhancements.</p>`)
        + `<nav class="rm-jump" aria-label="Jump to phase">${groups.map(([k, l, g]) => `<a href="#reminders" data-jump="rm-ph-${k}">${esc(l)} <span>${g.length}</span></a>`).join("")}</nav>`
        + groups.map(([k, label, g]) => `<section class="rm-ph" id="rm-ph-${k}"><h3>${esc(label)}</h3>${g.map(it => itemHtml(it, k)).join("")}</section>`).join("")
        + `<p class="src">From the page's rules data (Wahapedia export, updated <span>${esc((IDX && IDX["40k"] && IDX["40k"].last_update) || "")}</span>). Core rules, core stratagems and the stratagems marked <span class="gtag rm-chk">Checked</span> use hand-checked timings from the BMcKernan87/warhammer-40k-reminders repo${TIM && TIM.commit ? " (commit " + esc(TIM.commit.slice(0, 7)) + ", " + esc(String(TIM.commit_date || "").slice(0, 10)) + ")" : ""}. Everything else is sorted automatically from each rule's wording; check the full text when it matters.</p>`;
    });
  }
  function fillArmies() {
    const sel = q("rm-f"); if (!sel || GAME !== "40k") return;
    sel.innerHTML = armyList().map(a => `<option${norm(a) === norm(S.f) ? " selected" : ""}>${esc(a)}</option>`).join("");
    q("rm-list").value = S.list;
    q("rm-turn").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.turn === S.turn)));
    if (q("rm-recall")) q("rm-recall").checked = !!S.recall;
    q("rm-strats").checked = S.strats; q("rm-aura").checked = S.aura; q("rm-open").checked = !!S.open;
  }
  function set(p) { Object.assign(S, p); save(KEY, S); render(); }
  function fromMatchup(side) {
    const s = state(); S.f = s["f" + side] || S.f; S.list = s["l" + side] || ""; S.dets = String(s["d" + side] || "").split(" + ").filter(Boolean);
    S.detect = !S.dets.length;
    S.parsed = [];
    save(KEY, S); fillArmies(); render();
  }
  function init() {
    if (!q("v-reminders")) return;
    q("rm-f").addEventListener("change", e => set({f: e.target.value, dets: [], parsed: [], detect: true}));
    q("rm-d").addEventListener("change", e => {
      if (e.target.value) set({dets: [...S.dets, e.target.value], detect: false});
    });
    q("rm-dets").addEventListener("click", e => {
      const chip = e.target.closest("[data-rm-remove]");
      if (chip) set({dets: S.dets.filter((_, i) => i !== Number(chip.dataset.rmRemove)), detect: false});
    });
    let t;
    q("rm-list").addEventListener("input", e => {
      ++busy;
      clearTimeout(t);
      S.list = e.target.value;
      S.detect = true;
      save(KEY, S);
      t = setTimeout(render, 300);
    });
    q("rm-out").addEventListener("click", e => {
      const side = e.target.closest("[data-rm-side]");
      if (side) set({aosSide: side.dataset.rmSide});
      const who = e.target.closest("[data-rm-aosturn]");
      if (who) set({aosTurn: who.dataset.rmAosturn});
    });
    q("rm-turn").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; set({turn: b.dataset.turn}); fillArmies(); });
    q("rm-strats").addEventListener("change", e => set({strats: e.target.checked}));
    q("rm-aura").addEventListener("change", e => set({aura: e.target.checked}));
    q("rm-open").addEventListener("change", e => {
      set({open: e.target.checked, recall: false}); fillArmies();
    });
    q("rm-recall")?.addEventListener("change", e => {
      set({recall: e.target.checked, open: false}); fillArmies();
    });
    q("rm-a").addEventListener("click", () => fromMatchup("a")); q("rm-b").addEventListener("click", () => fromMatchup("b"));
    q("rm-reset").addEventListener("click", () => { used = {}; save(USED, used); render(); });
    q("rm-out").addEventListener("change", e => {
      const k = e.target.dataset && e.target.dataset.rmAos;
      if (k === "aosRecall" || k === "aosOpen") set({[k]: e.target.checked, [k === "aosRecall" ? "aosOpen" : "aosRecall"]: false});
    });
    q("rm-out").addEventListener("change", e => { const k = e.target.dataset && e.target.dataset.used; if (!k) return; if (e.target.checked) used[k] = 1; else delete used[k]; save(USED, used); e.target.closest(".rm-i").classList.toggle("used", e.target.checked); });
    q("rm-out").addEventListener("click", e => { const a = e.target.closest("[data-jump]"); if (!a) return; e.preventDefault(); const el = q(a.dataset.jump); if (el) el.scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"}); });
    const show = () => { if (location.hash === "#reminders") { fillArmies(); render(); } };
    window.addEventListener("hashchange", show);
    ["g40k", "gaos"].forEach(id => q(id) && q(id).addEventListener("click", () => setTimeout(show, 0)));
    show();
  }
  window.initReminders = init;
  window.WHReminders = {render, atTable, aosItems, aosTurn, phasesOf, turnOf, stepOf, whenTurn, vocabOf, attackSide, targetKeys, fitsRuns, build, timings};
})();
