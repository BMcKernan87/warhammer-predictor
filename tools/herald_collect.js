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
