// Collect GrimSlate's tournament archive (https://grimslate.com/tournaments) into per-army unit counts
// for web/unitfreq_world_40k.json. Paste into the browser console on a grimslate.com page.
//
// GrimSlate's robots.txt allows AI agents on everything but /api/, /_next/ and /admin/; its terms forbid scraping
// that degrades the service or republishes its dataset. So: one request at a time, 2 s apart, rendered public pages
// only, and only aggregate counts leave the browser (no player names, roster ids or list text).
//
// 1. On each event page, press "Show N more standings" until every roster link is visible, then run
//    gsIds() to add that event's roster ids to sessionStorage. Skip events in Germany (Herald already covers them).
// 2. Run `await gsRun(8)` repeatedly (the browser tool times out after ~45 s) until `total` stops growing.
// 3. Run gsAggregate() and save its result as web/unitfreq_world_40k.json, adding `source` and `collected`.
//
// Roster pages embed the roster as JSON in the Next.js payload ("roster":{"id":...,"units":[{"unitName":...}]}).
// Unit names come from GrimSlate's Wahapedia data, so they match the page's rules files. Model counts in newer
// rosters are unreliable (a 10-model unit can read as 100), so they are not used.

function gsIds() {
  const ids = [...new Set([...document.querySelectorAll('a[href*="/rosters/"]')].map(a => a.getAttribute('href').slice(9)))];
  const S = JSON.parse(sessionStorage.getItem('gsIds') || '{}');
  S[location.pathname.split('/').pop()] = ids;
  sessionStorage.setItem('gsIds', JSON.stringify(S));
  return ids.length;
}

function gsParse(id, t) {
  const u = t.replace(/\\"/g, '"');
  const a = u.indexOf('"roster":{"id":"' + id); if (a < 0) return {id, err: 'no roster'};
  let i = u.indexOf('{', a), depth = 0, inStr = false, esc = false, j = i;
  for (; j < u.length; j++) {
    const c = u[j];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) break; }
  }
  let R; try { R = JSON.parse(u.slice(i, j + 1)); } catch (e) { return {id, err: 'json ' + e.message}; }
  const d = new DOMParser().parseFromString(t, 'text/html');
  const fac = (d.title.split(' — ')[1] || '').trim();
  const txt = ((d.querySelector('main main') || d.querySelector('main') || d.body).textContent || '').replace(/\s+/g, ' ');
  const pm = txt.match(/(\d+)(?:st|nd|rd|th) place · (\d+-\d+(?:-\d+)?)/);
  return {id, fac, place: pm ? +pm[1] : null, rec: pm ? pm[2] : '', units: (R.units || []).map(x => x.unitName)};
}

async function gsRun(n) {
  const S = JSON.parse(sessionStorage.getItem('gsIds')), R = JSON.parse(sessionStorage.getItem('gsR') || '{}');
  let done = 0;
  for (const [ev, ids] of Object.entries(S)) for (const id of ids) {
    if (R[id] || done >= n) continue;
    R[id] = {ev, ...gsParse(id, await (await fetch('/rosters/' + id)).text())}; done++;
    sessionStorage.setItem('gsR', JSON.stringify(R));
    await new Promise(r => setTimeout(r, 2000));
  }
  const all = Object.values(R);
  return {done, total: all.length, errors: all.filter(x => x.err).map(x => x.id + ' ' + x.err)};
}

function gsAggregate() {
  // GrimSlate's page titles drop apostrophes and capitalise "of"
  const FIX = {"Emperor S Children": "Emperor's Children", "T Au Empire": "T'au Empire", "Leagues Of Votann": "Leagues of Votann"};
  const L = Object.values(JSON.parse(sessionStorage.getItem('gsR'))).filter(x => !x.err);
  const out = {}, evs = new Set();
  for (const x of L) {
    const f = FIX[x.fac] || x.fac; evs.add(x.ev);
    const o = out[f] || (out[f] = {lists: 0, top3: 0, units: {}});
    o.lists++; if (x.place && x.place <= 3) o.top3++;
    for (const n of new Set(x.units)) o.units[n] = (o.units[n] || 0) + 1;
  }
  for (const o of Object.values(out)) o.units = Object.fromEntries(Object.entries(o.units).sort((a, b) => b[1] - a[1]));
  return {lists: L.length, events: evs.size, factions: out};
}
