/* "Army breakdown": per-list measures computed by the page against the opposing list, not by Pip.
 * 1 unit swap impact, 2 role coverage, 3 points efficiency, 4 key-piece dependency, 5 durability profile,
 * 6 secondary fit, 7 threat ranges by round. Every number comes from the exact kernel in calc.js
 * (resolve / toDestroy) or from stated datasheet thresholds; anything the page cannot settle is listed
 * as flagged or not quantified, never approximated. No tournament or player data is used.
 * Depends on WHCalc (calc.js), WHRulesInPlay (rules_in_play.js: unit groups, zone distances, reserves,
 * Precision), WHTactics (charge odds) and the board.js deployment cards. In Node pass them in `deps`.
 */
(function(root){
  "use strict";
  const VERSION="army-breakdown.v1";
  const near=(file,name)=>{if(root[name])return root[name];try{return typeof module!=="undefined"&&module.exports&&typeof require==="function"?require(file):undefined;}catch(e){return undefined;}};
  const GLOBALS={WHCalc:()=>near("./calc.js","WHCalc"),WHTactics:()=>near("./tactics.js","WHTactics"),WHRulesInPlay:()=>near("./rules_in_play.js","WHRulesInPlay"),
    DEPLOY40K:()=>typeof DEPLOY40K!=="undefined"?DEPLOY40K:root.DEPLOY40K};
  const dep=(deps,key,name)=>deps&&deps[key]||(GLOBALS[name]?GLOBALS[name]():undefined);
  const kws=u=>(u?.keywords||[]).map(k=>String(k).toUpperCase());
  const hasKw=(u,k)=>kws(u).includes(k);
  const abilityText=u=>(u?.abilities||[]).map(a=>(a.name||"")+" "+(a.text||"")).join(" | ");
  const num=x=>{const v=parseInt(String(x??"").replace(/[^\d-]/g,""));return Number.isFinite(v)?v:null;};
  const r3=v=>v==null||!Number.isFinite(v)?v:Math.round(v*1000)/1000;
  const pct=v=>v==null?"unknown":Math.round(v*100)+"%";
  const isMelee=w=>/melee/i.test(w.type||"")||/^melee$/i.test(String(w.range||""));
  const baseName=n=>String(n).split(/\s+[–-]\s+|:\s+/)[0];
  const NO_ACTION=/^(CHARACTER|VEHICLE|MONSTER|AIRCRAFT|FORTIFICATION|FACTION TERRAIN|MANIFESTATION)$/;
  // Thresholds for the datasheet role tags (stated on the page; tags, not effectiveness claims).
  const ROLE_RULES={
    antiTank:{label:"Anti-tank",rule:"a weapon with Strength 9+ (or Anti-VEHICLE/MONSTER) and average Damage 2.5+"},
    antiInfantry:{label:"Anti-infantry",rule:"10+ attacks per activation from weapons with average Damage 2 or less (shooting or melee), or a Torrent, Blast or Anti-INFANTRY weapon"},
    screen:{label:"Screen",rule:"not a VEHICLE or MONSTER, and 10+ models, or 5+ models at 12 points or less each"},
    actionDoer:{label:"Action-doer",rule:"the unit (bodyguard, if led) is not a CHARACTER, VEHICLE, MONSTER, AIRCRAFT, FORTIFICATION, FACTION TERRAIN or MANIFESTATION (the page's existing action check)"},
    holder:{label:"Objective holder",rule:"8+ total Objective Control (OC x models)"}};
  const SHARE=0.25; // a unit counts as a kill piece when one activation removes 25%+ of the target's wounds on average

  function entryPoints(e){
    const ar=near("./army_rules.js","WHArmyRules");
    if(ar)return ar.priceOf(e,null,"40k").amount;
    // Standalone views may load only the combat scripts.
    if(e&&e.pts!=null&&Number.isFinite(+e.pts))return +e.pts;
    const pts=e?.unit?.points||[];if(!pts.length)return null;
    const exact=pts.find(p=>parseInt(p.models)===e.models);
    const p=exact||(pts.length===1?pts[0]:null);
    const v=p?parseInt(p.cost):NaN;return Number.isFinite(v)?v:null;
  }
  const memberModels=e=>e.models||1;
  const moveOf=e=>num((e.unit?.models||[])[0]?.M);
  const ocOf=e=>num((e.unit?.models||[])[0]?.OC);
  const wOf=e=>Math.max(0,...(e.unit?.models||[]).map(x=>num(x.W)||0));

  // ---------------------------------------------------------------- weapons and buffs
  // Attacking profiles of one roster entry: firing-model counts from the page's loadout (or every model),
  // pistols left out when the model has another ranged weapon, variants ("– strike"/"– sweep") grouped.
  function weaponsOf(e,deps){
    const C=dep(deps,"calc","WHCalc"),u=e.unit||{},n=memberModels(e);
    let counts=null;
    if(deps.loadout){try{counts=deps.loadout(u,n,e);}catch(x){counts=null;}}
    const ws=(u.weapons||[]).filter(w=>!/^(0|-|)$/.test(String(w.A??"").trim())&&!/^(-|)$/.test(String(w.D??"").trim())),out=[];
    // 24.07: a model (other than a MONSTER/VEHICLE) shoots either its [CLOSE-QUARTERS] weapons or its other
    // ranged weapons; the volley uses the other weapons when it has any
    const cq=w=>/pistol|close-quarters/i.test(w.abilities||"");
    const nonPistol=!hasKw(u,"MONSTER")&&!hasKw(u,"VEHICLE")&&ws.some(w=>!isMelee(w)&&!cq(w));
    for(const w of ws){
      const melee=isMelee(w);
      if(!melee&&nonPistol&&cq(w))continue;
      const firers=counts?counts.get(w.name)||0:n;if(!firers)continue;
      let pw;try{pw=C.parseWeapon(w,"40k");}catch(x){continue;}
      if(!Number.isFinite(pw.strength))continue;
      let meanA=NaN,meanD=NaN;try{const a=C.dicePmf(w.A),d=C.dicePmf(w.D);meanA=a.reduce((t,p,i)=>t+p*i,0);meanD=d.reduce((t,p,i)=>t+p*i,0);}catch(x){}
      out.push({unit:u.name,name:w.name,base:baseName(w.name),melee,range:melee?0:num(w.range),weapon:pw,firers,meanA,meanD,raw:w,models:n,
        extra:/extra attacks/i.test(pw.notes||"")});
    }
    return out;
  }
  /* 04.01: while fighting, each model selects one melee weapon; [EXTRA ATTACKS] weapons are used on top
   * (24.11). Models go to the profiles with the highest score first (the expected damage of one model
   * against the target), up to each profile's loadout count. Returns [{w, n}]. */
  function meleePick(list,models,score){
    const out=[];let left=models;
    const main=list.filter(w=>!w.extra).map(w=>({w,v:score(w)})).sort((a,b)=>b.v-a.v);
    for(const {w} of main){const n=Math.min(w.firers,left);if(n>0){out.push({w,n});left-=n;}}
    for(const w of list.filter(w=>w.extra))out.push({w,n:w.firers});
    return out;
  }
  /* Leader abilities that are a single unconditional attack modifier for the led unit are quantified:
   * "While this model is leading a unit, each time a model in that unit makes a (melee|ranged) attack,
   * add 1 to the Hit/Wound roll | re-roll a Hit/Wound roll of 1 | you can re-roll the Hit/Wound roll |
   * improve the Armour Penetration of that attack by 1 | that attack has [LETHAL HITS] / [SUSTAINED HITS 1] /
   * [DEVASTATING WOUNDS]". Anything with another condition is listed as not quantified. */
  const EFFECTS=[
    [/^(?:a successful )?unmodifi?ed hit roll of 5\+ scores a critical hit$/i,m=>{m.critHitOn=5;}],
    [/^add 1 to the hit roll$/i,m=>{m.hit=1;}],[/^add 1 to the wound roll$/i,m=>{m.wound=1;}],
    [/^(?:you can )?re-?roll a hit roll of 1$/i,m=>{m.rerollHits=m.rerollHits==="all"?"all":"ones";}],[/^(?:you can )?re-?roll the hit roll$/i,m=>{m.rerollHits="all";}],
    [/^(?:you can )?re-?roll a wound roll of 1$/i,m=>{m.rerollWounds=m.rerollWounds==="all"?"all":"ones";}],[/^(?:you can )?re-?roll the wound roll$/i,m=>{m.rerollWounds="all";}],
    [/^improve the armou?r penetration characteristic of that attack by 1$/i,m=>{m.ap=1;}],
    [/^that (?:attack|weapon) has the \[?lethal hits\]? ability$/i,m=>{m.lethal=true;}],
    [/^that (?:attack|weapon) has the \[?sustained hits 1\]? ability$/i,m=>{m.sustained=1;}],
    [/^that (?:attack|weapon) has the \[?devastating wounds\]? ability$/i,m=>{m.dev=true;}]];
  function leaderBuffs(unit){
    const out={ranged:{},melee:{},quantified:[],unquantified:[]};
    for(const a of unit?.abilities||[]){
      const t=String(a.text||"").replace(/\s+/g," ").trim();
      if(!/while this model is leading a unit/i.test(t))continue;
      const m=t.match(/^while this model is leading a unit,\s*each time a model in that unit makes an? (melee |ranged )?attack,\s*(.+?)\.?$/i);
      const eff=m&&EFFECTS.find(([re])=>re.test(m[2].trim()));
      if(!eff){out.unquantified.push(unit.name+": "+(a.name||"ability"));continue;}
      const scope=(m[1]||"").trim().toLowerCase();
      for(const k of ["ranged","melee"])if(!scope||scope===k)eff[1](out[k]);
      out.quantified.push(unit.name+": "+(a.name||"ability"));
    }
    return out;
  }
  const auras=u=>(u?.abilities||[]).filter(a=>/\(aura\)/i.test(a.name||"")).map(a=>u.name+": "+String(a.name).replace(/\s*\(aura\)\s*/i,""));

  // ---------------------------------------------------------------- defensive profiles
  const DEF_KEYS=["hitRanged","hitMelee","wound","woundIfStronger","apWorseRanged","apWorseMelee","stealth"];
  /* One unit on the table as a target, by the 11th edition rules: allocation groups (05.03) with their own
   * saves, Feel No Pain and damage modifiers, the highest Toughness among bodyguard models on the battlefield
   * (05.02.01) and CHARACTER models last; WHCalc resolves it exactly. "flagged" only when the composition
   * cannot be matched to the model count, or when a leader's own hit/wound modifiers differ from the
   * bodyguard's (whether an ability on "this model" applies to attacks on the attached unit is not settled). */
  function defenceOf(G,deps){
    const C=dep(deps,"calc","WHCalc");
    if(!G.bodyguard){
      const e=G.members[0];
      let t;try{t=C.parseTarget(e.unit,"40k",{models:memberModels(e)});}catch(x){return {status:"flagged",reason:String(x.message)};}
      if(t.compositionIssue)return {status:"flagged",reason:t.compositionIssue};
      return {status:"exact",scope:t.perModel?"whole unit (allocation groups)":"whole unit",target:t,wounds:C.totalWounds(t),notModelled:t.notModelled||[]};
    }
    const leaders=G.characters.map(c=>c.enhRule?{...c.unit,abilities:[...(c.unit.abilities||[]),c.enhRule]}:c.unit);
    let bg;try{bg=C.parseTarget(G.bodyguard.unit,"40k",{models:memberModels(G.bodyguard),leaders});}catch(x){return {status:"flagged",reason:String(x.message)};}
    if(bg.compositionIssue)return {status:"flagged",reason:bg.compositionIssue};
    const chars=G.characters.map((c,i)=>C.parseTarget(leaders[i],"40k",{models:memberModels(c),leaders}));
    if(chars.some(c=>c.compositionIssue))return {status:"flagged",reason:"leader: "+chars.find(c=>c.compositionIssue).compositionIssue};
    const own=chars.filter(c=>DEF_KEYS.some(k=>(c.def||{})[k]&&!(bg.def||{})[k]));
    if(own.length)return {status:"flagged",reason:"a leader has its own hit/wound/AP modifier that the bodyguard does not; whether it applies to attacks on the attached unit is not verified"};
    const t=C.attachedTarget(bg,chars);
    return {status:"exact",scope:"whole attached unit (allocation groups, CHARACTER models last)",target:t,wounds:C.totalWounds(t),notModelled:t.notModelled||[]};
  }

  // ---------------------------------------------------------------- per-unit facts
  function unitFacts(match,deps){
    const RIP=dep(deps,"rip","WHRulesInPlay");
    return RIP.groups(match).map((G,i)=>{
      const pts=G.members.map(entryPoints),known=pts.every(v=>v!=null);
      const lead=G.bodyguard||G.members[0];
      const models=G.members.reduce((t,e)=>t+memberModels(e),0);
      const oc=G.members.every(e=>ocOf(e)!=null)?G.members.reduce((t,e)=>t+ocOf(e)*memberModels(e),0):null;
      const moves=G.members.map(moveOf);
      const deploy=G.members.map(e=>e.deploy?.kind).find(Boolean)||null;
      const text=G.members.map(e=>abilityText(e.unit)).join(" | ");
      return {id:"G"+(i+1),name:G.name,G,members:G.members,refs:G.refs,points:known?pts.reduce((a,b)=>a+b,0):null,models,oc,
        move:moves.every(v=>v!=null)?Math.min(...moves):null,deploy,
        deepStrike:RIP.hasDeepStrike(G,match),
        ...(p=>({scouts:!!p.scouts,scoutsMove:p.scouts,infiltrators:p.infiltrators,preBattlePartial:p.partial}))(RIP.preBattle(G)),
        vehicleOrMonster:G.members.some(e=>hasKw(e.unit,"VEHICLE")||hasKw(e.unit,"MONSTER")),
        character:G.members.some(e=>hasKw(e.unit,"CHARACTER")),lone:!G.bodyguard&&G.members.length===1,
        maxW:Math.max(...G.members.map(wOf)),actionUnit:!kws(lead.unit).some(k=>NO_ACTION.test(k)),
        weapons:G.members.map(e=>({e,list:weaponsOf(e,deps)})),
        defence:defenceOf(G,deps)};
    });
  }

  // ---------------------------------------------------------------- output (expected damage)
  /* Expected wounds removed from one full-strength target by one activation of a set of members:
   * all their ranged weapons in one volley, or their melee weapons in one volley (one melee weapon per
   * model, the strongest against this target, plus Extra Attacks weapons; whichever is higher;
   * a unit may not get both). Variants of one weapon: the best against this target. Leader buffs apply
   * only while the subset includes the bodyguard. Capped at the target's wounds by the kernel. */
  function volleyDamage(U,subset,def,deps={},cache){
    const C=dep(deps,"calc","WHCalc");
    if(!def||def.status==="flagged")return null;
    const key=U.id+"|"+subset.map(e=>U.members.indexOf(e)).join(",")+"|"+def.key;
    if(cache&&cache.has(key))return cache.get(key);
    const leading=U.G.bodyguard&&subset.includes(U.G.bodyguard);
    const buffs=leading?subset.filter(e=>e!==U.G.bodyguard).map(e=>leaderBuffs(e.unit)):[];
    const modsFor=melee=>Object.assign({},...buffs.map(b=>b[melee?"melee":"ranged"]));
    const res={};
    for(const melee of [false,true]){
      const mods=modsFor(melee),volley=[];
      for(const {e,list:profiles} of U.weapons){
        if(!subset.includes(e))continue;
        const list=profiles.filter(v=>C.profileEligible(v.weapon,def.target,"40k"));
        const one=v=>{try{return C.resolve([{weapon:v.weapon,firers:1}],def.target,"40k",mods).expectedDamage;}catch(er){return -1;}};
        if(melee){for(const {w,n} of meleePick(list.filter(w=>w.melee),e.models||1,one))volley.push({weapon:w.weapon,firers:n});continue;}
        const byBase=new Map();
        for(const w of list)if(w.melee===melee)(byBase.get(w.base)||byBase.set(w.base,[]).get(w.base)).push(w);
        for(const vs of byBase.values()){
          if(vs.length===1){volley.push({weapon:vs[0].weapon,firers:vs[0].firers});continue;}
          let best=null,bv=-1;
          for(const v of vs){let x=0;try{x=C.resolve([{weapon:v.weapon,firers:v.firers}],def.target,"40k",mods).expectedDamage;}catch(er){x=-1;}if(x>bv){bv=x;best=v;}}
          if(best&&bv>=0)volley.push({weapon:best.weapon,firers:best.firers});
        }
      }
      let d=0;
      if(volley.length){
        try{
          const roll=C.resolve(volley,def.target,"40k",mods);
          d=roll.expectedDamage;
          if(deps.collectOdds)res[melee?"meleeWipe":"rangedWipe"]=roll.pDestroy;
        }catch(er){if(deps.collectOdds)res.incomplete=true;}
      }
      res[melee?"melee":"ranged"]=d;
    }
    res.best=Math.max(res.ranged,res.melee);res.share=def.wounds?res.best/def.wounds:0;
    if(cache)cache.set(key,res);
    return res;
  }
  function outputTable(own,opp,deps,cache){
    opp.forEach(T=>{T.defence.key=T.defence.key||T.id+":"+T.name+":"+T.defence.status;});
    const rows=own.map(U=>{
      const vs=opp.map(T=>({target:T.id,name:T.name,status:T.defence.status,scope:T.defence.scope||null,...(volleyDamage(U,U.members,T.defence,deps,cache)||{ranged:null,melee:null,best:null,share:null})}));
      const ok=vs.filter(v=>v.best!=null);
      return {id:U.id,name:U.name,vs,mean:ok.length?ok.reduce((t,v)=>t+v.best,0)/ok.length:null};
    });
    return rows;
  }
  // Group output with a member set; leaders left without a bodyguard act as separate lone units.
  function subsetMean(U,subset,opp,deps,cache){
    const means=[];
    for(const T of opp){
      if(T.defence.status==="flagged")continue;
      let d=0;
      if(U.G.bodyguard&&!subset.includes(U.G.bodyguard)){for(const e of subset)d+=volleyDamage(U,[e],T.defence,deps,cache).best;}
      else if(subset.length)d=volleyDamage(U,subset,T.defence,deps,cache).best;
      means.push(d);
    }
    return means.length?means.reduce((a,b)=>a+b,0)/means.length:null;
  }

  // ---------------------------------------------------------------- 5 durability profile
  function enemyWeapons(opp){
    const seen=new Set(),out=[];
    for(const T of opp)for(const {list} of T.weapons)for(const w of list){
      const k=T.id+"|"+w.name;if(seen.has(k))continue;seen.add(k);
      out.push({key:k,source:T.name,unit:w.unit,name:w.name,melee:w.melee,weapon:w.weapon,firers:w.firers,perActivation:Number.isFinite(w.meanA)?w.meanA*w.firers:null});
    }
    return out;
  }
  function durability(own,opp,deps,cache){
    const C=dep(deps,"calc","WHCalc"),W=enemyWeapons(opp);
    return own.map(U=>{
      const def=U.defence;
      if(def.status==="flagged")return {id:U.id,name:U.name,status:"flagged",reason:def.reason,rows:[],absorbed:null};
      const rows=W.filter(P=>C.profileEligible(P.weapon,def.target,"40k")).map(P=>{
        const k="dur|"+U.id+"|"+def.status+"|"+P.key;
        if(cache&&cache.has(k))return cache.get(k);
        let a,v;
        try{a=C.toDestroy(P.weapon,def.target,"40k",{},{per:"attack"});}catch(e){a={status:"flagged",reason:String(e.message)};}
        try{v=C.toDestroy(P.weapon,def.target,"40k",{},{per:"activation",firers:P.firers});}catch(e){v={status:"flagged",reason:String(e.message)};}
        const row={weapon:P.name,source:P.source,melee:P.melee,firers:P.firers,perActivation:P.perActivation,
          attacks:a.status==="flagged"?null:a.expected,attacksStatus:a.status,activations:v.status==="flagged"?null:v.expected,activationsStatus:v.status,
          effectiveWounds:a.effectiveWounds??null,reason:a.reason||v.reason||null};
        if(cache)cache.set(k,row);return row;
      });
      const ew=rows.map(r=>r.effectiveWounds).filter(x=>Number.isFinite(x));
      return {id:U.id,name:U.name,status:def.status,scope:def.scope,wounds:def.wounds,rows,absorbed:ew.length?ew.reduce((a,b)=>a+b,0)/ew.length:null,
        lowerBound:rows.some(r=>r.attacksStatus==="lower-bound")};
    });
  }

  // ---------------------------------------------------------------- 2 role coverage
  function rolesOf(U){
    const tags={},why={};
    const all=U.weapons.flatMap(x=>x.list);
    const at=all.find(w=>(w.weapon.strength>=9||w.weapon.anti.some(a=>a.kws.some(k=>/VEHICLE|MONSTER/.test(k))))&&w.meanD>=2.5);
    if(at){tags.antiTank=true;why.antiTank=at.name;}
    for(const melee of [false,true]){
      const n=all.filter(w=>w.melee===melee&&w.meanD<=2&&Number.isFinite(w.meanA)).reduce((t,w)=>t+w.meanA*w.firers,0);
      if(n>=10&&!tags.antiInfantry){tags.antiInfantry=true;why.antiInfantry=Math.round(n)+(melee?" melee":" ranged")+" attacks";}
    }
    const sp=all.find(w=>w.weapon.torrent||w.weapon.blast||w.weapon.anti.some(a=>a.kws.includes("INFANTRY")));
    if(sp&&!tags.antiInfantry){tags.antiInfantry=true;why.antiInfantry=sp.name;}
    if(!U.vehicleOrMonster&&(U.models>=10||(U.models>=5&&U.points!=null&&U.points/U.models<=12))){tags.screen=true;why.screen=U.models+" models"+(U.points!=null?", "+Math.round(U.points/U.models*10)/10+" pts each":"");}
    if(U.actionUnit){tags.actionDoer=true;why.actionDoer="can perform actions";}
    if(U.oc!=null&&U.oc>=8){tags.holder=true;why.holder="OC "+U.oc;}
    return {tags,why};
  }
  function roleCoverage(own,opp){
    const needs={
      antiTank:(()=>{const x=opp.filter(T=>T.vehicleOrMonster&&T.maxW>=10);return x.length?"enemy VEHICLE/MONSTER with 10+ wounds: "+x.map(T=>T.name).join(", "):null;})(),
      antiInfantry:(()=>{const x=opp.filter(T=>!T.vehicleOrMonster&&T.models>=5);return x.length?"enemy units of 5+ models: "+x.map(T=>T.name).join(", "):null;})(),
      screen:(()=>{const x=opp.filter(T=>T.deepStrike||T.scouts||T.infiltrators||(T.move!=null&&T.move>=10));return x.length?"enemy Deep Strike, Scouts, Infiltrators or Move 10\"+: "+x.map(T=>T.name).join(", "):null;})(),
      actionDoer:"missions score actions",holder:"missions score objectives"};
    const units=own.map(U=>({id:U.id,name:U.name,...rolesOf(U)}));
    const roles=Object.keys(ROLE_RULES).map(r=>{
      const have=units.filter(u=>u.tags[r]).map(u=>u.name);
      const status=needs[r]?(have.length===0?"missing":have.length===1?"thin":"covered"):(have.length?"covered":"not needed");
      return {role:r,label:ROLE_RULES[r].label,rule:ROLE_RULES[r].rule,units:have,need:needs[r],status};
    });
    return {units,roles,missing:roles.filter(r=>r.status==="missing").map(r=>r.label)};
  }

  // ---------------------------------------------------------------- 6 secondary fit
  /* Roster fit: which own units supply what each card needs ("pieces"), and how many are needed.
   * Kill cards: units that remove 25%+ of an eligible target's wounds in one activation (attached enemy
   * CHARACTERS only through a Precision row with a 25%+ kill chance). A card with spare pieces survives
   * the loss of one unit. This is what the roster can attempt, not a forecast of how often it scores. */
  function secondaryFit(own,opp,out,roles,precisionRows,side,deck){
    const shareVs=(U,pred)=>{const r=out.find(o=>o.id===U.id);return r?r.vs.some(v=>pred(opp.find(T=>T.id===v.target))&&v.share!=null&&v.share>=SHARE):false;};
    const tag=(U,t)=>roles.units.find(x=>x.id===U.id)?.tags[t];
    const fast=U=>U.deepStrike||(U.move!=null&&U.move>=10);
    const P={
      "Assassination":{need:1,targets:opp.filter(T=>T.character).length,what:"kills an enemy CHARACTER (lone 25%+, attached via Precision 25%+)",
        piece:U=>shareVs(U,T=>T.character&&T.lone)||precisionRows.some(r=>r.attacker===side&&U.refs.some(i=>r.attackerRef===side+":U"+i)&&r.status==="exact"&&r.pCharacterDies>=SHARE)},
      "Bring It Down":{need:1,targets:opp.filter(T=>T.maxW>=10).length,what:"removes 25%+ of a W10+ enemy unit",piece:U=>shareVs(U,T=>T.maxW>=10)},
      "A Grievous Blow":{need:1,targets:opp.filter(T=>T.models>=13).length,what:"removes 25%+ of an enemy unit of 13+ models",piece:U=>shareVs(U,T=>T.models>=13)},
      "No Prisoners":{need:1,targets:opp.length,what:"removes 25%+ of some enemy unit",piece:U=>shareVs(U,()=>true)},
      "Overwhelming Force":{need:1,targets:opp.length,what:"removes 25%+ of some enemy unit",piece:U=>shareVs(U,()=>true)},
      "Behind Enemy Lines":{need:1,what:"Deep Strike or Move 10\"+",piece:fast},
      "Outflank":{need:2,what:"Deep Strike or Move 10\"+ (two for 5 VP)",piece:fast},
      "Cleanse":{need:2,what:"action-doer (two for 5 VP)",piece:U=>tag(U,"actionDoer")},
      "Plunder":{need:1,what:"action-doer",piece:U=>tag(U,"actionDoer")},
      "Beacon":{need:1,what:"any unit on the table",piece:U=>U.deploy!=="reserves"},
      "Engage on All Fronts":{need:3,what:"three units for three quarters",piece:U=>U.deploy!=="reserves"},
      "Secure No Man's Land":{need:2,what:"objective holders for two objectives",piece:U=>tag(U,"holder")},
      "Forward Position":{need:1,what:"objective holder",piece:U=>tag(U,"holder")},
      "A Tempting Target":{need:1,what:"objective holder",piece:U=>tag(U,"holder")},
      "Defend Stronghold":{need:1,what:"objective holder",piece:U=>tag(U,"holder")},
      "Burden of Trust":{need:1,what:"objective holder",piece:U=>tag(U,"holder")},
      "Centre Ground":{need:1,what:"objective holder",piece:U=>tag(U,"holder")},
      "Display of Might":{need:1,what:"more units in No Man's Land than the enemy",piece:U=>U.deploy!=="reserves",compare:true}};
    const cards=Object.keys(deck?.secondaries||P);
    const statusOf=(c,pieces)=>c.targets===0?"no targets":pieces.length<c.need?"short":pieces.length===c.need?"just enough":"spare";
    const rows=cards.map(card=>{
      const c=P[card];if(!c)return {card,status:"unsupported",pieces:[],need:null};
      const pieces=own.filter(U=>c.piece(U)).map(U=>U.id);
      const row={card,need:c.need,what:c.what,pieces,pieceNames:pieces.map(id=>own.find(U=>U.id===id).name),status:statusOf(c,pieces)};
      if(c.compare)row.note=`${own.length} units vs ${opp.length}; board-dependent`;
      return row;
    });
    const loss={};
    for(const U of own){
      loss[U.id]=rows.filter(r=>r.pieces.includes(U.id)&&P[r.card]).map(r=>{const after=statusOf(P[r.card],r.pieces.filter(x=>x!==U.id));return after==="short"&&r.status!=="short"?{card:r.card,from:r.status,to:after}:null;}).filter(Boolean);
    }
    return {rows,loss,threshold:SHARE,scope:"Roster fit only: the pieces each card needs and whether the list has them (kill pieces remove 25%+ of an eligible target's wounds in one activation). Not a forecast of how often a card scores; position cards also depend on the board."};
  }

  // ---------------------------------------------------------------- 7 threat ranges by round
  function threats(own,side,setup,deps,reserveRows,match){
    const RIP=dep(deps,"rip","WHRulesInPlay"),T=dep(deps,"tactics","WHTactics"),D=dep(deps,"deployments","DEPLOY40K");
    const key=(D&&setup?.lay?Object.keys(D).find(n=>String(setup.lay).toLowerCase().includes(n.toLowerCase())):null)||null;
    const card=key?D[key]:null,zone=card?(side==="A"?card.A:card.D):null,enemyZone=card?(side==="A"?card.D:card.A):null;
    let charge50=0;for(let d=1;d<=12;d++)if(T.chargeChance(d)>=0.5)charge50=d;
    const objs=card?card.obj.map(([n,x,y],i)=>({id:"O"+(i+1),name:n,x,y,dist:Math.max(0,RIP.zoneDist(zone,x,y)-3)})):[];
    const rows=own.map(U=>{
      const ranges=U.weapons.flatMap(x=>x.list).filter(w=>!w.melee&&w.range).map(w=>w.range);
      const rng=ranges.length?Math.max(...ranges):null;
      const row={id:U.id,name:U.name,move:U.move,range:rng,shoot:U.move!=null&&rng!=null?U.move+rng:null,
        charge50:U.move!=null?U.move+charge50:null,chargeMax:U.move!=null?U.move+12:null,deploy:U.deploy,objectives:{},notes:[]};
      const f={...RIP.openingMoves(U.G,match),move:U.move};
      if(U.infiltrators)row.notes.push("Infiltrators: can start more than 8\" from the enemy zone");
      if(U.scoutsMove)row.notes.push("Scouts: up to "+U.scoutsMove+"\" before round 1, ending more than 8\" from enemies");
      if(U.preBattlePartial.length)row.notes.push(U.preBattlePartial.join(" and ")+" on some models only, so the unit can't use it");
      if(U.deploy==="reserves")row.notes.push("starts in reserves (stated)");
      if(U.deploy==="embarked"){
        if(f.ride&&U.move!=null){
          // Before the carrier moves: out within 3", then a normal move and charge. After it has moved: out within 3", no move or charge.
          row.notes.push("starts in "+f.ride.name+" (stated): threat ranges are from the transport, getting out before it moves (move and charge) or after (shoot only)");
          row.shoot=rng!=null?Math.max(U.move+3,f.ride.move+3)+rng:null;row.charge50=3+U.move+charge50;row.chargeMax=3+U.move+12;
        }else{row.notes.push("starts embarked (stated); name the transport from the list to see its reach");row.shoot=row.charge50=row.chargeMax=null;}
      }
      const onTable=U.deploy!=="reserves";
      const ds=(reserveRows||[]).find(r=>r.unit===U.name&&r.earliest==="round 2"&&r.objectives);
      for(const o of objs){
        const go=onTable&&U.move?RIP.openingReach(f,zone,enemyZone,o.x,o.y):{rounds:null,via:null},walk=go.rounds;
        const r=[1,2,3].filter(k=>(walk!=null&&walk<=k)||(k>=2&&ds&&ds.objectives.includes(o.name)));
        row.objectives[o.id]={walk,firstRound:r.length?r[0]:null,via:walk!=null&&r.length&&walk<=r[0]?(go.via==="deployment"?"move":go.via):r.length?"Deep Strike":null};
      }
      return row;
    });
    const byRound=[1,2,3].map(k=>({round:k,objectives:objs.filter(o=>rows.some(r=>r.objectives[o.id].firstRound!=null&&r.objectives[o.id].firstRound<=k)).map(o=>o.id)}));
    return {deployment:key,objectives:objs.map(({id,name,x,y,dist})=>({id,name,x,y,dist})),rows,byRound,charge50,
      scope:"Normal moves (no Advance, Fall Back or terrain), measured from the deployment-zone edge to 3\" of the objective. Infiltrators start more than 8\" from the enemy zone, Scouts move before round 1, and a unit stated to start in a transport from the list rides, then gets out within 3\"; contest by round r = in range after r of the unit's own Movement phases. Deep Strike adds objectives in range of the round-2 arrival area (enemy still in its zone, Rules in play). Shooting threat = Move + longest range; charge = Move + 2D6 (the 50%+ distance and the 12\" maximum). Scouts, Infiltrators and transports are not modelled."};
  }

  // ---------------------------------------------------------------- one side, and 1 swap impact
  function sideFacts(own,opp,side,setup,deps,cache,matchOwn,matchOpp){
    const RIP=dep(deps,"rip","WHRulesInPlay");
    const out=outputTable(own,opp,deps,cache);
    const dur=durability(own,opp,deps,cache);
    const roles=roleCoverage(own,opp);
    const reserves=RIP.reserveTable(matchOwn,side,setup,deps);
    const precision=(()=>{try{const t=side==="A"?RIP.precisionTable(matchOwn,matchOpp,deps):RIP.precisionTable(matchOpp,matchOwn,deps);return t.rows;}catch(e){return [];}})();
    const fit=secondaryFit(own,opp,out,roles,precision,side,deps.deck||null);
    const thr=threats(own,side,setup,deps,reserves.rows,matchOwn);
    // 3 points efficiency
    const eff=own.map(U=>{const o=out.find(x=>x.id===U.id),d=dur.find(x=>x.id===U.id);
      return {id:U.id,name:U.name,points:U.points,dealt:o.mean,absorbed:d.absorbed,absorbedLowerBound:!!d.lowerBound,
        dealtPer100:U.points&&o.mean!=null?o.mean/U.points*100:null,absorbedPer100:U.points&&d.absorbed!=null?d.absorbed/U.points*100:null};});
    // 4 key-piece dependency
    const armyMean=out.reduce((t,o)=>t+(o.mean||0),0);
    const key=[];
    for(const U of own){
      const whole=subsetMean(U,U.members,opp,deps,cache);
      key.push({unit:U.name,id:U.id,part:"whole unit",loss:whole,auras:U.members.flatMap(e=>auras(e.unit)),
        unquantified:U.members.flatMap(e=>leaderBuffs(e.unit).unquantified),secondaries:fit.loss[U.id]||[]});
      if(U.G.bodyguard)for(const e of U.members){
        const rest=U.members.filter(x=>x!==e),after=subsetMean(U,rest,opp,deps,cache);
        const b=e===U.G.bodyguard?null:leaderBuffs(e.unit);
        key.push({unit:e.unit.name+" (in "+U.name+")",id:U.id,part:e===U.G.bodyguard?"bodyguard":"leader",loss:whole!=null&&after!=null?whole-after:null,
          buffs:b?b.quantified:[],unquantified:b?b.unquantified:[],auras:auras(e.unit),secondaries:[]});
      }
    }
    key.forEach(k=>{k.share=armyMean>0&&k.loss!=null?k.loss/armyMean:null;});
    key.sort((x,y)=>(y.loss??-1)-(x.loss??-1));
    return {output:out,durability:dur,roles,efficiency:eff,keyPieces:key,armyOutput:armyMean,fit,threats:thr,reserves,precision};
  }
  // Swap summary for one list (1): output vs the opponent's key profiles, durability, OC, reserve threats, Precision exposure.
  function summary(F,opp,side){
    const key=opp.slice().sort((x,y)=>(y.points||0)-(x.points||0)).slice(0,5).filter(T=>T.defence.status!=="flagged");
    const vsKey=key.map(T=>({target:T.name,value:F.output.reduce((t,o)=>t+(o.vs.find(v=>v.target===T.id)?.best||0),0)}));
    const exposed=F.precision.filter(r=>r.defender===side&&r.status==="exact");
    const best=rows=>[...new Set(rows.map(r=>r.character))].map(c=>({character:c,max:Math.max(...rows.filter(r=>r.character===c).map(r=>r.pCharacterDies))}));
    const chars=best(exposed),threat=best(F.precision.filter(r=>r.attacker===side&&r.status==="exact"));
    const dsRows=F.reserves.rows.filter(r=>r.earliest==="round 2");
    return {vsKey,absorbed:F.durability.reduce((t,d)=>t+(d.absorbed||0),0),
      reserveUnits:dsRows.map(r=>r.unit),reserveObjectives:[...new Set(dsRows.flatMap(r=>r.objectives||[]))],precision:chars,precisionThreat:threat};
  }
  function editMatch(match,change){
    const removed=new Set(change?.remove||[]);
    let found=(match?.found||[]).filter((e,i)=>!removed.has(i));
    // a group that lost its bodyguard leaves its leaders as lone units
    found=found.map(e=>e.group!=null&&e.role!=="bodyguard"&&!found.some(x=>x.group===e.group&&x.role==="bodyguard")?{...e,group:null,role:null}:e);
    return {...match,found:[...found,...(change?.add||[]).map(e=>({...e,group:null,role:null}))]};
  }

  /* The slow part of compute() (each enemy weapon against each unit), done a slice at a time so the page can
   * draw and respond. WHCalc.toDestroy keeps the answers, so compute() afterwards is quick. progress(done, total)
   * runs after each slice; stop() returning true ends early (the lists changed). */
  async function warm(matchA,matchB,deps={},{progress,stop,slice=40}={}){
    const C=dep(deps,"calc","WHCalc"),A=unitFacts(matchA,deps),B=unitFacts(matchB,deps),jobs=[];
    for(const [own,opp] of [[A,B],[B,A]])for(const U of own)if(U.defence.status!=="flagged")
      for(const P of enemyWeapons(opp))if(C.profileEligible(P.weapon,U.defence.target,"40k"))
        jobs.push([P.weapon,U.defence.target,{per:"attack"}],[P.weapon,U.defence.target,{per:"activation",firers:P.firers}]);
    const clock=()=>typeof performance!=="undefined"?performance.now():Date.now();
    let since=clock();
    for(let i=0;i<jobs.length;i++){
      const [w,t,o]=jobs[i];
      try{C.toDestroy(w,t,"40k",{},o);}catch(e){/* compute() reports it on the row */}
      if(clock()-since>=slice){
        progress?.(i+1,jobs.length);
        await new Promise(r=>setTimeout(r,0));
        if(stop?.())return false;
        since=clock();
      }
    }
    progress?.(jobs.length,jobs.length);
    return true;
  }

  // ---------------------------------------------------------------- all facts
  function compute(setup,matchA,matchB,deps={}){
    const cache=deps.cache||new Map();
    const deck=deps.deck||(typeof deps.deckFn==="function"?deps.deckFn():null);
    const d={...deps,deck};
    const A=unitFacts(matchA,d),B=unitFacts(matchB,d);
    const out={version:VERSION,A:sideFacts(A,B,"A",setup,d,cache,matchA,matchB),B:sideFacts(B,A,"B",setup,d,cache,matchB,matchA)};
    out.A.summary=summaryOf(out.A,A,B,"A");out.B.summary=summaryOf(out.B,B,A,"B");
    // matchup averages (both armies, points-weighted): expected damage dealt and wounds absorbed per 100 points
    const all=[...out.A.efficiency,...out.B.efficiency].filter(e=>e.points);
    const pts=all.reduce((t,e)=>t+e.points,0);
    out.average={dealtPer100:pts?all.reduce((t,e)=>t+(e.dealt||0),0)/pts*100:null,absorbedPer100:pts?all.reduce((t,e)=>t+(e.absorbed||0),0)/pts*100:null};
    out.units={A,B};
    return out;
  }
  function summaryOf(F,own,opp,side){
    const s=summary(F,opp,side);
    s.oc=own.every(U=>U.oc!=null)?own.reduce((t,U)=>t+U.oc,0):null;
    return s;
  }
  /* Unit swap (1): the same measures for an edited copy of one list against the same opponent.
   * change: {remove:[indexes into match.found], add:[roster entries]}. */
  function swapImpact(setup,matchA,matchB,side,change,deps={}){
    const cache=deps.cache||new Map(),d={...deps,cache};
    const before=deps.before||compute(setup,matchA,matchB,d);
    const mA=side==="A"?editMatch(matchA,change):matchA,mB=side==="B"?editMatch(matchB,change):matchB;
    const after=compute(setup,mA,mB,{...d,cache:new Map()}); // An edit can reassign group ids.
    const b=before[side].summary,a=after[side].summary;
    const delta={vsKey:a.vsKey.map(x=>({target:x.target,before:b.vsKey.find(y=>y.target===x.target)?.value??null,after:x.value})),
      absorbed:{before:b.absorbed,after:a.absorbed},oc:{before:b.oc,after:a.oc},
      reserveUnits:{before:b.reserveUnits,after:a.reserveUnits},reserveObjectives:{before:b.reserveObjectives,after:a.reserveObjectives},
      precision:{before:b.precision,after:a.precision},precisionThreat:{before:b.precisionThreat,after:a.precisionThreat},
      roles:{before:before[side].roles.missing,after:after[side].roles.missing},
      secondaries:after[side].fit.rows.map(r=>({card:r.card,before:before[side].fit.rows.find(x=>x.card===r.card)?.status,after:r.status})).filter(x=>x.before!==x.after)};
    return {side,before,after,delta};
  }

  // ---------------------------------------------------------------- Pip facts block
  const f1=v=>v==null?"?":(Math.round(v*10)/10).toString();
  function factsBlock(F,names={A:"Army A",B:"Army B"}){
    if(!F)return "";
    const L=[`ARMY BREAKDOWN (computed by the page for these two lists; ${F.version}). Tag [Maths]. Do not contradict a row; if you think one is wrong, say why and tag it [Unverified]. Output = expected wounds removed from one full-strength enemy unit by one activation (better of shooting or fighting), no buffs except quantified leader abilities, no cover or stratagems.`];
    for(const s of ["A","B"]){
      const X=F[s],o=s==="A"?"B":"A";
      L.push(`== ${names[s]} (Army ${s}) ==`);
      L.push("ROLES: "+X.roles.roles.map(r=>`${r.label} ${r.status}${r.units.length?" ("+r.units.join(", ")+")":""}${r.need&&r.status!=="covered"?" — needed: "+r.need:""}`).join("; ")+".");
      L.push("EFFICIENCY per 100 pts (matchup average dealt "+f1(F.average.dealtPer100)+", absorbed "+f1(F.average.absorbedPer100)+"): "+X.efficiency.filter(e=>e.points).sort((x,y)=>(y.dealtPer100||0)-(x.dealtPer100||0)).map(e=>`${e.name} dealt ${f1(e.dealtPer100)}, absorbed ${f1(e.absorbedPer100)}${e.absorbedLowerBound?"+":""}`).join("; ")+".");
      L.push("KEY PIECES (share of army output lost if removed): "+X.keyPieces.filter(k=>k.share!=null).slice(0,6).map(k=>`${k.unit} ${pct(k.share)}${k.buffs&&k.buffs.length?" incl. buffs "+k.buffs.join(", "):""}${k.auras.length?"; aura not quantified: "+k.auras.join(", "):""}${k.unquantified.length?"; not quantified: "+k.unquantified.join(", "):""}${k.secondaries.length?"; loses "+k.secondaries.map(x=>x.card+" ("+x.from+" to "+x.to+")").join(", "):""}`).join("; ")+".");
      L.push("DURABILITY (expected enemy activations to destroy, fastest three weapons): "+X.durability.map(d=>d.status==="flagged"?`${d.name}: not computed (${d.reason})`:`${d.name}${d.status==="partial"?" [bodyguard only]":""}: `+d.rows.filter(r=>Number.isFinite(r.activations)).sort((x,y)=>x.activations-y.activations).slice(0,3).map(r=>`${r.source} ${r.weapon} ${f1(r.activations)}${r.activationsStatus==="lower-bound"?"+":""}`).join(", ")).join("; ")+".");
      L.push("SECONDARY FIT ("+X.fit.scope+"): "+X.fit.rows.filter(r=>r.status!=="unsupported").map(r=>`${r.card} ${r.status}${r.pieceNames.length?" ("+r.pieceNames.join(", ")+")":""}`).join("; ")+".");
      const T=X.threats;
      if(T.deployment)L.push(`OBJECTIVES IN REACH on ${T.deployment} (${T.scope}): `+T.byRound.map(b=>`by round ${b.round}: ${b.objectives.map(id=>T.objectives.find(x=>x.id===id).name+" ("+id+")").join(", ")||"none"}`).join("; ")+". Per unit first round: "+T.rows.map(r=>`${r.name} `+T.objectives.map(ob=>ob.id+"="+(r.objectives[ob.id].firstRound??"later")).join(" ")).join("; ")+".");
      else L.push("OBJECTIVES IN REACH: not computed (deployment card not given).");
      L.push("THREAT RANGES (Move + range / Move + 2D6 charge, 50%+ and max): "+T.rows.map(r=>`${r.name} ${r.shoot!=null?r.shoot+"\"":"–"} / ${r.charge50??"?"}\"-${r.chargeMax??"?"}\"`).join("; ")+".");
    }
    return L.join("\n");
  }

  // ---------------------------------------------------------------- claim checks
  function sentences(t){return String(t||"").split(/(?<=[.!?;])\s+|\n+/).map(s=>s.trim()).filter(Boolean);}
  function stringsOf(x,path="",out=[]){
    if(typeof x==="string")out.push({path,text:x});
    else if(Array.isArray(x))x.forEach((v,i)=>stringsOf(v,path+"["+i+"]",out));
    else if(x&&typeof x==="object")for(const [k,v] of Object.entries(x))stringsOf(v,path?path+"."+k:k,out);
    return out;
  }
  const lc=s=>String(s||"").toLowerCase();
  const mentionAt=(s,name)=>{const n=lc(name);if(!n)return -1;const t=lc(s);const i=t.indexOf(n);if(i>=0)return i;
    for(const w of n.split(/[\s+]+/).filter(w=>w.length>4)){const m=new RegExp("\\b"+w.replace(/[^a-z0-9]/g,"")+"\\b").exec(t);if(m)return m.index;}return -1;};
  const ROLE_WORDS=[["antiTank",/anti[- ]?(?:tank|armou?r)/i],["antiInfantry",/anti[- ]?infantry|horde[- ]?clear\w*/i],["screen",/\bscreen(?:s|ing|ers?)?\b/i],["actionDoer",/\baction[- ]?(?:doers?|units?|monkeys?)\b/i],["holder",/\bobjective[- ]holders?\b|\bobjective[- ]?(?:campers?|sitters?)\b/i]];
  const ABSENT=/\b(no|lacks?|lacking|without|missing|zero|none|has(?:n't| not) got)\b/i;
  const ROUND=/\b(?:turn|round|battle round|T|R)\s*(1|2|3|one|two|three)\b|\b(first|second|third) (?:battle )?(?:turn|round)\b/i;
  const NOHURT=/\b(?:can(?:no|')t|unable to|won't be able to|has no way to|have no way to|can do nothing to|cannot)\s+(?:really\s+)?(?:hurt|damage|wound|kill|scratch|harm|touch|threaten|crack)\b/i;
  function checkClaims(plan,F,names={A:"Army A",B:"Army B"}){
    const flags=[];if(!F)return flags;
    const units={A:F.units?.A||[],B:F.units?.B||[]};
    const sideOfText=s=>{const a=mentionAt(s,names.A)>=0||/\barmy a\b/i.test(s),b=mentionAt(s,names.B)>=0||/\barmy b\b/i.test(s);return a&&!b?"A":b&&!a?"B":null;};
    for(const {path,text} of stringsOf(plan))for(const s of sentences(text)){
      // roles: an army said to lack a role its list has
      if(ABSENT.test(s))for(const [role,re] of ROLE_WORDS){
        if(!re.test(s))continue;
        const side=sideOfText(s);if(!side)continue;
        const r=F[side].roles.roles.find(x=>x.role===role);
        if(r&&r.units.length){flags.push({kind:"role",path,text:s,fact:`${names[side]} has ${r.label.toLowerCase()} units by the page's datasheet tags: ${r.units.join(", ")} (${r.rule}).`});break;}
      }
      // "X can't hurt Y" while the kernel gives X a positive expected damage against Y
      const nh=NOHURT.exec(s);
      if(nh)for(const as of ["A","B"]){
        const ds=as==="A"?"B":"A";
        const att=units[as].find(U=>{const i=mentionAt(s,U.name);return i>=0&&i<nh.index;});
        const tgt=units[ds].find(U=>mentionAt(s.slice(nh.index),U.name)>=0);
        if(!att||!tgt)continue;
        const o=F[as].output.find(x=>x.id===att.id)?.vs.find(v=>v.target===tgt.id);
        if(o&&o.best>0){flags.push({kind:"damage",path,text:s,fact:`${att.name} removes ${f1(o.best)} of ${tgt.name}'s wounds on average in one activation (${pct(o.share)}); it can hurt it.`});break;}
      }
      // objective reach: a unit said to reach/hold an objective in a round it cannot reach
      const rm=ROUND.exec(s);
      if(rm&&/\b(reach|grab|take|hold|contest|control|score|move onto|sit on|get to|get onto|be on|claim|secure)\w*/i.test(s)){
        const w={one:1,two:2,three:3,first:1,second:2,third:3};const round=+(w[lc(rm[1]||rm[2])]||rm[1]);
        const centre=/\b(centre|center|middle)\b/i.test(s),enemyHome=/\b(?:enemy|opponent'?s|their) home\b/i.test(s);
        if(round&&(centre||enemyHome))for(const side of ["A","B"]){
          const T=F[side].threats;if(!T.deployment)continue;
          const U=units[side].find(x=>mentionAt(s,x.name)>=0);if(!U)continue;
          const ob=T.objectives.find(o=>centre?/^centre/i.test(o.name):side==="A"?/defender home/i.test(o.name):/attacker home/i.test(o.name));
          const row=T.rows.find(r=>r.id===U.id);if(!ob||!row)continue;
          const fr=row.objectives[ob.id].firstRound;
          if(row.notes.some(n=>/name the transport|on some models only/.test(n)))continue;
          if(fr==null||fr>round){flags.push({kind:"reach",path,text:s,fact:`${U.name} is not in range of ${ob.name} by round ${round} on ${T.deployment}: ${fr?"earliest round "+fr:"not within three rounds"} (Move ${row.move}", ${f1(T.objectives.find(o=>o.id===ob.id).dist)}" from its zone to control range; no Advance).`});break;}
        }
      }
      // secondary with no pieces in the list
      if(/\bscor\w*/i.test(s)&&!/\b(cannot|can't|no|not|won't)\b/i.test(s))for(const side of ["A","B"]){
        for(const r of F[side].fit.rows){
          if(r.status!=="short"||!new RegExp("\\b"+r.card.replace(/[^A-Za-z' ]/g,"")+"\\b","i").test(s))continue;
          const who=sideOfText(s)||(units[side].some(U=>mentionAt(s,U.name)>=0)?side:null);
          if(who!==side)continue;
          flags.push({kind:"secondary",path,text:s,fact:`${r.card}: ${names[side]} has ${r.pieces.length} of the ${r.need} unit${r.need>1?"s":""} it needs (${r.what}).`});
        }
      }
    }
    const seen=new Set();
    return flags.filter(f=>{const k=f.kind+"|"+f.text;if(seen.has(k))return false;seen.add(k);return true;});
  }

  // ---------------------------------------------------------------- page
  const ESC=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  function html(F,names={A:"Army A",B:"Army B"},esc=ESC){
    if(!F)return "";
    const tbl=(head,rows)=>`<div class="scroll"><table><thead><tr>${head.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")||`<tr><td colspan="${head.length}">none</td></tr>`}</tbody></table></div>`;
    const S=["A","B"],out=[];
    out.push(`<p class="src">Computed by the page from both lists against each other (${esc(F.version)}). One activation, no cover or stratagems, leader abilities only where they are a single unconditional attack modifier. No tournament data, no win odds.</p>`);
    out.push(`<h4>Role coverage <span class="gtag t-rule">Datasheets</span></h4><p class="src">${esc(Object.values(ROLE_RULES).map(r=>r.label+": "+r.rule).join(". "))}.</p>`+
      tbl(["Army","Role","Units","Against the opponent"],S.flatMap(s=>F[s].roles.roles.map(r=>[esc(names[s]),esc(r.label),esc(r.units.join(", ")||"none"),(r.status==="missing"?"<b>missing</b>":esc(r.status))+(r.need?` <span class="src">(${esc(r.need)})</span>`:"")]))));
    out.push(`<h4>Points efficiency <span class="gtag t-maths">Maths</span></h4><p class="src">Dealt: expected wounds removed per activation (better of shooting or fighting), averaged over the enemy's units, per 100 points. Absorbed: effective wounds (damage that gets through saves, before Feel No Pain, overkill included) the unit soaks before it dies, averaged over the enemy's weapon profiles, per 100 points. Matchup average (both lists): dealt ${f1(F.average.dealtPer100)}, absorbed ${f1(F.average.absorbedPer100)}.</p>`+
      tbl(["Army","Unit","Points","Dealt /100 pts","Absorbed /100 pts"],S.flatMap(s=>F[s].efficiency.map(e=>[esc(names[s]),esc(e.name),e.points??"?",f1(e.dealtPer100),f1(e.absorbedPer100)+(e.absorbedLowerBound?"+":"")]))));
    out.push(`<h4>Key pieces <span class="gtag t-maths">Maths</span></h4><p class="src">Share of the army's average output lost if this unit (or this part of an attached unit) is removed, including quantified leader buffs. Auras and conditional abilities are listed, not quantified.</p>`+
      tbl(["Army","Removed","Output lost","Also lost"],S.flatMap(s=>F[s].keyPieces.map(k=>[esc(names[s]),esc(k.unit),k.share==null?"–":`<b>${pct(k.share)}</b> <span class="src">${f1(k.loss)} wounds</span>`,esc([...(k.buffs||[]).map(b=>"buff "+b),...k.auras.map(a=>"aura "+a+" (not quantified)"),...k.unquantified.map(a=>a+" (not quantified)"),...k.secondaries.map(x=>x.card+": "+x.from+" → "+x.to)].join("; ")||"–")]))));
    for(const s of S){
      const X=F[s];
      out.push(`<h4>Durability: ${esc(names[s])} <span class="gtag t-maths">Maths</span></h4><p class="src">Expected enemy attacks (single attack rolls) and full activations of each weapon to destroy the unit from full strength, exact chain on the dice kernel; firing models stay constant. "+" marks a lower bound (stopped after many steps). Blast is not computed.</p>`+
        tbl(["Unit","Weapon","Attacks","Activations"],X.durability.flatMap(d=>d.status==="flagged"?[[esc(d.name),`<span class="src">${esc(d.reason)}</span>`,"–","–"]]:
          d.rows.slice().sort((x,y)=>(x.activations??1e9)-(y.activations??1e9)).slice(0,4).map((r,i)=>[i?"":esc(d.name)+(d.status==="partial"?' <span class="src">bodyguard only</span>':""),esc(r.source+": "+r.weapon),r.attacks==null?`<span class="src">${esc(r.reason||"–")}</span>`:f1(r.attacks)+(r.attacksStatus==="lower-bound"?"+":""),r.activations==null?"–":f1(r.activations)+(r.activationsStatus==="lower-bound"?"+":"")]))));
    }
    out.push(`<h4>Secondary fit <span class="gtag t-mission">Mission</span></h4><p class="src">${esc(F.A.fit.scope)}</p>`+
      tbl(["Card","Needs",names.A,names.B],F.A.fit.rows.filter(r=>r.status!=="unsupported").map(r=>{const b=F.B.fit.rows.find(x=>x.card===r.card);const c=x=>`${x.status==="short"?"<b>short</b>":esc(x.status)}${x.pieceNames.length?` <span class="src">${esc(x.pieceNames.join(", "))}</span>`:""}`;return [esc(r.card),esc(r.what+" ×"+r.need),c(r),c(b)];})));
    const T=F.A.threats;
    out.push(`<h4>Threat ranges and objectives by round <span class="gtag t-maths">Maths</span></h4><p class="src">${esc(T.scope)}</p>`);
    if(T.deployment){
      out.push(tbl(["Objective",names.A+": first round",names.B+": first round"],T.objectives.map(o=>{const f=s=>{const r=F[s].threats.rows.filter(x=>x.objectives[o.id].firstRound!=null).sort((x,y)=>x.objectives[o.id].firstRound-y.objectives[o.id].firstRound);return r.length?`round ${r[0].objectives[o.id].firstRound} <span class="src">${esc(r.filter(x=>x.objectives[o.id].firstRound===r[0].objectives[o.id].firstRound).map(x=>x.name+(x.objectives[o.id].via==="Deep Strike"?" (Deep Strike)":"")).join(", "))}</span>`:"not by round 3";};return [esc(o.name),f("A"),f("B")];})));
    }else out.push(`<p class="src">Choose a deployment card to see objectives by round.</p>`);
    out.push(tbl(["Army","Unit","Move","Shooting threat","Charge threat (50%+ / max)","Notes"],S.flatMap(s=>F[s].threats.rows.map(r=>[esc(names[s]),esc(r.name),r.move!=null?r.move+'"':"?",r.shoot!=null?r.shoot+'"':"–",r.charge50!=null?r.charge50+'" / '+r.chargeMax+'"':"?",esc(r.notes.join("; ")||"")]))));
    return `<div class="ab">${out.join("")}</div>`;
  }
  function swapHtml(X,names={A:"Army A",B:"Army B"},esc=ESC){
    if(!X)return "";
    const D=X.delta,sg=v=>(v>0?"+":"")+f1(v);
    const rows=[...D.vsKey.map(v=>[`Output vs ${esc(v.target)} (wounds, all units once)`,f1(v.before),f1(v.after),sg((v.after||0)-(v.before||0))]),
      ["Wounds absorbed (sum of units' effective wounds)",f1(D.absorbed.before),f1(D.absorbed.after),sg(D.absorbed.after-D.absorbed.before)],
      ["Objective Control",D.oc.before??"?",D.oc.after??"?",D.oc.before!=null&&D.oc.after!=null?sg(D.oc.after-D.oc.before):"?"],
      ["Deep Strike threats from round 2",esc(D.reserveUnits.before.join(", ")||"none"),esc(D.reserveUnits.after.join(", ")||"none"),""],
      ["Objectives in range on arrival",esc(D.reserveObjectives.before.join(", ")||"none"),esc(D.reserveObjectives.after.join(", ")||"none"),""],
      ["Precision exposure (best enemy kill chance per character of yours)",esc(D.precision.before.map(c=>c.character+" "+pct(c.max)).join(", ")||"none"),esc(D.precision.after.map(c=>c.character+" "+pct(c.max)).join(", ")||"none"),""],
      ["Precision threat (your best kill chance per enemy character)",esc(D.precisionThreat.before.map(c=>c.character+" "+pct(c.max)).join(", ")||"none"),esc(D.precisionThreat.after.map(c=>c.character+" "+pct(c.max)).join(", ")||"none"),""],
      ["Missing roles",esc(D.roles.before.join(", ")||"none"),esc(D.roles.after.join(", ")||"none"),""],
      ...D.secondaries.map(x=>[esc("Secondary fit: "+x.card),esc(x.before||"–"),esc(x.after||"–"),""])];
    return `<div class="scroll"><table><thead><tr><th>${esc(names[X.side])}</th><th class="num">Now</th><th class="num">With the change</th><th class="num">Change</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td class="num">${r[2]}</td><td class="num">${r[3]}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function claimsHtml(flags,esc=ESC){
    if(!flags||!flags.length)return `<p class="src">Army-breakdown check: no contradiction found with the computed roles, damage, objective reach or secondary fit.</p>`;
    return `<div class="warn"><b>Army-breakdown check: ${flags.length} claim${flags.length>1?"s":""} contradict the computed facts</b><ul class="plan">${flags.map(f=>`<li>“${esc(f.text)}” <span class="src">(${esc(f.path)})</span><br>${esc(f.fact)}</li>`).join("")}</ul></div>`;
  }

  const api={VERSION,ROLE_RULES,SHARE,leaderBuffs,weaponsOf,meleePick,defenceOf,unitFacts,volleyDamage,outputTable,durability,roleCoverage,secondaryFit,threats,
    editMatch,compute,warm,swapImpact,factsBlock,checkClaims,html,swapHtml,claimsHtml};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHArmyBreakdown=api;
})(typeof globalThis!=="undefined"?globalThis:this);
