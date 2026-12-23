/* "Rules in play": matchup-specific game-play facts computed by the page, not by Pip.
 * Precision exposure, Heroic Intervention map, reserve and turn-1 threats, opening tempo
 * and secondary access. Each table states its scope; anything the base rules here do not
 * settle is returned as "flagged" or "unknown", never approximated.
 * Depends on WHCalc (calc.js), WHTactics (tactics.js), WHMission (mission_planner.js)
 * and, for geometry, the deployment cards in board.js (DEPLOY40K, BOARD). In Node pass
 * them in `deps`. Checked against the 11e core rules summary used by tactics.js, 2026-12-07.
 */
(function(root){
  "use strict";
  const VERSION="rules-in-play.v1";
  // board.js declares its cards with top-level const, so they are not properties of window.
  // In Node (tests, tools) the sibling modules are required when no dependency is passed.
  const near=(file,name)=>{if(root[name])return root[name];try{return typeof module!=="undefined"&&module.exports&&typeof require==="function"?require(file):undefined;}catch(e){return undefined;}};
  const GLOBALS={WHCalc:()=>near("./calc.js","WHCalc"),WHTactics:()=>near("./tactics.js","WHTactics"),WHMission:()=>near("./mission_planner.js","WHMission"),
    DEPLOY40K:()=>typeof DEPLOY40K!=="undefined"?DEPLOY40K:root.DEPLOY40K};
  const dep=(deps,key,name)=>deps&&deps[key]||(GLOBALS[name]?GLOBALS[name]():undefined);
  const kws=u=>(u?.keywords||[]).map(k=>String(k).toUpperCase());
  const hasKw=(u,k)=>kws(u).includes(k);
  const abilityText=u=>(u?.abilities||[]).map(a=>(a.name||"")+" "+(a.text||"")).join(" | ");
  const round4=v=>v==null?null:Math.round(v*1e4)/1e4;
  const pct=v=>v==null?"unknown":Math.round(v*100)+"%";
  const sideName=k=>k==="a"?"A":"B";

  // ---------------------------------------------------------------- roster groups
  // One entry per unit on the table: an attached group (bodyguard + leaders/support) counts once.
  function groups(match){
    const found=match?.found||[],out=[],seen=new Set();
    found.forEach((e,i)=>{
      if(seen.has(e))return;
      if(e.group!=null){
        const members=found.filter(x=>x.group===e.group);members.forEach(x=>seen.add(x));
        const bodyguard=members.find(x=>x.role==="bodyguard")||null;
        out.push({members,bodyguard,characters:members.filter(x=>x!==bodyguard),refs:members.map(x=>found.indexOf(x)+1)});
      }else{seen.add(e);out.push({members:[e],bodyguard:null,characters:[],refs:[i+1]});}
    });
    return out.map(x=>({...x,name:x.members.map(m=>m.unit?.name||"Unknown").join(" + ")}));
  }
  // A model's core ability covers its own entry. An unconditional grant to
  // "this unit" (e.g. Nazdreg) covers the attached unit, including bodyguards.
  // An enhancement's grant (match.grants, from the list parser) covers a group only when every model's unit has the keyword.
  function dsGrant(group,match){
    return (match?.grants||[]).find(g=>g.ability==="Deep Strike"&&group.members.every(e=>hasKw(e.unit,g.keyword)))||null;
  }
  function dsGrantPartial(group,match){
    return (match?.grants||[]).find(g=>g.ability==="Deep Strike"&&!group.members.every(e=>hasKw(e.unit,g.keyword))&&group.members.some(e=>hasKw(e.unit,g.keyword)))||null;
  }
  function hasDeepStrike(group,match){
    if(dsGrant(group,match))return true;
    const abilities=group.members.map(e=>e.unit?.abilities||[]);
    return abilities.some(list=>list.some(a=>/^\s*(?:[•*-]\s*)?this unit has (?:the )?deep strike(?: ability)?\s*(?:[.]|$)/i.test(a.text||""))) ||
      abilities.every(list=>list.some(a=>/^\s*deep strike\s*$/i.test(a.name||"")));
  }
  function entryPoints(e){
    const ar=near("./army_rules.js","WHArmyRules");
    if(ar)return ar.priceOf(e,null,"40k").amount;
    // Standalone views may load only the combat scripts.
    if(e?.pts!=null&&Number.isFinite(+e.pts))return +e.pts;
    const pts=e?.unit?.points||[];
    if(!pts.length)return null;
    const exact=pts.find(p=>parseInt(p.models)===e.models);
    const p=exact||(pts.length===1?pts[0]:null);
    const v=p?parseInt(p.cost):NaN;
    return Number.isFinite(v)?v:null;
  }

  // ---------------------------------------------------------------- Precision
  // Exact chance that one activation of a Precision weapon profile kills an attached CHARACTER.
  // 11e allocation: CHARACTER groups take wounds last, except Precision attacks may pick a
  // visible CHARACTER group first (24.28); saves are rolled lowest-first against the group
  // being allocated, so the character takes exactly the failed saves against its own save.
  const DEF_KEYS=["hitRanged","hitMelee","wound","woundIfStronger","stealth"];
  function defenceDiff(a,b){
    const out=[];
    if(a.toughness!==b.toughness)out.push("Toughness");
    for(const k of DEF_KEYS)if(!!(a.def||{})[k]!==!!(b.def||{})[k]||(a.def||{})[k]!==(b.def||{})[k])out.push("hit/wound modifiers");
    return [...new Set(out)];
  }
  function saveDiff(a,b){
    const out=[];
    for(const [k,label] of [["save","save"],["invuln","invulnerable save"],["fnp","Feel No Pain"],["dr","damage reduction"],["halve","halve damage"]])
      if((a[k]??null)!==(b[k]??null))out.push(label);
    return out;
  }
  /* weapon: parsed (WHCalc.parseWeapon); firers: models using it; character/bodyguard: parsed
   * targets (WHCalc.parseTarget); bodyguard may be null for a lone character. */
  function precisionExposure({weapon,firers=1,character,bodyguard,precision=true,mods={}},deps){
    const C=dep(deps,"calc","WHCalc");
    const flags=[];
    if(!weapon||!character)return {status:"invalid",reason:"Weapon and character profile are required"};
    if(!bodyguard)return {status:"not-applicable",reason:"Lone character: any attack may target it directly"};
    if(bodyguard.compositionIssue||bodyguard.mixedDefense||bodyguard.perModel)return {status:"flagged",reason:"Mixed-profile bodyguard: allocation groups with different saves or wounds are not resolved exactly",flags:["mixed bodyguard"]};
    if(!Number.isSafeInteger(firers)||firers<1)return {status:"invalid",reason:"Invalid number of firing models"};
    if(weapon.mortal)flags.push("Devastating Wounds with Precision: allocation of the resulting mortal wounds is not verified");
    const dd=defenceDiff(character,bodyguard);
    if(dd.length)flags.push("Character and bodyguard differ in "+dd.join(" and ")+"; which value applies to attacks on the attached unit is not verified");
    if((weapon.blast||weapon.cleave)&&saveDiff(character,bodyguard).length)flags.push("Blast/Cleave against a mixed attached unit is not resolved");
    if(flags.length)return {status:"flagged",reason:flags.join("; "),flags};
    const same=!saveDiff(character,bodyguard).length;
    const bgW=bodyguard.modelWounds||Array(bodyguard.models||1).fill(bodyguard.wounds);
    const charW=character.wounds;
    const volley=[{weapon,firers}];
    const unitModels=bgW.length+1;
    if(same){
      // Identical defensive profile: resolve the attached unit as one model sequence.
      const order=precision?[charW,...bgW]:[...bgW,charW];
      const r=C.resolve(volley,{...bodyguard,models:unitModels,modelWounds:order},"40k",mods);
      const lostBefore=precision?0:bgW.reduce((a,b)=>a+b,0);
      // P(character dies) and the character's wound-loss distribution
      const charLost=new Array(charW+1).fill(0);
      r.woundsLost.forEach((p,k)=>{const c=Math.max(0,Math.min(charW,k-lostBefore));charLost[c]+=p;});
      return {status:"exact",precision,pCharacterDies:charLost[charW],characterWoundsLost:charLost,
        // with Precision, models destroyed beyond the first are bodyguards hit after normal allocation resumed
        bodyguardModelsLostAfter:precision?[r.modelsDestroyed[0]+r.modelsDestroyed[1],...r.modelsDestroyed.slice(2)]:null,
        afterCharacter:precision?"exact":"n/a",expectedDamage:r.expectedDamage};
    }
    if(!precision)return {status:"flagged",reason:"Without Precision the character is reached only after its bodyguard dies; mixed saves across groups are not resolved",flags:["mixed saves"]};
    // Different saves: the character's death is exact on its own profile; what spills to the
    // bodyguard afterwards depends on which save dice remain, so it is flagged.
    const r=C.resolve(volley,{...character,models:1,modelWounds:[charW]},"40k",mods);
    return {status:"exact",precision:true,pCharacterDies:r.pDestroy,characterWoundsLost:r.woundsLost.slice(0,charW+1),
      bodyguardModelsLostAfter:null,afterCharacter:"flagged: bodyguard has different saves; leftover Precision attacks are not resolved",expectedDamage:null};
  }
  function precisionTable(matchA,matchB,deps={}){
    const C=dep(deps,"calc","WHCalc"),loadout=deps.loadout;
    const rows=[],notes=[];
    for(const [atkKey,defKey,atk,def] of [["a","b",matchA,matchB],["b","a",matchB,matchA]]){
      const targets=groups(def).filter(G=>G.bodyguard&&G.characters.some(c=>hasKw(c.unit,"CHARACTER")));
      for(const e of atk?.found||[]){
        const u=e.unit||{},counts=loadout?(()=>{try{return loadout(u,e.models||1,e);}catch(x){return null;}})():null;
        for(const w of u.weapons||[]){
          if(!/precision/i.test(String(w.abilities||"")))continue;
          const pw=C.parseWeapon(w,"40k");if(isNaN(pw.strength))continue;
          const firers=counts?counts.get(w.name)||0:null;
          if(counts&&!firers)continue;
          for(const G of targets){
            const bg=G.bodyguard,leaders=G.characters.map(c=>c.unit);
            let bodyguard;
            try{bodyguard=C.parseTarget(bg.unit,"40k",{models:bg.models||1,leaders});}catch(x){bodyguard={compositionIssue:String(x.message)};}
            for(const ch of G.characters){
              if(!hasKw(ch.unit,"CHARACTER"))continue;
              const character=C.parseTarget(ch.unit,"40k",{models:1,leaders});
              const res=precisionExposure({weapon:pw,firers:firers||1,character,bodyguard},deps);
              rows.push({attacker:sideName(atkKey),attackerRef:sideName(atkKey)+":U"+((atk.found||[]).indexOf(e)+1),attackerUnit:u.name,weapon:w.name,melee:!!pw.melee,
                firers:firers,firersKnown:firers!=null,defender:sideName(defKey),character:ch.unit.name,bodyguard:bg.unit.name,
                characterRef:sideName(defKey)+":U"+((def.found||[]).indexOf(ch)+1),...res,pCharacterDies:round4(res.pCharacterDies)});
            }
          }
        }
      }
    }
    if(rows.some(r=>!r.firersKnown))notes.push("Firing models unknown for some rows; shown for one model.");
    return {rows,notes,scope:"One activation of one Precision weapon profile against a visible attached CHARACTER, no buffs, cover or stratagems; base rule 24.28."};
  }

  // ---------------------------------------------------------------- Heroic Intervention map
  const REACTION_WORDS=/heroic intervention|overwatch|counter-?offensive|rapid ingress|end of your opponent's (?:movement|charge) phase/i;
  // Only the detachments this army uses (setup.da / setup.db, "A + B"); a faction file such as SM holds every chapter's.
  // With no detachment chosen, every detachment is listed, as before.
  function detFilter(dets){
    const want=String(dets||"").split(" + ").map(x=>normName(x)).filter(Boolean);
    return name=>!want.length||want.includes(normName(name));
  }
  function normName(x){return String(x||"").toLowerCase().replace(/[’‘`]/g,"'").replace(/\s+/g," ").trim();}
  const cannotMove=u=>{const m=(Array.isArray(u?.models)?u.models:u?.models?[u.models]:[]).map(x=>x?.M);return m.length>0&&m.every(v=>/^[-–−]$/.test(String(v??"").trim()));};
  function reactionMap(match,armyRules,deps={},dets=""){
    const usesDet=detFilter(dets);
    const T=dep(deps,"tactics","WHTactics");
    const map=[],excluded=[],unverified=[];
    for(const G of groups(match)){
      const units=G.members.map(m=>m.unit||{});
      const vehicle=units.some(u=>hasKw(u,"VEHICLE")),charWalker=units.some(u=>hasKw(u,"CHARACTER")||hasKw(u,"WALKER"));
      const modes=[];
      for(const mode of ["leap","fray"]){
        const r=T.heroic({mode,vehicle,characterOrWalker:vehicle?charWalker:undefined});
        if(r.status!=="ineligible")modes.push({mode,cost:r.cost,cap:r.cap});
      }
      // core rule 02.02: a model with a Move of "-" can be set up but otherwise cannot be moved, so it makes no charge move
      if(units.some(cannotMove)){excluded.push({unit:G.name,reason:"Move “-”: it cannot be moved, so it cannot charge"});continue;}
      if(!modes.length){excluded.push({unit:G.name,reason:"VEHICLE that is not a CHARACTER or WALKER"});continue;}
      const notes=[];
      if(units.some(u=>hasKw(u,"AIRCRAFT")))notes.push("AIRCRAFT: charge restrictions not checked");
      if(units.some(u=>hasKw(u,"FORTIFICATION")))notes.push("FORTIFICATION: charge restrictions not checked");
      map.push({unit:G.name,modes,status:notes.length?"unverified":"base rule",notes});
      for(const u of units)for(const a of u.abilities||[])
        if(REACTION_WORDS.test((a.name||"")+" "+(a.text||"")))unverified.push({source:u.name+": "+a.name,status:"unverified"});
    }
    for(const d of (armyRules?.detachments||[]).filter(d=>usesDet(d.name)))for(const a of d.abilities||[])
      if(REACTION_WORDS.test((a.name||"")+" "+(a.text||"")))unverified.push({source:"Detachment "+d.name+": "+a.name,status:"unverified"});
    for(const s of (armyRules?.stratagems||[]).filter(s=>!s.detachment||usesDet(s.detachment)))
      if(REACTION_WORDS.test((s.name||"")+" "+(s.text||s.description||"")))unverified.push({source:"Stratagem "+s.name,status:"unverified"});
    return {map,excluded,unverified,scope:"Base Heroic Intervention 15.11: end of the opponent's Charge phase; Leap to Defend 1 CP (roll up to 12\", only enemies that charged); Into the Fray 2 CP (any enemy within 6\", roll capped at 6). On the table each unit must also be unengaged, not battle-shocked, not rapid-disembarked, and within reach."};
  }

  // ---------------------------------------------------------------- geometry
  const EDGE=6, GAP=8, CONTROL=3;
  function inPoly(p,x,y){let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [xi,yi]=p[i],[xj,yj]=p[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c;}return c;}
  function segDist(x,y,ax,ay,bx,by){const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l)):0;return Math.hypot(ax+t*dx-x,ay+t*dy-y);}
  // Exact distance from (x,y) to a zone {poly, cut:[cx,cy,r]} (polygon minus a disk).
  function zoneDist(z,x,y){
    const P=z.poly,cut=z.cut;
    const inDisk=(px,py)=>cut&&Math.hypot(px-cut[0],py-cut[1])<cut[2];
    let onEdge=false;
    for(let i=0,j=P.length-1;i<P.length;j=i++)if(segDist(x,y,P[j][0],P[j][1],P[i][0],P[i][1])<1e-9)onEdge=true;
    if((inPoly(P,x,y)||onEdge)&&!inDisk(x,y))return 0;
    let m=Infinity;
    for(let i=0,j=P.length-1;i<P.length;j=i++){
      const [ax,ay]=P[j],[bx,by]=P[i];
      if(!cut){m=Math.min(m,segDist(x,y,ax,ay,bx,by));continue;}
      // parts of the edge outside the disk
      const dx=bx-ax,dy=by-ay,fx=ax-cut[0],fy=ay-cut[1],a=dx*dx+dy*dy,b=2*(fx*dx+fy*dy),c=fx*fx+fy*fy-cut[2]*cut[2],disc=b*b-4*a*c;
      let parts=[[0,1]];
      if(disc>0){const t1=(-b-Math.sqrt(disc))/(2*a),t2=(-b+Math.sqrt(disc))/(2*a);parts=[[0,Math.min(1,Math.max(0,t1))],[Math.max(0,Math.min(1,t2)),1]].filter(([s,e])=>e-s>1e-12);}
      for(const [s,e] of parts)m=Math.min(m,segDist(x,y,ax+s*dx,ay+s*dy,ax+e*dx,ay+e*dy));
    }
    if(cut){ // arc of the disk boundary inside the polygon
      const d=Math.hypot(x-cut[0],y-cut[1]);
      if(d>1e-12){const px=cut[0]+(x-cut[0])/d*cut[2],py=cut[1]+(y-cut[1])/d*cut[2];if(inPoly(P,px,py))m=Math.min(m,Math.abs(d-cut[2]));}
    }
    return m;
  }
  const inZone=(z,x,y)=>zoneDist(z,x,y)===0;
  function cardOf(name,deps){
    const D=dep(deps,"deployments","DEPLOY40K");if(!D||!name)return null;
    const key=Object.keys(D).find(n=>String(name).toLowerCase().includes(n.toLowerCase()));
    return key?{name:key,card:D[key]}:null;
  }
  // Legal arrival points on a 1" grid (model centres; base sizes ignored).
  // enemies: [{zone}] or [{x,y,r}] (r = radius of the enemy footprint, 0 for a point).
  function arrivalArea({deployment,side,round,method,enemies=null},deps={}){
    const c=cardOf(deployment,deps);if(!c)return {status:"unknown",reason:"Deployment card not recognised"};
    if(!["deep-strike","strategic-reserves"].includes(method))return {status:"invalid",reason:"Unknown arrival method"};
    if(!Number.isInteger(round)||round<1||round>5)return {status:"invalid",reason:"Invalid round"};
    if(round<2)return {status:"ineligible",reason:"Ordinary reserves and Deep Strike do not arrive in round one",points:[],objectives:[]};
    const own=side==="A"?"A":"D",opp=side==="A"?"D":"A";
    const W=44,H=60,enemyZone=c.card[opp];
    const placed=enemies||[{zone:enemyZone}];
    const enemyDist=(x,y)=>Math.min(...placed.map(e=>e.zone?zoneDist(e.zone,x,y):Math.max(0,Math.hypot(x-e.x,y-e.y)-(e.r||0))));
    const pts=[];
    for(let x=0;x<=W;x++)for(let y=0;y<=H;y++){
      if(enemyDist(x,y)<=GAP)continue;
      if(method==="strategic-reserves"){
        if(Math.min(x,y,W-x,H-y)>EDGE)continue;
        if(round<3&&inZone(enemyZone,x,y))continue;
      }
      pts.push([x,y]);
    }
    const objectives=(c.card.obj||[]).map(([n,x,y])=>{
      let best=Infinity;for(const [px,py] of pts)best=Math.min(best,Math.hypot(px-x,py-y));
      return {name:n,inRange:best<=CONTROL,nearest:Number.isFinite(best)?Math.round(best*10)/10:null};
    });
    return {status:"computed",deployment:c.name,side,round,method,points:pts,share:pts.length/((W+1)*(H+1)),objectives,
      enemyAssumption:enemies?"placed enemies supplied":"every enemy model still wholly in its deployment zone (best case for the arriving side)",own};
  }
  function chargeOdds(distance,mod=0,deps={}){const T=dep(deps,"tactics","WHTactics");return T.chargeChance(distance,mod);}

  // ---------------------------------------------------------------- reserve and turn-1 threats
  function reserveTable(match,side,setup,deps={}){
    const T=dep(deps,"tactics","WHTactics");
    const dname=setup?.lay,card=cardOf(dname,deps),G=groups(match);
    const pts=G.map(x=>x.members.map(entryPoints));
    const known=pts.every(p=>p.every(v=>v!=null)),total=known?pts.flat().reduce((a,b)=>a+b,0):null;
    const rows=[],over=[];
    const areas={};
    const area=(method,round)=>{const k=method+round;if(!(k in areas))areas[k]=card?arrivalArea({deployment:dname,side,round,method},deps):null;return areas[k];};
    G.forEach((g,i)=>{
      const units=g.members.map(m=>m.unit||{}),text=units.map(abilityText).join(" | ");
      const groupPts=pts[i].every(v=>v!=null)?pts[i].reduce((a,b)=>a+b,0):null;
      const fort=units.some(u=>hasKw(u,"FORTIFICATION"));
      const ds=hasDeepStrike(g,match),grant=dsGrant(g,match),partialGrant=!ds&&dsGrantPartial(g,match);
      const someDs=!ds&&(!!partialGrant||units.some(u=>/\bdeep strike\b/i.test(abilityText(u))));
      const pre=preBattle(g),scouts=pre.scouts,infil=pre.infiltrators;
      const roundOne=/(first battle round|battle round 1\b|round one)[^|]{0,160}(set (?:it |this unit )?up|arrive|deep strike|reserves)|(set (?:it |this unit )?up|arrive|deep strike|reserves)[^|]{0,160}(first battle round|battle round 1\b)/i.test(text);
      const chargeMod=/add 1 to (?:the )?charge rolls?/i.test(text)?1:0;
      const overLimit=total!=null&&groupPts!=null&&groupPts>total/2;
      if(overLimit)over.push(g.name);
      if(fort)return;
      const methods=[];
      if(ds)methods.push("deep-strike");
      if(someDs)methods.push("deep-strike-partial");
      if(scouts)methods.push("scouts");
      if(infil)methods.push("infiltrators");
      const row={unit:g.name,points:groupPts,overLimit,methods,earliest:null,arrival:null,charge:null,objectives:null,notes:[]};
      if(overLimit)row.notes.push("over half the army's points: cannot be placed in strategic reserves");
      if(someDs)row.notes.push("Deep Strike unverified for the whole unit. Check any conditional grant.");
      if(grant)row.notes.push(`Deep Strike from ${grant.source}${grant.max?` (up to ${grant.max} ${grant.keyword} units, chosen at Declare Battle Formations)`:""}`);
      if(partialGrant)row.notes.push(`${partialGrant.source} gives ${partialGrant.keyword} units Deep Strike; not every model here is ${partialGrant.keyword}`);
      if(pre.partial.length)row.notes.push(pre.partial.join(" and ")+" on some models only: the whole unit needs it");
      if(roundOne)row.notes.push("ability text mentions round-one arrival: exception unverified");
      if(chargeMod)row.notes.push("ability text mentions +1 to charge: conditions unverified");
      if(overLimit){
        row.earliest="cannot start in reserves";row.methods=methods.filter(m=>m==="scouts"||m==="infiltrators");
        rows.push(row);
      }else if(ds){
        const a=area("deep-strike",2);
        row.earliest=roundOne?"round 1 claimed (unverified); base rule round 2":"round 2";
        row.charge={base:T.chargeChance(GAP+0.01),modified:chargeMod?T.chargeChance(GAP+0.01,chargeMod):null};
        if(a&&a.status==="computed"){row.arrival=Math.round(a.share*100)+"% of the table";row.objectives=a.objectives.filter(o=>o.inRange).map(o=>o.name);}
        rows.push(row);
      }else if(scouts||infil){
        row.earliest="pre-battle (on the table in round 1)";
        rows.push(row);
      }else if(roundOne)rows.push(row);
    });
    const sr2=card?area("strategic-reserves",2):null,sr3=card?area("strategic-reserves",3):null;
    const strategic={earliest:"round 2",chargeBase:T.chargeChance(GAP+0.01),
      round2:sr2&&sr2.status==="computed"?{share:sr2.share,objectives:sr2.objectives.filter(o=>o.inRange).map(o=>o.name)}:null,
      round3:sr3&&sr3.status==="computed"?{share:sr3.share,objectives:sr3.objectives.filter(o=>o.inRange).map(o=>o.name)}:null,
      limit:total!=null?Math.floor(total/2):null,totalPoints:total};
    return {side,deployment:card?card.name:null,rows,overLimit:over,strategic,
      scope:"Base rules: Deep Strike and strategic reserves arrive from round 2, more than 8\" from every enemy (so the first charge needs 9+ on 2D6); strategic reserves arrive within 6\" of a table edge and not in the enemy deployment zone before round 3; at most half the army's points in reserves. Arrival areas assume every enemy is still in its deployment zone, on a 1\" grid of model centres; terrain and base sizes ignored."};
  }

  // ---------------------------------------------------------------- opening tempo
  /* reach[side][objectiveId] = own movement phases needed before the unit is in control range
   * (0 = in range at deployment). objectives: [{id, kind: homeA|homeB|central|expansion, territory}].
   * Returns, per first-turn branch and side, the primary VP range for rounds 1 and 2:
   * lo = only objectives the enemy cannot reach in time, hi = every objective you can reach. */
  function scoringWindows(round){return round===1?[["own-end",1]]:[["command",1],["own-end",2]];}
  function tempo({deck,ma,mb,objectives,reach,firstTurns=["A","B"]},deps={}){
    const M=dep(deps,"mission","WHMission");
    const norm=x=>String(x||"").trim().toLowerCase();
    const fd=x=>(deck?.force_dispositions||[]).find(f=>norm(f)===norm(x));
    const a=fd(ma),b=fd(mb);
    if(!a||!b)return {status:"unknown",reason:"Both force dispositions are needed to fix the primary missions",branches:null};
    const primary={A:deck.matrix[a][b],B:deck.matrix[b][a]};
    const branches={};
    for(const ft of firstTurns){
      branches[ft]={};
      for(const side of ["A","B"]){
        const enemy=side==="A"?"B":"A",first=ft===side,out={mission:primary[side]};
        let prev={lo:null,hi:null};
        for(const round of [1,2]){
          const rr={lo:0,hi:0,unknown:[],events:[],windows:[]};
          for(const [window,ownMoves] of scoringWindows(round)){
            // enemy movement phases completed by this scoring moment
            const enemyMoves=first?(round===1?0:1):(round===1?1:2);
            const can=(s,id,n)=>{const v=reach?.[s]?.[id];return v!=null&&v<=n;};
            const rowsFor=mode=>objectives.map(o=>{
              const mine=can(side,o.id,ownMoves),theirs=can(enemy,o.id,enemyMoves);
              let controller="none";
              if(mine&&!theirs)controller=side;else if(theirs&&!mine)controller=enemy;
              else if(mine&&theirs)controller=mode==="hi"?side:enemy;
              return {id:o.id,kind:o.kind,territory:o.territory??null,controller,
                startController:window==="own-end"&&round===2?(prev[mode]?.find(p=>p.id===o.id)?.controller??"none"):"none"};
            });
            const lines=M.clauses(primary[side],round,window)||[];
            for(const mode of ["lo","hi"]){
              const rows=rowsFor(mode),facts=M.objectiveFacts(rows,side);
              const res=M.evaluate({mission:primary[side],round,window,facts});
              if(res.status==="invalid")return {status:"invalid",reason:res.error};
              rr[mode]+=res.knownRaw;
              if(mode==="hi"){
                for(const d of res.details)if(d.missing.length){
                  const objKeys=d.missing.filter(k=>M.objectiveFields.has(k));
                  (objKeys.length?rr.unknown:rr.events).push(d.label+" ("+window+")");
                }
              }
              if(window==="own-end"&&round===1)prev[mode]=rows;
              if(window==="command"&&round===2)prev[mode]=prev[mode]||rows;
            }
            rr.windows.push({window,ownMoves,enemyMoves,clauses:lines.map(l=>l.id)});
          }
          rr.lo=Math.min(15,rr.lo);rr.hi=Math.min(15,rr.hi);
          rr.status=rr.unknown.length||rr.events.length||rr.lo!==rr.hi?"range":"calculated";
          out["R"+round]=rr;
        }
        out.total={lo:Math.min(45,out.R1.lo+out.R2.lo),hi:Math.min(45,out.R1.hi+out.R2.hi)};
        branches[ft][side]=out;
      }
    }
    return {status:"computed",primary,branches,scope:"Primary VP from objective control only, rounds 1-2, per first-turn branch. lo: you hold only objectives the enemy cannot reach first; hi: you hold every objective you can reach. Event clauses (kills, actions) are listed, not scored; unknown territory stays unknown. Caps: 15 per round, 45 per game."};
  }
  /* Scouts and Infiltrators for one unit on the table (2026-12-22). Every model needs the ability, so an attached group
   * has it only when each member does: its own core ability, a "this unit has" or "the bearer's unit has" grant, or a grant
   * to the leader that names the unit it joined. Scouts takes the shortest distance in the group. partial: some models
   * have it and others don't, so the unit can't use it. */
  function preBattle(G){
    const list=e=>(e.unit?.abilities||[]).filter(a=>!/wargear/i.test(a.type||"")||typeof urHasGear!=="function"||urHasGear(e.unit,e,a.name));
    const words=t=>String(t||"").toLowerCase().replace(/[’‘]/g,"'").replace(/[^a-z0-9' ]+/g," ").replace(/s\b/g,"").replace(/\s+/g," ").trim();
    const read=t=>({scouts:+(String(t).match(/\bscouts (\d+)/i)||[])[1]||null,infiltrators:/\binfiltrators\b/i.test(t)});
    const got=G.members.map(()=>({scouts:null,infiltrators:false}));
    const give=(i,r)=>{if(r.scouts)got[i].scouts=Math.max(got[i].scouts||0,r.scouts);if(r.infiltrators)got[i].infiltrators=true;};
    const body=G.bodyguard,sentences=t=>String(t||"").split(/(?<=[.])\s*/);
    G.members.forEach((e,i)=>{for(const a of list(e)){
      if(/^\s*(scouts \d|infiltrators)/i.test(a.name||""))give(i,read(a.name));
      for(const s of sentences(a.text)){
        const r=read(s);if(!r.scouts&&!r.infiltrators)continue;
        if(/^\W*this unit has\b/i.test(s)||/\bbearer['’]s unit has\b/i.test(s))G.members.forEach((_,j)=>give(j,r));
        // "If this model is attached to a X unit ..., this model has ..." and "While this model is leading a X unit, it has ..."
        else if(body&&e!==body&&/\b(?:attached to|leading) an? /i.test(s)&&/\b(?:this model|it) (?:has|gains)\b/i.test(s)&&words(s).includes(words(body.unit?.name)))give(i,r);
        // "If this unit has a Leader unit attached to it ..., that Leader unit gains ..."
        else if(e===body&&/\bthat leader unit gains\b/i.test(s)&&(!/\bembarked\b/i.test(s)||e.deploy?.kind==="embarked"))G.members.forEach((m,j)=>{if(m!==body)give(j,r);});
      }
    }});
    const all=got.every(g=>g.scouts),inf=got.every(g=>g.infiltrators);
    return {scouts:all?Math.min(...got.map(g=>g.scouts)):null,infiltrators:inf,
      partial:[!all&&got.some(g=>g.scouts)?"Scouts":null,!inf&&got.some(g=>g.infiltrators)?"Infiltrators":null].filter(Boolean)};
  }
  const slowest=G=>{const v=G.members.flatMap(e=>(e.unit?.models||[]).slice(0,1).map(m=>parseInt(m.M)));return v.length&&v.every(x=>x>0)?Math.min(...v):null;};
  // What a unit can do before and during its first moves: {move, scouts, infiltrators, embarked, ride:{name, move}}.
  function openingMoves(G,match){
    const d=G.members.map(e=>e.deploy).find(x=>x?.kind==="embarked"),pre=preBattle(G);
    const carrier=d?.t?(match?.found||[]).find(e=>e.unit?.name===d.t&&e.deploy?.kind!=="reserves"):null,speed=carrier?slowest({members:[carrier]}):null;
    return {move:slowest(G),...pre,embarked:!!d,ride:speed?{name:carrier.unit.name,move:speed}:null};
  }
  /* Movement phases a unit needs before it can stand within 3" of (x, y), over open ground from the edge of its zone.
   * Infiltrators set up anywhere more than 8" from the enemy zone. Scouts moves before round 1, ending more than 8" from
   * the enemy zone. A passenger rides, then gets out within 3" of the carrier (rapid exit: no further move that turn) and
   * walks after that. rounds: null when the unit's start isn't known. */
  function openingReach(f,zone,enemyZone,x,y){
    const d=Math.max(0,zoneDist(zone,x,y)-CONTROL),none={rounds:null,via:null};
    if(d===0&&(!f.embarked||f.ride))return {rounds:0,via:"deployment"};
    if(!f.move)return none;
    const limit=Math.max(0,GAP+0.01-zoneDist(enemyZone,x,y)-CONTROL),steps=v=>v<=1e-9?0:Math.ceil(v/f.move-1e-9);
    if(f.embarked){
      if(!f.ride)return none;
      for(let r=1;r<=20;r++)for(let k=0;k<=r;k++)
        if(k*f.ride.move+3+(r-k)*f.move>=d-1e-9)return {rounds:r,via:k?"transport":"move"};
      return none;
    }
    let best={rounds:steps(d),via:"move"};
    const take=(v,via)=>{const n=steps(v);if(n<best.rounds)best={rounds:n,via};};
    if(f.scouts)take(Math.max(d-f.scouts,Math.min(d,limit)),"Scouts");
    if(f.infiltrators)take(Math.min(d,limit),"Infiltrators");
    return best;
  }
  // Movement phases each side needs to put a unit in range of each objective (normal moves over
  // open ground, no Advance; Infiltrators, Scouts and stated transports included, see openingMoves).
  function reachFromBoard(setup,matchA,matchB,deps={}){
    const c=cardOf(setup?.lay,deps);if(!c)return null;
    const objectives=c.card.obj.map(([n,x,y],i)=>{
      const kind=/attacker home/i.test(n)?"homeA":/defender home/i.test(n)?"homeB":/centre/i.test(n)?"central":"expansion";
      return {id:"O"+(i+1),name:n,x,y,kind,territory:kind==="homeA"?"A":kind==="homeB"?"B":kind==="central"?"neutral":null};
    });
    const reach={};
    for(const [side,m,zone,other] of [["A",matchA,c.card.A,c.card.D],["B",matchB,c.card.D,c.card.A]]){
      const units=groups(m).filter(G=>!G.members.some(e=>e.deploy?.kind==="reserves"))
        .map(G=>openingMoves(G,m)).filter(f=>f.move>0&&(!f.embarked||f.ride));
      reach[side]={};
      for(const o of objectives){
        const n=units.map(f=>openingReach(f,zone,other,o.x,o.y).rounds).filter(v=>v!=null);
        reach[side][o.id]=Math.max(0,zoneDist(zone,o.x,o.y)-CONTROL)===0?0:n.length?Math.min(...n):null;
      }
      reach[side].fastest=units.length?Math.max(...units.map(f=>f.move)):0;
    }
    return {deployment:c.name,objectives,reach};
  }

  // ---------------------------------------------------------------- secondaries
  /* Our own summaries in missions_40k.json, as executable clauses. Each card: when, facts and
   * a VP function per mode (fixed/tactical). "timing":"unstated" marks cards whose summary does
   * not say when they score: the VP per event is computed, the window is not certified. */
  const n0=v=>Number.isInteger(v)&&v>=0;
  const SECONDARIES={
    "No Prisoners":{when:"any-end",facts:["kills"],vp:f=>Math.min(5,2*f.kills)},
    "Overwhelming Force":{when:"any-end",facts:["objectiveKills"],vp:f=>Math.min(5,3*f.objectiveKills)},
    "Plunder":{when:"own-end",facts:["plundered"],vp:f=>f.plundered?5:0},
    "Display of Might":{when:"any-end",facts:["ownNML","enemyNML"],vp:(f,m,w)=>f.ownNML>f.enemyNML?(w==="own-end"?2:5):0},
    "Outflank":{when:"own-end",facts:["edgeUnits","oppositeEdges"],vp:f=>f.oppositeEdges&&f.edgeUnits>=2?5:f.edgeUnits>=1?3:0},
    "Beacon":{when:"opponent-end",facts:["beaconOutsideZone","beaconOutsideTerritory"],vp:f=>f.beaconOutsideTerritory?5:f.beaconOutsideZone?3:0},
    "Cleanse":{when:"own-end",facts:["cleansed"],vp:f=>f.cleansed>=2?5:f.cleansed===1?2:0},
    "A Grievous Blow":{when:"unstated",facts:["bigUnitsDestroyed"],vp:(f,m)=>Math.min(5,(m==="fixed"?4:5)*f.bigUnitsDestroyed)},
    "Defend Stronghold":{when:"opponent-end",min:2,facts:["home","noEnemyInZone"],vp:f=>f.home?3+(f.noEnemyInZone?2:0):0},
    "Engage on All Fronts":{when:"own-end",facts:["quarters"],vp:(f,m)=>f.quarters>=4?(m==="fixed"?4:5):f.quarters>=3?(m==="fixed"?2:3):0},
    "Secure No Man's Land":{when:"own-end",facts:["nmlObjectives"],vp:f=>f.nmlObjectives>=2?5:0},
    "Forward Position":{when:"own-end",facts:["forward"],vp:f=>f.forward?5:0},
    "Centre Ground":{when:"own-end",facts:["centreUnit","enemyWithin3","enemyWithin6"],vp:f=>!f.centreUnit||f.enemyWithin3?0:f.enemyWithin6?3:5},
    "Assassination":{when:"unstated",facts:["charactersDestroyed","bigCharactersDestroyed","allCharactersDead"],
      vp:(f,m)=>m==="fixed"?3*f.charactersDestroyed+f.bigCharactersDestroyed:(f.charactersDestroyed>0||f.allCharactersDead?5:0)},
    "A Tempting Target":{when:"own-end",facts:["temptingHeld"],vp:f=>f.temptingHeld?5:0},
    "Behind Enemy Lines":{when:"own-end",facts:["unitsInEnemyZone"],vp:f=>Math.min(5,3*f.unitsInEnemyZone)},
    "Bring It Down":{when:"unstated",facts:["bigModelsDestroyed"],vp:(f,m)=>Math.min(5,(m==="fixed"?4:5)*f.bigModelsDestroyed)},
    "Burden of Trust":{when:"opponent-end",facts:["guarded"],vp:f=>Math.min(5,2*f.guarded)}
  };
  const SEC_BOOL=new Set(["plundered","oppositeEdges","beaconOutsideZone","beaconOutsideTerritory","home","noEnemyInZone","forward","centreUnit","enemyWithin3","enemyWithin6","allCharactersDead","temptingHeld"]);
  function scoreSecondary({card,mode="tactical",window,round,facts={}}){
    const c=SECONDARIES[card];
    if(!c)return {status:"unsupported",reason:"No executable clause for this card"};
    if(!["fixed","tactical"].includes(mode))return {status:"invalid",reason:"Mode must be fixed or tactical"};
    if(!Number.isInteger(round)||round<1||round>5)return {status:"invalid",reason:"Invalid round"};
    if(c.min&&round<c.min)return {status:"calculated",vp:0,reason:"Scores from round "+c.min};
    if(c.when!=="unstated"){
      const ok=c.when==="any-end"?["own-end","opponent-end"].includes(window):c.when==="opponent-end"?(window==="opponent-end"||(round===5&&window==="own-end")):window==="own-end";
      if(!ok)return {status:"calculated",vp:0,reason:"Not scored in this window"};
    }
    const missing=c.facts.filter(k=>facts[k]==null);
    if(missing.length)return {status:"unknown",missing};
    for(const k of c.facts)if(!n0(facts[k])||(SEC_BOOL.has(k)&&facts[k]>1)||(k==="quarters"&&facts[k]>4))return {status:"invalid",reason:"Invalid fact "+k};
    const vp=c.vp(facts,mode,window);
    return {status:c.when==="unstated"?"conditional":"calculated",vp,timing:c.when==="unstated"?"scoring window not stated in our summary; check the printed card":c.when};
  }
  // Roster access: which tactical cards each list can score against the other, or cannot be scored against it.
  function secondaryTable(matchA,matchB,deck,deps={}){
    const cards=Object.keys(deck?.secondaries||{});
    const profile=m=>{
      const G=groups(m),found=m?.found||[];
      const chars=found.filter(e=>hasKw(e.unit,"CHARACTER")),models=e=>(e.unit?.models||[]);
      const wOf=e=>Math.max(0,...models(e).map(x=>parseInt(x.W)||0));
      const big=found.filter(e=>wOf(e)>=10);
      const strength13=G.filter(x=>x.members.reduce((n,e)=>n+(e.models||0),0)>=13);
      const ds=G.filter(g=>hasDeepStrike(g,m));
      const fwd=G.filter(x=>{const p=preBattle(x);return p.scouts||p.infiltrators;});
      const fast=G.filter(x=>Math.min(...x.members.map(e=>parseInt(models(e)[0]?.M)||0))>=10);
      return {units:G.length,chars:chars.map(e=>({name:e.unit.name,w4:wOf(e)>=4})),big:big.map(e=>e.unit.name),strength13:strength13.map(x=>x.name),ds:ds.map(x=>x.name),fwd:fwd.map(x=>x.name),fast:fast.map(x=>x.name)};
    };
    const P={A:profile(matchA),B:profile(matchB)};
    const rows=[];
    for(const card of cards){
      const c=SECONDARIES[card];
      const row={card,support:c?(c.when==="unstated"?"scored; timing unverified":"scored"):"unsupported",A:null,B:null};
      for(const side of ["A","B"]){
        const me=P[side],them=P[side==="A"?"B":"A"];
        let score,deny;
        if(card==="Assassination"){score=them.chars.length?`${them.chars.length} enemy CHARACTER${them.chars.length>1?"s":""} to kill (${them.chars.map(c=>c.name).join(", ")})`:"cannot score: no enemy CHARACTERS";deny=me.chars.length?`${me.chars.length} of your CHARACTERS exposed`:"cannot be scored against you";}
        else if(card==="Bring It Down"){score=them.big.length?`targets: ${them.big.join(", ")}`:"cannot score: no enemy W10+ models";deny=me.big.length?`exposed: ${me.big.join(", ")}`:"cannot be scored against you";}
        else if(card==="A Grievous Blow"){score=them.strength13.length?`targets: ${them.strength13.join(", ")}`:"cannot score: no enemy unit of 13+ models";deny=me.strength13.length?`exposed: ${me.strength13.join(", ")}`:"cannot be scored against you";}
        else if(card==="No Prisoners"||card==="Overwhelming Force"){score=`kill-based; ${them.units} enemy units`;deny="trade carefully; every unit counts";}
        else if(card==="Behind Enemy Lines"||card==="Outflank"){score=me.ds.length||me.fast.length?`Deep Strike: ${me.ds.join(", ")||"none"}; Move 10"+: ${me.fast.join(", ")||"none"}`:"no Deep Strike or Move 10\"+ units: walking units only";deny="board-dependent";}
        else{score="board-dependent";deny="board-dependent";}
        row[side]={score,deny};
      }
      rows.push(row);
    }
    const missing=cards.filter(c=>!SECONDARIES[c]);
    return {rows,profile:P,missing,defaultMode:"tactical",
      scope:"Roster facts only: whether a card has legal targets in the enemy list. Position cards depend on the board and are not forecast. Tactical is assumed unless the user says Fixed."};
  }

  // ---------------------------------------------------------------- all facts, prompt block, page
  function compute(setup,matchA,matchB,deps={}){
    const deck=dep(deps,"deck",null)||(typeof deps.deckFn==="function"?deps.deckFn():null);
    const out={version:VERSION,deployment:cardOf(setup?.lay,deps)?.name||null,
      precision:precisionTable(matchA,matchB,deps),
      reactions:{A:reactionMap(matchA,deps.rulesA,deps,setup?.da),B:reactionMap(matchB,deps.rulesB,deps,setup?.db)},
      reserves:{A:reserveTable(matchA,"A",setup,deps),B:reserveTable(matchB,"B",setup,deps)},
      secondaries:deck?secondaryTable(matchA,matchB,deck,deps):null,tempo:null,secondaryMode:/\bfixed\b/i.test(String(setup?.sec||""))?"fixed":"tactical"};
    const R=reachFromBoard(setup,matchA,matchB,deps);
    if(R&&deck){
      out.tempo=tempo({deck,ma:setup.ma,mb:setup.mb,objectives:R.objectives,reach:R.reach,firstTurns:["A","B"].includes(setup.ft)?[setup.ft]:["A","B"]},deps);
      out.tempo.board=R;
    }else out.tempo={status:"unknown",reason:R?"Mission deck not loaded":"Deployment card not given"};
    return out;
  }
  function factsBlock(F,names={A:"Army A",B:"Army B"}){
    if(!F)return "";
    const L=[];
    L.push(`RULES IN PLAY (computed by the page from these two lists; ${F.version}). Treat as authoritative within each stated scope and tag [Maths] or [Rule]. Do not contradict a row; if you think one is wrong, say why and tag it [Unverified].`);
    // Precision
    const pr=F.precision.rows.filter(r=>r.status==="exact"&&r.pCharacterDies>0);
    const pf=F.precision.rows.filter(r=>r.status==="flagged");
    L.push("PRECISION EXPOSURE [Maths] ("+F.precision.scope+"):");
    if(!F.precision.rows.length)L.push("- No Precision weapon in either list can target an attached CHARACTER.");
    for(const r of pr.slice().sort((x,y)=>y.pCharacterDies-x.pCharacterDies).slice(0,20))L.push(`- ${r.attackerRef} ${r.attackerUnit} ${r.weapon}${r.firersKnown?` (${r.firers} model${r.firers>1?"s":""})`:" (one model; count unknown)"} kills ${r.characterRef} ${r.character} (with ${r.bodyguard}) in one activation: ${pct(r.pCharacterDies)}. The bodyguard does not protect it from these attacks.`);
    for(const r of F.precision.rows.filter(r=>r.status==="exact"&&!r.pCharacterDies))L.push(`- ${r.attackerUnit} ${r.weapon} cannot kill ${r.character} in one activation (0%).`);
    for(const r of pf)L.push(`- ${r.attackerUnit} ${r.weapon} vs ${r.character}: not resolved (${r.reason}).`);
    // Reactions
    L.push("HEROIC INTERVENTION [Rule] ("+F.reactions.A.scope+"):");
    for(const s of ["A","B"]){
      const R=F.reactions[s];
      L.push(`- ${names[s]} can intervene with: ${R.map.map(x=>x.unit+(x.notes.length?" ("+x.notes.join("; ")+")":"")).join("; ")||"none"}.`+
        (R.excluded.length?` Cannot: ${R.excluded.map(x=>x.unit+" ("+x.reason+")").join("; ")}.`:"")+
        (R.unverified.length?` Faction rules mentioning reactions (unverified, read the text): ${R.unverified.map(x=>x.source).join("; ")}.`:""));
    }
    // Reserves
    L.push("RESERVES AND TURN-1 ARRIVALS [Rule]/[Maths] ("+F.reserves.A.scope+"):");
    for(const s of ["A","B"]){
      const R=F.reserves[s];
      const rows=R.rows.map(r=>`${r.unit}: ${r.methods.join("/")||(r.overLimit?"on the table":"strategic reserves")}, ${r.overLimit?"":"earliest "}${r.earliest||"round 2"}`+
        (r.charge?`, first charge ${pct(r.charge.base)}${r.charge.modified!=null?` (${pct(r.charge.modified)} if its +1 applies)`:""}`:"")+
        (r.arrival?`, can arrive on ${r.arrival}`:"")+(r.objectives?`, in range of ${r.objectives.join(", ")||"no objective"} on arrival`:"")+
        (r.notes.length?` [${r.notes.join("; ")}]`:""));
      const st=R.strategic;
      L.push(`- ${names[s]}: ${rows.join("; ")||"no Deep Strike, Scouts or Infiltrators units"}. Strategic reserves: round 2 at the earliest`+
        (st.limit!=null?`, up to ${st.limit} pts`:"")+(st.round2?`, round-2 arrival area ${Math.round(st.round2.share*100)}% of the table, in range of ${st.round2.objectives.join(", ")||"no objective"}`:"")+
        (st.round3?`; round 3 ${Math.round(st.round3.share*100)}%`:"")+"."+(R.overLimit.length?` Over the 50% limit: ${R.overLimit.join(", ")}.`:""));
    }
    // Tempo
    const T=F.tempo;
    if(T&&T.status==="computed"){
      L.push("OPENING TEMPO [Maths] ("+T.scope+" Reach uses each side's fastest on-table unit, normal moves only, open ground):");
      for(const ft of Object.keys(T.branches))for(const s of ["A","B"]){
        const x=T.branches[ft][s],fmt=r=>r.lo===r.hi?String(r.lo):r.lo+"-"+r.hi;
        L.push(`- If ${names[ft]} goes first, ${names[s]} (${x.mission}): round 1 ${fmt(x.R1)} VP, round 2 ${fmt(x.R2)} VP from objectives`+
          ([...x.R1.events,...x.R2.events].length?`; plus event clauses: ${[...new Set([...x.R1.events,...x.R2.events])].join("; ")}`:"")+
          ([...x.R1.unknown,...x.R2.unknown].length?`; unknown: ${[...new Set([...x.R1.unknown,...x.R2.unknown])].join("; ")}`:"")+".");
      }
    }else L.push(`OPENING TEMPO: not computed (${T?.reason||"missing inputs"}).`);
    // Secondaries
    if(F.secondaries){
      L.push(`SECONDARIES [Mission] (${F.secondaries.scope} Mode assumed: ${F.secondaryMode}.):`);
      for(const r of F.secondaries.rows.filter(r=>["Assassination","Bring It Down","A Grievous Blow","Behind Enemy Lines"].includes(r.card)))
        L.push(`- ${r.card}: ${names.A} ${r.A.score}; ${names.B} ${r.B.score}.`);
      if(F.secondaries.missing.length)L.push("- Unsupported cards: "+F.secondaries.missing.join(", ")+".");
    }
    return L.join("\n");
  }

  // ---------------------------------------------------------------- claim checks
  const SAFE=/\b(safe|protected|shielded|immune|untouchable|can(?:'|no)t be (?:shot|targeted|sniped|picked out|reached)|cannot be (?:shot|targeted|sniped|picked out|reached)|out of reach)\b/i;
  function sentences(t){return String(t||"").split(/(?<=[.!?;])\s+|\n+/).map(s=>s.trim()).filter(Boolean);}
  function stringsOf(x,path="",out=[]){
    if(typeof x==="string")out.push({path,text:x});
    else if(Array.isArray(x))x.forEach((v,i)=>stringsOf(v,path+"["+i+"]",out));
    else if(x&&typeof x==="object")for(const [k,v] of Object.entries(x))stringsOf(v,path?path+"."+k:k,out);
    return out;
  }
  const mention=(s,name)=>{const n=String(name||"").toLowerCase();if(!n)return false;const t=s.toLowerCase();return t.includes(n)||n.split(/\s+/).filter(w=>w.length>4).some(w=>new RegExp("\\b"+w.replace(/[^a-z0-9]/g,"")+"\\b").test(t));};
  function checkClaims(plan,F){
    const flags=[];
    if(!F)return flags;
    const texts=stringsOf(plan);
    const exposed=F.precision.rows.filter(r=>r.status==="exact"&&r.pCharacterDies>0);
    const excluded=["A","B"].flatMap(s=>F.reactions[s].excluded.map(x=>({...x,side:s})));
    const noTargets=F.secondaries?F.secondaries.rows.flatMap(r=>["A","B"].filter(s=>/^cannot score/.test(r[s].score)).map(s=>({card:r.card,side:s,why:r[s].score}))):[];
    for(const {path,text} of texts)for(const s of sentences(text)){
      // Precision: a character called safe/protected while a Precision row can kill it
      if(SAFE.test(s))for(const r of exposed)if(mention(s,r.character)&&!/precision/i.test(s)){
        flags.push({kind:"precision",path,text:s,fact:`${r.attackerUnit} ${r.weapon} (Precision) kills ${r.character} in one activation ${pct(r.pCharacterDies)} of the time; the bodyguard does not stop it.`});break;
      }
      // Reserves: round-one arrival, or arrival within 8"
      if(/\b(deep strik\w*|reserves?|arriv\w*|drop(?:s|ping)? in)\b/i.test(s)){
        if(/\b(?:turn|round|battle round|T|R)\s*(?:1|one)\b|\bfirst (?:battle )?round\b|\bturn-1\b/i.test(s)&&!/\b(?:not|cannot|can't|no)\b[^.]{0,40}\b(?:turn|round)\s*(?:1|one)\b|\bfrom (?:turn|round) (?:2|two)\b/i.test(s)){
          const claimed=["A","B"].some(x=>F.reserves[x].rows.some(r=>r.notes.some(n=>/round-one/.test(n))&&mention(s,r.unit)));
          if(!claimed)flags.push({kind:"reserves",path,text:s,fact:"Ordinary reserves and Deep Strike arrive from round 2; no unit named here has a round-one exception in its rules."});
        }
        const near=[...s.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:"|”|''|inch(?:es)?)\s*(?:away|from|of)\b/gi)]
          .find(m=>+m[1]<=8&&!/(more than|over|beyond|outside)\s*$/i.test(s.slice(Math.max(0,m.index-14),m.index)));
        if(near&&/\b(deep strik\w*|arriv\w*|set up)\b/i.test(s))flags.push({kind:"reserves",path,text:s,fact:"Arriving units are set up more than 8\" from every enemy unit, so the first charge needs 9+ (28%)."});
        const c=s.match(/\b([2-8])\+?\s*(?:"|”|-inch|inch)?\s*charge\b/i);
        if(c&&/deep strik/i.test(s))flags.push({kind:"reserves",path,text:s,fact:"A charge after Deep Strike starts more than 8\" away: 9+ on 2D6 (10/36) without modifiers."});
      }
      // Heroic Intervention by an ineligible unit
      if(/heroic(?:ally)? interven/i.test(s))for(const x of excluded)if(mention(s,x.unit)){flags.push({kind:"reaction",path,text:s,fact:`${x.unit} cannot Heroically Intervene: ${x.reason}.`});break;}
      // Secondaries with no legal targets
      for(const x of noTargets)if(new RegExp("\\b"+x.card.replace(/[^A-Za-z ]/g,"")+"\\b","i").test(s)&&/\bscor\w*/i.test(s)&&!/\b(cannot|can't|no|not)\b/i.test(s)){
        flags.push({kind:"secondary",path,text:s,fact:`${x.card}: Army ${x.side} ${x.why}.`});
      }
    }
    // one flag per sentence and kind
    const seen=new Set();
    return flags.filter(f=>{const k=f.kind+"|"+f.text;if(seen.has(k))return false;seen.add(k);return true;});
  }

  // ---------------------------------------------------------------- page
  function html(F,names={A:"Army A",B:"Army B"},esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))){
    if(!F)return "";
    const tbl=(head,rows)=>`<div class="scroll"><table><thead><tr>${head.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")||`<tr><td colspan="${head.length}">none</td></tr>`}</tbody></table></div>`;
    const P=F.precision.rows;
    const out=[];
    out.push(`<h4>Precision exposure <span class="gtag t-maths">Maths</span></h4><p class="src">${esc(F.precision.scope)}</p>`+
      tbl(["Weapon","Character (bodyguard)","Kill chance"],P.map(r=>[esc(r.attackerRef+" "+r.attackerUnit+": "+r.weapon)+(r.firersKnown?` ×${r.firers}`:" <span class=\"src\">one model</span>"),esc(r.characterRef+" "+r.character)+` <span class="src">(${esc(r.bodyguard)})</span>`,
        r.status==="exact"?`<b>${pct(r.pCharacterDies)}</b>`:`<span class="src">flagged: ${esc(r.reason||"")}</span>`])));
    out.push(`<h4>Heroic Intervention <span class="gtag t-rule">Rule</span></h4><p class="src">${esc(F.reactions.A.scope)}</p>`+
      tbl(["Army","Can intervene","Cannot","Unverified faction rules"],["A","B"].map(s=>{const R=F.reactions[s];return [esc(names[s]),esc(R.map.map(x=>x.unit+(x.notes.length?" ("+x.notes.join("; ")+")":"")).join("; ")||"none"),esc(R.excluded.map(x=>x.unit).join("; ")||"–"),esc(R.unverified.map(x=>x.source).join("; ")||"–")];})));
    out.push(`<h4>Reserves and turn-1 arrivals <span class="gtag t-rule">Rule</span></h4><p class="src">${esc(F.reserves.A.scope)}</p>`+
      tbl(["Army","Unit","Earliest","First charge","Arrival area","Objectives on arrival","Notes"],["A","B"].flatMap(s=>F.reserves[s].rows.map(r=>[esc(names[s]),esc(r.unit),esc(r.earliest||"round 2"),r.charge?pct(r.charge.base)+(r.charge.modified!=null?` (${pct(r.charge.modified)} with +1)`:""):"–",esc(r.arrival||"–"),esc(r.objectives?r.objectives.join(", ")||"none":"–"),esc(r.notes.join("; ")||"")]))));
    const T=F.tempo;
    if(T&&T.status==="computed"){
      const fmt=r=>r.lo===r.hi?String(r.lo):r.lo+"–"+r.hi;
      out.push(`<h4>Opening tempo <span class="gtag t-maths">Maths</span></h4><p class="src">${esc(T.scope)}</p>`+
        tbl(["First turn","Army (primary)","Round 1 VP","Round 2 VP","Not scored here"],Object.keys(T.branches).flatMap(ft=>["A","B"].map(s=>{const x=T.branches[ft][s];return [esc(names[ft]),esc(names[s]+" ("+x.mission+")"),fmt(x.R1),fmt(x.R2),esc([...new Set([...x.R1.events,...x.R2.events,...x.R1.unknown,...x.R2.unknown])].join("; ")||"–")];}))));
    }else out.push(`<h4>Opening tempo</h4><p class="src">Not computed: ${esc(T?.reason||"missing inputs")}.</p>`);
    if(F.secondaries)out.push(`<h4>Secondaries: can score / can deny <span class="gtag t-mission">Mission</span></h4><p class="src">${esc(F.secondaries.scope)}</p>`+
      tbl(["Card","Support",names.A+" scores",names.B+" scores"],F.secondaries.rows.map(r=>[esc(r.card),esc(r.support),esc(r.A.score),esc(r.B.score)])));
    return `<div class="rip">${out.join("")}</div>`;
  }
  function claimsHtml(flags,esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))){
    if(!flags||!flags.length)return `<p class="src">Rules-in-play check: no contradiction found with the computed Precision, reserve, Heroic Intervention or secondary facts.</p>`;
    return `<div class="warn"><b>Rules-in-play check: ${flags.length} claim${flags.length>1?"s":""} contradict the computed facts</b><ul class="plan">${flags.map(f=>`<li>“${esc(f.text)}” <span class="src">(${esc(f.path)})</span><br>${esc(f.fact)}</li>`).join("")}</ul></div>`;
  }

  const api={VERSION,groups,hasDeepStrike,precisionExposure,precisionTable,reactionMap,zoneDist,arrivalArea,chargeOdds,preBattle,openingMoves,openingReach,reserveTable,tempo,reachFromBoard,
    SECONDARIES,scoreSecondary,secondaryTable,compute,factsBlock,checkClaims,html,claimsHtml};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHRulesInPlay=api;
})(typeof globalThis!=="undefined"?globalThis:this);
