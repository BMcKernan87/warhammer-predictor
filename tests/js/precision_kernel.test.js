// Precision in the exact 40K kernel (calc.js resolve, 2026-12-22): Precision weapons are resolved first with the
// CHARACTER models at the front of the order, then the other weapons against what is left. Hand-worked cases and a
// check that Epic Challenge (mods.precision on one volley entry) uses the same path. Synthetic profiles only.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const C=require("../../web/calc.js");
const close=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-9,`${msg}: got ${a}, expected ${b}`);
// Torrent: every attack hits; S4 against T4 wounds on 4+; no saves (7+) so each wound kills a 1-wound model
const torrent=(A,extra="")=>C.parseWeapon({name:extra?"Sniper":"Flamer",A:String(A),skill:"N/A",S:"4",AP:"0",D:"1",abilities:["Torrent",extra].filter(Boolean).join(", ")},"40k");
const unit=(name,kw,W,n,sv="7+",inv="")=>C.parseTarget({name,keywords:kw,models:[{name,T:"4",Sv:sv,inv_sv:inv,W:String(W)}],abilities:[]},"40k",{models:n});
const attached=(charW=1,sv="7+",inv="")=>C.attachedTarget(unit("Guard",["INFANTRY"],1,2),[unit("Hero",["INFANTRY","CHARACTER"],charW,1,sv,inv)]);

test("a Precision weapon goes to the CHARACTER first, then the rest go to the bodyguard",()=>{
  const T=attached();
  // 2 Precision attacks: the hero dies unless both fail (3/4); a second wound after that kills a guard
  const r=C.resolve([{weapon:torrent(2,"Precision"),firers:1},{weapon:torrent(1),firers:1}],T,"40k");
  close(r.precision.pCharacterDestroyed,3/4,"CHARACTER destroyed");
  close(r.expectedDamage,1.5,"two Precision wounds expected 1, the flamer 0.5, no overkill");
  assert.ok(r.steps[0].probs.applied.some(a=>/Precision: attacks allocated to the CHARACTER first/.test(a)));
  assert.match(r.allocation.chosen,/Precision weapons first/);
  // without Precision the hero is last: 3 wounds at most on 3 models, so it dies only if all three wound (1/8)
  const n=C.resolve([{weapon:torrent(2),firers:1},{weapon:torrent(1),firers:1}],T,"40k");
  close(n.pDestroy,1/8,"no Precision: the hero dies only with the whole unit");close(n.expectedDamage,1.5,"same wounds either way");
});

test("the CHARACTER's own save, a wounded CHARACTER and leftover attacks",()=>{
  // hero 2 wounds, 4+ save: each Precision wound fails the save half the time
  const T=attached(2,"4+");
  const r=C.resolve([{weapon:torrent(2,"Precision"),firers:1}],T,"40k");
  // each attack: wound 1/2, failed save 1/2 -> 1/4 per attack to deal 1 damage to the hero; both needed
  close(r.precision.pCharacterDestroyed,1/16,"both attacks must get through");
  close(r.expectedDamage,0.5,"2 x 1/4");
  // the mixture over the hero's state: a flamer after the sniper only ever hits the guards first
  const m=C.resolve([{weapon:torrent(2,"Precision"),firers:1},{weapon:torrent(2),firers:1}],T,"40k");
  close(m.expectedDamage,0.5+1,"the flamer's 2 x 1/2 wounds go to the 1-wound guards");
  close(m.modelsDestroyed.reduce((t,p,k)=>t+p*k,0),1/16+1,"models destroyed");
});

test("Epic Challenge: Precision on one volley entry; a lone CHARACTER is unchanged",()=>{
  const T=attached();
  const a=C.resolve([{weapon:torrent(2,"Precision"),firers:1}],T,"40k");
  const b=C.resolve([{weapon:torrent(2),firers:1,mods:{precision:true}}],T,"40k");
  close(b.precision.pCharacterDestroyed,a.precision.pCharacterDestroyed,"same as the weapon ability");
  const lone=unit("Hero",["INFANTRY","CHARACTER"],1,1);
  assert.equal(C.resolve([{weapon:torrent(2,"Precision"),firers:1}],lone,"40k").precision,undefined,"nothing to choose against a lone CHARACTER");
});
