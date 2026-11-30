// Tabletop Herald collection snippets, run in the browser on the site's PUBLIC
// rendered pages (never the private API). Paste the body into the page context.
//
// Fixed 2026-11-28: earlier versions identified players by a rank number before
// the name, so unranked players were invisible and their neighbours got
// chained together. The importer's duplicate-in-round check dropped every such
// game, so earlier data is clean but incomplete. These versions don't depend on
// the rank number.

// ---- RANKINGS page (/tournaments/<id>/rankings) -------------------------------
// Returns "idx|handle|team~faction~detachment|WLD..." lines and stores the
// handle order in localStorage for the pairings step.
async function rankings() {
  for (let i = 0; i < 10; i++) { window.scrollTo(0, document.body.scrollHeight); await new Promise(r => setTimeout(r, 300)); }
  const L = document.querySelector('main').innerText.split('\n').map(s => s.trim()).filter(s => s && s !== '​');
  const P = [];
  for (let i = 0; i < L.length; i++) {
    if (!/^@\S/.test(L[i])) continue;
    let j = i + 1; const info = [], res = [];
    while (j < L.length && !L[j].startsWith('Score:') && !/^@\S/.test(L[j])) {
      if (/^[WLD]$/.test(L[j])) res.push(L[j]); else if (L[j] !== '/' && L[j] !== '•') info.push(L[j]);
      j++;
    }
    P.push([L[i].slice(1), info.join('~'), res.join('')]);
  }
  localStorage.setItem('__wh_players', JSON.stringify(P.map(p => p[0])));
  return P.map((p, i) => i + '|' + p[0] + '|' + p[1] + '|' + p[2]).join('\n');
}

// ---- PAIRINGS page (/tournaments/<id>/pairings/<round>) -----------------------
// Finds each game card (smallest element holding exactly two @handles and "VS")
// and returns "<round> a-b a-b ..." using indices from rankings(); '?handle'
// marks players missing from the rankings.
async function pairings() {
  for (let i = 0; i < 8; i++) { window.scrollTo(0, document.body.scrollHeight); await new Promise(r => setTimeout(r, 250)); }
  const idx = Object.fromEntries(JSON.parse(localStorage.getItem('__wh_players')).map((h, i) => [h, i]));
  const hs = e => (e.innerText || '').split('\n').map(s => s.trim()).filter(s => /^@\S/.test(s));
  const cards = [...document.querySelectorAll('main *')].filter(e => {
    const h = hs(e);
    return h.length === 2 && /\bVS\b/.test(e.innerText) && ![...e.children].some(c => hs(c).length === 2);
  });
  const seen = new Set(), out = [];
  for (const c of cards) {
    const [a, b] = hs(c).map(x => x.slice(1)); const k = a + '|' + b;
    if (seen.has(k)) continue; seen.add(k);
    out.push((idx[a] ?? '?' + a) + '-' + (idx[b] ?? '?' + b));
  }
  return location.pathname.split('/').pop() + ' ' + out.join(' ');
}

// ---- AoS LISTS page (/en/age-of-sigmar/de/tournaments/<id>/lists) -----------
// Run from any tabletop-herald.com page. Opens the event's public list page in a same-origin
// iframe, clicks each army card, reads the list dialog and stores the texts (from the
// "Grand Alliance - Faction - Formation" line on; the handle and list name above it are not
// kept) in localStorage.__aoslists[id]. Takes ~0.5 s per list, so start it without awaiting:
//   window.__aosRun = (async () => { for (const id of IDS) await aosLists(id); })();
// and poll localStorage. tools/unitfreq_aos.py turns the saved JSON into web/unitfreq_aos.json.
async function aosLists(id) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:900px;opacity:0.01;z-index:-1';
  f.src = '/en/age-of-sigmar/de/tournaments/' + id + '/lists'; document.body.appendChild(f);
  let doc; for (let i = 0; i < 60; i++) { await sleep(500); doc = f.contentDocument; if (doc && doc.querySelector('main a[href*="/players/"]')) break; }
  await sleep(1200);
  const out = [];
  const btns = [...doc.querySelectorAll('main button')].filter(b => b.innerText.trim().length > 3 && !/JOIN TOURNAMENT|CONTACT|^REGISTER/i.test(b.innerText.trim()));
  for (const b of btns) {
    b.scrollIntoView(); b.click(); let dlg = null;
    for (let i = 0; i < 30; i++) { await sleep(200); dlg = [...doc.querySelectorAll('.MuiDialog-root')].find(d => /ARMY LIST/.test(d.innerText)); if (dlg && dlg.innerText.length > 200) break; }
    if (!dlg) continue;
    let t = dlg.innerText; const i = t.indexOf('Grand Alliance'); t = i >= 0 ? t.slice(i) : t;
    const head = t.split('\n')[0]; const j = t.indexOf('-----'); const body = j >= 0 ? t.slice(j) : t.slice(head.length);
    out.push(head + '\n' + body.trim());
    const bd = dlg.querySelector('.MuiBackdrop-root'); if (bd) bd.click(); else doc.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    for (let k = 0; k < 20; k++) { await sleep(150); if (![...doc.querySelectorAll('.MuiDialog-root')].some(d => /ARMY LIST/.test(d.innerText))) break; }
  }
  f.remove();
  const store = JSON.parse(localStorage.__aoslists || '{}'); store[id] = out; localStorage.__aoslists = JSON.stringify(store);
  return id + ' lists ' + out.length;
}

// Compact the collected AoS lists for transfer: unit names go into a dictionary and each list becomes
// "Faction|Formation#u,u*;u,u" (regiments split by ";", "*" = Reinforced). Nothing else is kept.
function aosEncode(s) {
  const REG = /^(general's regiment|regiment \d+|# \+\+ regiment|# \+\+ auxil|auxiliary|regiments of renown|faction terrain)/i, A = /^(?!•)(.+?) \((\d{2,4})\)\s*$/, N = /^(?!•)([^#\[\]]+?) \[(\d{2,4}) pts\]:?(.*)$/;
  const dict = [], di = {}; const id = n => (di[n] ??= (dict.push(n) - 1)); const ev = {};
  for (const [k, ls] of Object.entries(s)) ev[k] = ls.map(t => {
    const L = t.split('\n'), head = L[0].split(' - ').slice(1).join('|'), regs = []; let cur = null, last = null;
    for (const raw of L.slice(1)) {
      const x = raw.trim(); if (!x) continue;
      if (REG.test(x)) { cur = /faction terrain|regiments of renown/i.test(x) ? null : []; if (cur) regs.push(cur); last = null; continue; }
      const m = x.match(A) || x.match(N);
      if (m) { if (!cur) { if (regs.length) { last = null; continue; } cur = []; regs.push(cur); } last = [id(m[1].trim()), !!(m[3] && /reinforced/i.test(m[3]))]; cur.push(last); continue; }
      if (last && /^•\s*reinforced\s*$/i.test(x)) last[1] = true;
    }
    return head + '#' + regs.map(r => r.map(([u, f]) => u + (f ? '*' : '')).join(',')).join(';');
  });
  return {dict, ev};
}
