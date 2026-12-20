/* Age of Sigmar battle tactics in the five-round replay (General's Handbook 2026-27 battlepack, as summarised in
 * missions_aos.json and read on Wahapedia's General's Handbook 2026-27 page on 2026-12-20):
 *  - up to 2 cards per army, picked at army composition;
 *  - at the end of each of your turns you can complete 1 tactic on each card, Affray before Strike before Domination;
 *  - you must complete one when its conditions are met; 5 VP each;
 *  - a player who seizes the initiative cannot complete any battle tactics in that turn.
 * check(name, ctx) answers one tactic's conditions from the replay's position: true, false, or null when the
 * replay cannot judge it (then the reason says why). Replay readings, stated in every run's checks: "wholly
 * within/outside" a territory or quarter is read from the group's centre; a battlefield quarter is one of the four
 * halves-of-halves; terrain features are not objectives here (no hideout); the fugitive is the enemy HERO with the
 * most points. Exposed as window.WHAoSTactics (module.exports in Node). */
(function(root){
  "use strict";
  const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const ORDER=["Affray","Strike","Domination"];
  // ctx: {side, units:{own,enemy} live tokens, hero(u), inCombat(u), setUp(u), moved(u), charged(u), markers,
  //       startOwner(markerId), inside(zone,x,y), zones:{own,enemy} for the side, width, height,
  //       destroyed:{own,enemy} units destroyed this turn (own = friendly units lost), slainHeroes, fugitive, rescue}
  const RULES={
    "Form a Wall":c=>{
      const out=c.units.own.filter(u=>!c.inside(c.zones.own,...u.pos)&&nearZone(c,c.zones.own,u.pos,6));
      return out.some((u,i)=>out.some((w,j)=>j!==i&&d(u.pos,w.pos)<=3+1e-8));
    },
    "Outpost Resupply":c=>c.markers.filter(m=>m.owner===c.side&&c.inside(c.zones.enemy,...m.pos)).some(m=>{
      const near=c.units.own.filter(u=>d(u.pos,m.pos)<=3+1e-8);
      return near.some(u=>!c.moved(u))&&near.some(u=>c.charged(u))&&near.length>=2;
    }),
    "Repel the Attackers":c=>c.units.own.filter(u=>d(u.pos,[c.width/2,c.height/2])<=3+1e-8&&!c.inCombat(u)).length>=3,
    "Ambuscade":c=>{
      const ms=c.markers.filter(m=>m.owner===c.side),used=new Set();let n=0;
      for(const m of ms){const u=c.units.own.find(u=>!used.has(u.id)&&!c.setUp(u)&&d(u.pos,m.pos)<=3+1e-8&&!nearZone(c,c.zones.own,u.pos,6));if(u){used.add(u.id);n++;}}
      return n>=2;
    },
    "Surround the Enemy":c=>{
      const corners=[[0,0],[c.width,0],[0,c.height],[c.width,c.height]],used=new Set();let n=0;
      for(const q of corners){const u=c.units.own.find(u=>!used.has(u.id)&&!c.setUp(u)&&d(u.pos,q)<=9+1e-8&&!c.inside(c.zones.own,...u.pos));if(u){used.add(u.id);n++;}}
      return n>=2;
    },
    "Claim What's Yours":c=>{
      const inE=x=>c.inside(c.zones.enemy,...x.pos);
      return c.units.own.filter(inE).length>c.units.enemy.filter(inE).length&&c.units.own.some(u=>c.hero(u)&&inE(u));
    },
    "Keep the Enemy Close":c=>c.markers.some(m=>m.owner===c.side&&c.units.enemy.some(v=>d(v.pos,m.pos)<=3+1e-8)),
    "Feign Weakness":c=>c.destroyed.own>c.destroyed.enemy,
    "Execute the Plan":c=>{const ms=c.markers.filter(m=>c.inside(c.zones.enemy,...m.pos));return ms.length>0&&ms.every(m=>m.owner===c.side);},
    "Search Every Inch":c=>{
      const W=c.width/2,H=c.height/2,q=u=>(u.pos[0]<W?0:1)+(u.pos[1]<H?0:2),used=new Set();let set=0;
      for(const i of [0,1,2,3]){
        const u=c.units.own.find(u=>!used.has(u.id)&&q(u)===i&&d(u.pos,[W,H])>9+1e-8&&(!c.setUp(u)||set<1));
        if(!u)return false;used.add(u.id);if(c.setUp(u))set++;
      }
      return true;
    },
    "Quick Pursuit":c=>!c.fugitive||c.units.own.filter(u=>!c.inCombat(u)&&d(u.pos,c.fugitive.pos)<=12+1e-8).length>=3,
    "Bring Them In":c=>c.fugitive?c.units.own.filter(u=>d(u.pos,c.fugitive.pos)<=c.reach+1e-8).length>=3:
      c.markers.filter(m=>!c.inside(c.zones.own,...m.pos)).some(m=>c.units.own.filter(u=>d(u.pos,m.pos)<=3+1e-8).length>=3),
    "Daring Rescue":c=>!!c.rescue,
    "Command from the Front":c=>{const hs=c.units.own.filter(c.hero);return hs.length>=2&&!c.slainHeroes&&hs.every(h=>c.units.enemy.some(v=>d(h.pos,v.pos)<=9+1e-8&&c.visible(h.pos,v.pos)));},
    "Hero of Legend":c=>c.markers.some(m=>m.owner===c.side&&c.startOwner(m.id)!==c.side&&!c.inside(c.zones.own,...m.pos)&&c.units.own.some(u=>c.hero(u)&&d(u.pos,m.pos)<=3+1e-8))
  };
  const NOT={"Master of Arms":"damage in 3 different phases on one enemy unit is not tracked","Break Their Defences":"the replay has no hideout (terrain features are not objectives here)",
    "No Survivors":"the replay has no hideout (terrain features are not objectives here)"};
  // within n" of a territory: some 1" grid point of the zone within n" (the zone is a polygon the page tests by point)
  function nearZone(c,zone,p,n){
    if(c.inside(zone,...p))return true;
    for(let x=Math.ceil(p[0]-n);x<=p[0]+n;x++)for(let y=Math.ceil(p[1]-n);y<=p[1]+n;y++)if(d(p,[x,y])<=n+1e-8&&c.inside(zone,x,y))return true;
    return false;
  }
  function check(name,ctx){
    if(RULES[name])return {met:!!RULES[name](ctx)};
    return {met:null,why:NOT[name]||"not read by the replay"};
  }
  // The next tactic on a card (Affray, then Strike, then Domination), or null when all three are done.
  function next(card,done){const t=(card.tactics||[]).filter(x=>ORDER.includes(x[0])).sort((a,b)=>ORDER.indexOf(a[0])-ORDER.indexOf(b[0]));return t[done]||null;}
  function coverage(deck){
    const all=Object.values(deck?.battle_tactics||{}).flatMap(c=>(c.tactics||[]).map(t=>t[1]));
    return {read:all.filter(n=>RULES[n]).length,total:all.length,notRead:all.filter(n=>!RULES[n])};
  }
  const POLICY="Battle tactics (General's Handbook 2026-27): up to 2 cards per army; at the end of each of its turns an army completes the next tactic on each card (Affray, then Strike, then Domination) when its conditions are met, 5 VP each, and none in a turn it seized the initiative. Replay readings: \u201cwholly within/outside\u201d a territory or quarter is read from the group\u2019s centre; a large battlefield quarter is one of the four quarters split by the centre lines; terrain features are not objectives here, so a card with a hideout tactic stops there; the fugitive is the enemy HERO with the most points; contesting means within 3\u2033.";
  const api={check,next,coverage,ORDER,POLICY,RULES:Object.keys(RULES)};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHAoSTactics=api;
})(typeof globalThis!=="undefined"?globalThis:this);
