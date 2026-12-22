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
// Layout since December 2026: each game reads "@A ... Table N ... @B" (no "VS").
// Returns "<round> a-b a-b ..." using indices from rankings(); '?handle' marks
// players missing from the rankings; a bye (no second handle) is skipped.
async function pairings() {
  for (let i = 0; i < 8; i++) { window.scrollTo(0, document.body.scrollHeight); await new Promise(r => setTimeout(r, 250)); }
  const idx = Object.fromEntries(JSON.parse(localStorage.getItem('__wh_players')).map((h, i) => [h, i]));
  const L = document.querySelector('main').innerText.split('\n').map(s => s.trim()).filter(s => s && s !== '\u200b');
  const out = [];
  for (let i = 0; i < L.length; i++) {
    if (L[i] !== 'Table') continue;
    let a = null, b = null;
    for (let j = i - 1; j >= 0 && L[j] !== 'Table'; j--) if (/^@\S/.test(L[j])) { a = L[j].slice(1); break; }
    for (let j = i + 1; j < L.length && L[j] !== 'Table'; j++) if (/^@\S/.test(L[j])) { b = L[j].slice(1); break; }
    if (a && b) out.push((idx[a] ?? '?' + a) + '-' + (idx[b] ?? '?' + b));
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

// ============================================================================================
// Current site (checked 2026-12-13). URLs are /warhammer-40000/de/tournaments/<id>/... and
// /age-of-sigmar/de/..., pages are German, and many players have no @handle, so the functions
// above no longer work. These read the data-testid=playerInfos cards instead. Run them from any
// tabletop-herald.com page; they load each page in a same-origin iframe at a polite pace.
//
//   const e = await heraldEvent('warhammer-40000', {id, date, name});
//   -> {id, date, country, listing, name, game, players: [[hash, "~faction~detachments", "WLD.."]],
//       rounds: {r: ["a-b:bpA-bpB", ...]}, missing}   (the format tools/herald_from_browser.py and
//       tools/aos_split.py read)
//   const l = await heraldLists('age-of-sigmar', id);   -> {game, buttons, fail, lists: [text, ...]}
//
// Privacy: players are kept only as 'p' + the first 10 hex digits of SHA-256(event id + name|@handle),
// so the same person gets a different id in each event. List texts lose the dialog header (which
// names the player), any free text between the status line and the list, and the list title, which
// becomes "List (N Points)". Unit lines are never rewritten.
// Army: the first span[aria-label] holding " - " ("Faction - Detachment / Detachment"); painting
// badges ("Battle ready" and the like) are skipped (the 2026-12-06 run stored the badge instead).
// ============================================================================================
const __hsl = ms => new Promise(r => setTimeout(r, ms));
async function __hhash(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return 'p' + [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 10);
}
function __hframe(url) {
  return new Promise(res => {
    let f = document.getElementById('__fr2');
    if (!f) { f = document.createElement('iframe'); f.id = '__fr2'; f.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:3000px;opacity:0.01;z-index:-1;pointer-events:none'; document.body.appendChild(f); }
    f.onload = async () => {
      let last = -1, stable = 0;
      for (let i = 0; i < 60; i++) {
        await __hsl(250);
        try { f.contentWindow.scrollTo(0, f.contentDocument.body.scrollHeight); } catch (e) {}
        const n = f.contentDocument.querySelectorAll('[data-testid=playerInfos]').length;
        if (n === last && n > 0) { if (++stable >= 6) break; } else stable = 0;
        last = n;
      }
      res(f.contentDocument);
    };
    f.src = url;
  });
}
const __hkey = pi => {
  const name = ((pi.querySelector('.MuiTypography-body1') || {}).innerText || '').trim();
  const h = [...pi.querySelectorAll('span')].map(s => s.innerText.trim()).find(s => /^@\S/.test(s)) || '';
  return name + '|' + h;
};
const __hbadge = /^(Battle ready|Parade ready|Fully painted|Painted|Bemalt|Unpainted|Unbemalt)$/i;
function __harmy(pi) {
  const ls = [...pi.querySelectorAll('span[aria-label]')].map(a => a.getAttribute('aria-label')).filter(s => s && !__hbadge.test(s));
  const s = ls.find(x => x.includes(' - ')) || ls[0] || ''; const i = s.indexOf(' - ');
  return i < 0 ? ['', s, ''] : ['', s.slice(0, i), s.slice(i + 3)];
}
async function heraldEvent(game, ev) {
  const base = `/${game}/de/tournaments/${ev.id}`;
  const d = await __hframe(base + '/rankings');
  const players = [], idx = {};
  for (const pi of d.querySelectorAll('[data-testid=playerInfos]')) {
    const row = pi.parentElement.parentElement;   // card row: info, then W / L / D per round, then "Punkte:"
    const res = (row.innerText.match(/^\s*[WLD]\s*$/gm) || []).map(x => x.trim()).join('');
    const k = __hkey(pi); idx[k] = players.length;
    players.push([await __hhash(ev.id + k), __harmy(pi).join('~'), res]);
  }
  const links = [...new Set([...d.querySelectorAll('a[href*="/pairings/"]')].map(a => +a.getAttribute('href').split('/').pop()))].filter(n => n > 0);
  const nr = Math.max(0, ...links, ...players.map(p => p[2].length));
  const rounds = {}; let missing = 0;
  for (let r = 1; r <= nr; r++) {
    await __hsl(1500);
    const pd = await __hframe(base + '/pairings/' + r); const seen = new Set(), out = [];
    for (const pi of pd.querySelectorAll('[data-testid=playerInfos]')) {
      let c = pi; while (c && c.querySelectorAll('[data-testid=playerInfos]').length < 2) c = c.parentElement;
      if (!c || seen.has(c)) continue; seen.add(c);
      const two = [...c.querySelectorAll('[data-testid=playerInfos]')]; if (two.length !== 2) continue;
      const ids = two.map(p => { const k = __hkey(p); if (k in idx) return idx[k]; missing++; return null; });
      if (ids.includes(null)) continue;
      const bp = (c.innerText.match(/Battle Points\s*\n+\s*(\d+)/g) || []).map(x => +x.match(/(\d+)$/)[1]);
      out.push(ids.join('-') + (bp.length === 2 ? ':' + bp.join('-') : ''));
    }
    rounds[r] = out;
  }
  return {id: ev.id, date: ev.date, country: 'DE', listing: '', name: ev.name, game, players, rounds, missing};
}
function heraldCleanList(raw) {
  const L = raw.split('\n'); L.shift();                         // "<HANDLE>'S ARMEELISTE"
  while (L.length && !L[0].trim()) L.shift();
  const parts = (L[0] || '').split(' - ').map(s => s.trim());
  const st = L.findIndex(s => /^(Liste Akzeptiert|In Überprüfung|Liste abgelehnt|Abgelehnt|Ausstehend)$/i.test(s.trim()));
  if (st < 0) return L.join('\n').trim();
  const body = s => /^List( \(|$|\s)/.test(s) || /^\++$/.test(s) || parts.includes(s) || /^List Name:/.test(s) || /^\d+x /.test(s) ||
    /^(Char\d+:|Strike Force|General's Regiment|ATTACHED UNITS|CHARACTERS|Attached Units)/i.test(s);
  // Blank only what comes before the list proper: free text, then the title (replaced by "List (N Points)").
  // The first title or list line ends the clean-up, so unit lines are never touched.
  for (let j = st + 1; j < L.length && j < st + 16; j++) {
    const s = L[j].trim(); if (!s) continue;
    if (body(s) || /^[•◦-]\s/.test(s)) break;
    const pts = (s.match(/([\d.,]{3,6})\s*(?:\/\s*[\d.,]+\s*)?(?:points|pts|Punkte)/i) || [])[1];
    if (pts) { L[j] = `List (${pts} Points)`; break; }
    L[j] = '';
  }
  return L.join('\n').replace(/^List Name: .*$/m, 'List Name: List').replace(/\n{3,}/g, '\n\n').trim();
}
async function heraldLists(game, id) {
  // Dialogs sometimes open late or are still closing; read each up to 3 times (a faster single pass lost
  // about 1 list in 6 on 2026-12-13).
  const d = await __hframe(`/${game}/de/tournaments/${id}/lists`); await __hsl(1500);
  const bs = [...d.querySelectorAll('[data-testid=playerInfos] button')];
  const lists = []; let fail = 0;
  for (const b of bs) {
    let got = null;
    for (let attempt = 0; attempt < 3 && !got; attempt++) {
      try {
        for (let i = 0; i < 30 && d.querySelector('[role=dialog]'); i++) await __hsl(100);
        b.click(); let dl = null;
        for (let i = 0; i < 30 && !(dl = d.querySelector('[role=dialog]')); i++) await __hsl(150);
        if (!dl) continue;
        let raw = ''; for (let i = 0; i < 10; i++) { await __hsl(250); raw = dl.innerText; if (raw.length > 200) break; }
        const close = [...dl.querySelectorAll('button')].find(x => x.getAttribute('aria-label') === 'Schließen');
        if (close) close.click(); else dl.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        const c = heraldCleanList(raw); if (c.length > 80) got = c;
      } catch (e) { await __hsl(500); }
    }
    if (got) lists.push(got); else fail++;
    await __hsl(500);
  }
  return {game, buttons: String(bs.length), fail: String(fail), lists};
}
if (typeof module !== 'undefined') module.exports = {heraldCleanList};
