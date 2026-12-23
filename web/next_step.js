/* The one next step on the opening screen (burndown 19). choose() is pure: it reads what is on screen and what the player left
 * open and returns one action, the army they train and the newest unfinished thing. Exposes WHNextStep. */
(function (root) {
  "use strict";
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  const KEY = "wh-open-drill-v1";
  const load = store => { try { return JSON.parse(store?.getItem(KEY) || "{}") || {}; } catch (_) { return {}; } };
  // a practice question opened and not answered yet, one per game system
  const drill = {
    get(store, game) { const x = load(store)[game]; return x && x.id ? x : null; },
    set(store, game, q, at, side) { try { store.setItem(KEY, JSON.stringify({...load(store), [game]: {id: q.id, title: q.title || "Practice question", at, ...(side ? {side} : {})}})); } catch (_) {} },
    clear(store, game, id) { const all = load(store); if (!all[game] || id && all[game].id !== id) return; delete all[game]; try { store.setItem(KEY, JSON.stringify(all)); } catch (_) {} }
  };
  // what the player left open, newest first: [{kind, at, text, id}]
  function unfinished(o) {
    const out = [];
    if (o.drill) out.push({kind: "drill", at: o.drill.at || 0, id: o.drill.id, text: `Practice question “${o.drill.title}”, not answered`});
    for (const g of o.games || []) if (!g.result && g.date && g.date <= o.today) out.push({kind: "game", at: g.updated || g.created || 0, id: g.id, text: `Game${g.opponent ? " into " + g.opponent : ""} on ${g.date}, no result yet`});
    for (const f of o.followUps || []) out.push({kind: "follow", at: f.created || 0, id: f.id, text: `Follow-up${f.skill ? " on " + f.skill : ""}`});
    return out.sort((a, b) => b.at - a.at);
  }
  /* o: {sample, issues (count over both lists), own, enemy (army names; "" when no list was read), army {name, v}, drill, games, followUps, today} */
  function choose(o) {
    const open = unfinished(o), n = o.issues || 0, base = {army: o.army || null, open: open[0] || null};
    if (n && !o.sample) return {...base, key: "issues", label: `Review ${WORDS[n] || n} list issue${n === 1 ? "" : "s"}`, why: "Lines or limits in the lists on screen need an answer first."};
    if (open[0]) return {...base, key: open[0].kind, label: {drill: "Resume practice", game: "Record how it went", follow: "Do your follow-up"}[open[0].kind], why: open[0].text + "."};
    if (o.own && !o.enemy) return {...base, key: "opponent", label: "Add opponent", why: `${o.own} is in. The plan needs the list it plays against.`};
    if (!o.own || !o.enemy) return {...base, key: "paste", label: "Paste your army list", why: "The page reads it on this device. No account or assistant is needed."};
    if (o.army) return {...base, key: "today", label: "Start today’s session", why: "One short exercise picked for the army you train."};
    if (o.sample) return {...base, key: "sample", label: "Try the sample", why: `Opens the plan for ${o.own} into ${o.enemy}, worked out on this page. No assistant is used.`};
    return {...base, key: "matchup", label: `Plan ${o.own} into ${o.enemy}`, why: "Threats, replies and the opening, worked out on this page."};
  }
  function html(c) {
    const facts = [c.army ? `Training with <b>${esc(c.army.name)}</b>${c.army.v ? " v" + c.army.v : ""}` : "", c.open && c.key !== c.open.kind ? "Unfinished: " + esc(c.open.text) : ""].filter(Boolean);
    return `<button type="button" class="go" data-next="${esc(c.key)}">${esc(c.label)}</button><p class="note">${esc(c.why)}</p>${facts.length ? `<p class="src">${facts.join(" · ")}</p>` : ""}
      <div class="next-more" role="group" aria-label="Other ways to start">${c.key === "paste" ? "" : '<button type="button" class="lnk" data-next="paste">Paste my list</button>'}<a class="lnk" href="#tactics">Local tools</a><button type="button" class="lnk" data-next="ask">Ask Pip (optional AI)</button></div>`;
  }
  const api = {KEY, drill, unfinished, choose, html};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHNextStep = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
