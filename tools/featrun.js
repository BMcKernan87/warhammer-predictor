// Measure list features for every game with the page's own code (headless). usage: node featrun.js games.json out.csv [workers] [shard]
const {chromium} = require('playwright'); const fs = require('fs');
const [,, inp, outp, W = '4'] = process.argv;
const games = JSON.parse(fs.readFileSync(inp, 'utf8')); const workers = +W;
(async () => {
  const b = await chromium.launch(); const results = new Array(games.length);
  let next = 0, done = 0; const t0 = Date.now();
  const work = async () => {
    const p = await b.newPage(); p.on('pageerror', () => {});
    await p.goto('http://localhost:8765/testapp/t.html#predict'); await p.waitForTimeout(5000);
    while (next < games.length) {
      const i = next++, g = games[i];
      try {
        results[i] = await p.evaluate(async g => {
          const pick = f => { const all = armyList(); const k = x => String(x).toLowerCase().replace(/[^a-z]/g, ''); return all.find(a => k(a) === k(f)) || all.find(a => k(a).startsWith(k(f)) || k(f).startsWith(k(a))) || null; };
          const fa = pick(g.fa), fb = pick(g.fb); if (!fa || !fb) return {err: 'faction ' + g.fa + '/' + g.fb};
          $("#fa").value = fa; $("#fb").value = fb; $("#la").value = g.la; $("#lb").value = g.lb; LASTLIST.a = LASTLIST.b = g.la; ATTACH.a = {}; ATTACH.b = {};
          await refreshMatches();
          const X = await urBoth(); if (!X) return {err: 'no match ' + MATCH.a.found.length + '/' + MATCH.b.found.length};
          const K = urKeyMaths(X); const w = worldForecast(fa, fb); if (!w) return {err: 'no world'};
          const pA = w.A / (w.A + w.B); const r = urListAdjust(X, K, pA);
          const S = {a: urListStats(X.a), b: urListStats(X.b)}, F = {a: urRosterFacts(X.a), b: urRosterFacts(X.b)};
          const ans = me => { const T = K[me]; const tot = T.reduce((t, x) => t + (x.tpts || 0), 0) || 1; return T.filter(x => !x.best[0] || x.best[0].share < 0.25).reduce((t, x) => t + (x.tpts || 0), 0) / tot; };
          const oc = me => F[me].oc.reduce((t, o) => t + o.oc, 0);
          return {p_world: pA, f_eff: (S.a.eff - S.a.base) - (S.b.eff - S.b.base), f_ans: ans("b") - ans("a"), f_oc: Math.log(Math.max(1, oc("a")) / Math.max(1, oc("b"))),
                  na: MATCH.a.found.length, nb: MATCH.b.found.length, missA: MATCH.a.missed.length, missB: MATCH.b.missed.length, ptsA: F.a.pts, ptsB: F.b.pts, p_hand: r ? r.p : null};
        }, g);
      } catch (e) { results[i] = {err: String(e.message).slice(0, 80)}; }
      if (++done % 50 === 0) console.error(done, 'of', games.length, Math.round((Date.now() - t0) / 1000) + 's');
    }
    await p.close();
  };
  await Promise.all(Array.from({length: workers}, work));
  const hdr = 'id,date,winner,p_world,f_eff,f_ans,f_oc,na,nb,missA,missB,ptsA,ptsB,p_hand,err';
  fs.writeFileSync(outp, [hdr, ...games.map((g, i) => { const r = results[i] || {err: 'none'}; return [g.id, g.date, g.winner, r.p_world ?? '', r.f_eff ?? '', r.f_ans ?? '', r.f_oc ?? '', r.na ?? '', r.nb ?? '', r.missA ?? '', r.missB ?? '', r.ptsA ?? '', r.ptsB ?? '', r.p_hand ?? '', (r.err || '').replace(/,/g, ';')].join(','); })].join('\n'));
  await b.close();
})();
