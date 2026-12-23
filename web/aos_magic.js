/* Age of Sigmar (4th edition) magic: spells, prayers, auras and conditional battle traits.
 *   castOdds / chantOdds / banishOdds - exact dice maths from the core rules ("Magic 2026-27"):
 *     a spell is cast on 2D6 >= its casting value; an unmodified roll with two 1s is a miscast (fails, D3 mortal
 *     damage to the caster); one enemy WIZARD within 30" can try to unbind once per casting roll and needs to
 *     beat (exceed) the casting roll on 2D6. A prayer is chanted on D6: an unmodified 1 fails and loses D3 ritual
 *     points; otherwise the priest either banks ritual points equal to the roll or adds the banked points to the
 *     roll and the prayer is answered if the total reaches the chanting value (then the points reset to 0).
 *   readEffect - reads an ability's Effect text sentence by sentence into clauses the attack calculator can
 *     apply (hit/wound/save modifiers, Attacks/Rend/Damage, wards, Crit abilities, re-rolls), mortal damage the
 *     page can average, strike order and healing. A sentence that is not one of the stated shapes is returned in
 *     "unread" and shown as not modelled; nothing is approximated.
 *   known / auras / options / weighted - which spells and prayers each army knows (warscrolls plus the lores
 *     named in the list), which aura abilities its units have, and which of them can change one attack.
 * Rules bundles compiled since the 2026-12-20 export carry warscroll casting/chanting values (ability "cv") and
 * WIZARD/PRIEST power levels (unit "params"); older bundles lack them, so the page says so and lets the user type
 * a casting value. Lore spells carry their value in the data ("points").
 * No tournament or player data is used. Exposed as window.WHMagic (module.exports in Node).
 */
(function(root){
  "use strict";
  const VERSION="aos-magic.v1";
  const up=s=>String(s||"").toUpperCase();
  const clean=s=>String(s||"").replace(/<[^>]*>/g,"").replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g," ").trim();
  const num=x=>{const v=parseInt(String(x??"").replace(/[^\d-]/g,""));return Number.isFinite(v)?v:null;};
  const pct=p=>p==null||!Number.isFinite(p)?"?":p>=.9995&&p<1?">99.9%":p>0&&p<.0005?"<0.1%":Math.round(p*100)+"%";
  const DIE=[1,2,3,4,5,6];
  const diceMean=s=>{const t=up(s).trim();if(/^\d+$/.test(t))return +t;const m=t.match(/^(\d*)D(3|6)(?:\+(\d+))?$/);return m?(+(m[1]||1))*(m[2]==="3"?2:3.5)+(+m[3]||0):null;};

  // ---------------------------------------------------------------- dice
  /* One casting roll. cv: casting value; mod: total modifier to the casting roll (no cap in the core rules);
   * unbind: null (no enemy WIZARD within 30") or {mod} for the one unbinding roll allowed per casting roll. */
  function castOdds(cv,mod=0,unbind=null){
    cv=num(cv);if(cv==null)return null;mod=+mod||0;
    let cast=0,unbound=0;const roll=new Map();
    for(const a of DIE)for(const b of DIE){
      const p=1/36;if(a===1&&b===1)continue; // two unmodified 1s: miscast, fails whatever the modifiers
      const tot=a+b+mod;if(tot<cv)continue;
      cast+=p;
      let pu=0;
      if(unbind)for(const c of DIE)for(const d of DIE)if(c+d+(+unbind.mod||0)>tot)pu+=1/36;
      unbound+=p*pu;roll.set(tot,(roll.get(tot)||0)+p*(1-pu));
    }
    return {cv,mod,cast,miscast:1/36,unbound,goesOff:cast-unbound,unbind:!!unbind,roll};
  }
  /* Chanting over one or more turns with the policy "answer when the roll plus the banked points reaches the
   * value, otherwise bank". cv: chanting value; mod: modifier to chanting rolls; rp: ritual points already
   * banked. Returns the chance the prayer is answered in the first turn and by each later turn, and the
   * distribution of the chanting roll (with ritual points added) when it is answered in the first turn. */
  function chantOdds(cv,mod=0,rp=0,turns=1){
    cv=num(cv);if(cv==null)return null;mod=+mod||0;
    let st=new Map([[Math.max(0,+rp||0),1]]),done=0;const by=[],roll=new Map();
    for(let t=0;t<Math.max(1,turns);t++){
      const nx=new Map(),add=(k,p)=>nx.set(k,(nx.get(k)||0)+p);
      for(const [pts,p] of st)for(const d of DIE){
        const q=p/6;
        if(d===1){for(const l of [1,2,3])add(Math.max(0,pts-l),q/3);continue;}
        const r=d+mod;
        if(r+pts>=cv){done+=q;if(t===0)roll.set(r+pts,(roll.get(r+pts)||0)+q);}
        else add(pts+Math.max(0,r),q);
      }
      st=nx;by.push(done);
    }
    return {cv,mod,rp:Math.max(0,+rp||0),thisTurn:by[0],byTurn:by,failOne:1/6,roll};
  }
  // Banish Manifestation: 2D6 + 1 for each enemy manifestation after the first, equal to or above the banishment value
  function banishOdds(bv,extra=0){bv=num(bv);if(bv==null)return null;let p=0;for(const a of DIE)for(const b of DIE)if(a+b+(+extra||0)>=bv)p+=1/36;return p;}
  // chance a roll distribution (Map total -> probability, unnormalised) is at least n, as a share of its mass
  function atLeast(roll,n){let a=0,t=0;for(const [k,p] of roll||[]){t+=p;if(k>=n)a+=p;}return t?a/t:0;}

  // ---------------------------------------------------------------- reading effects
  const KW="[A-Z][A-Za-z\\-'’! ]*?";
  // a unit the sentence talks about
  const SUBJ=`(the targets?|each target|that unit|that friendly unit|that enemy unit|the target unit|this unit|it|the caster|the chanter|(?:other )?(?:visible )?friendly (?:non-${KW} )?(?:${KW} )?(?:units|unit|HEROES)|enemy (?:${KW} )?units)`;
  function who(s){
    s=String(s||"").trim();
    if(/^(the targets?|each target|that unit|the target unit|it|that friendly unit|that enemy unit)$/i.test(s))return {ref:"target"};
    if(/^(this unit|the caster|the chanter)$/i.test(s))return {ref:"self"};
    let m=s.match(new RegExp(`^(?:other )?(?:visible )?friendly (?:non-(${KW}) )?(?:(${KW}) )?(?:units|unit|HEROES)$`));
    if(m){const kw=m[2]?up(m[2]).trim():null,heroes=/HEROES$/.test(s);return {ref:"friendly",kw:heroes?(kw?[kw,"HERO"]:["HERO"]):kw?[kw]:null,not:m[1]?up(m[1]).trim():null};}
    m=s.match(new RegExp(`^enemy (?:(${KW}) )?units$`));
    if(m)return {ref:"enemy",kw:m[1]?[up(m[1]).trim()]:null};
    return null;
  }
  const SCOPE=s=>/combat|melee/i.test(s||"")?"melee":/shooting|ranged/i.test(s||"")?"ranged":null;
  const SIGN=s=>/^subtract/i.test(s)?-1:1;
  const CRIT={"2 hits":"2hits","auto-wound":"auto",mortal:"mortal"};
  /* Split "Declare: ... Effect: ..." and read the declare step: spell or prayer, the target's side, keywords and
   * range, and the caster's keywords. */
  function readDeclare(text){
    const t=clean(text),dec=(t.match(/Declare:\s*(.*?)(?=Effect:|$)/i)||[])[1]||"",eff=(t.match(/Effect:\s*(.*)$/i)||[])[1]||(dec?"":t);
    const kind=/casting roll/i.test(dec)?"spell":/chanting roll/i.test(dec)?"prayer":null;
    let target=null,m=dec.match(new RegExp(`[Pp]ick (?:another |up to \\d+ )?(?:a |an )?(?:visible )?(friendly|enemy)(?: visible)? (?:non-(${KW}) )?(?:(${KW}) )?units?(?: or (${KW}) units?)?(?: that is)?(?: (wholly within|within) (\\d+)")?`));
    if(m)target={side:m[1],not:m[2]?up(m[2]).trim():null,kw:m[3]?[up(m[3]).trim(),...(m[4]?[up(m[4]).trim()]:[])]:null,range:m[6]?+m[6]:null,wholly:/wholly/.test(m[5]||"")};
    else if((m=dec.match(/pick a (?:visible )?unit (?:wholly )?within (\d+)"/i)))target={side:"any",kw:null,range:+m[1]};
    else if((m=dec.match(new RegExp(`[Pp]ick (?:a |an )?(?:visible )?(friendly|enemy)(?: visible)? (${KW}) (?:wholly )?within (\\d+)"`))))target={side:m[1],kw:[up(m[2]).trim()],range:+m[3]};
    const caster=(dec.match(new RegExp(`[Pp]ick a friendly (${KW}) to (?:cast|chant)`))||[])[1]||null;
    const summon=/set up an? |summon/i.test(eff)&&/manifestation|set up an? [A-Z]/i.test(eff)&&!target;
    return {kind,target,caster:caster?up(caster).trim():null,declare:dec,effect:eff,summon,
      limits:[...(/once per battle/i.test(t)?["once per battle"]:[]),...(/not in combat/i.test(dec)?["target not in combat"]:[]),...(/more than once per phase/i.test(dec)?["can be cast more than once per phase"]:[])]};
  }
  /* Strip conditions and durations off one sentence. Returns {core, cond[], dur, range, rangeOf, companion, side, kw} */
  function strip(s){
    const o={cond:[],dur:null,range:null,companion:false,side:null,kw:null,rollAt:null,damagedAt:null};let m,again=true;
    s=s.replace(/\.$/,"").trim();
    // "... while they are wholly within 12" of this unit, to a maximum of 3": read the limit with the effect it limits
    s=s.replace(/( while they are (?:wholly )?within \d+" of this unit)(, to a (?:maximum|minimum) of \d)$/i,"$2$1");
    while(again){again=false;
      if((m=s.match(/^(In addition|Then|Otherwise),\s*/i))){s=s.slice(m[0].length);again=true;}
      if((m=s.match(/^(For the rest of the (?:battle round|turn|phase|battle)|Until the start of your next turn|Until the end of the (?:turn|phase)|This (?:turn|phase))[,:]?\s*/i))){o.dur=m[1].toLowerCase();s=s.slice(m[0].length);again=true;}
      if((m=s.match(new RegExp(`^If the target is an? (friendly|enemy) (?:(${KW}) )?(?:or (${KW}) )?unit,\\s*`)))){o.side=m[1];o.kw=m[2]?[up(m[2]).trim(),...(m[3]?[up(m[3]).trim()]:[])]:null;s=s.slice(m[0].length);again=true;}
      if((m=s.match(/^If the (casting|chanting) roll(?: for this (?:spell|prayer))? was (\d+)\+,\s*/i))){o.rollAt={roll:m[1].toLowerCase(),at:+m[2]};s=s.slice(m[0].length);again=true;continue;}
      // a monster's Battle Damaged table: "While this unit has 10 or more damage points, the Attacks characteristic of its X is 4"
      if((m=s.match(/^While this unit has (\d+) or more damage points,\s*/i))){o.damagedAt=+m[1];s=s.slice(m[0].length);again=true;continue;}
      if((m=s.match(/^(If|While) ([^,:]{3,160}),\s*/i))){o.cond.push(m[0].replace(/,\s*$/,"").trim());s=s.slice(m[0].length);again=true;}
      if((m=s.match(/^(If|While) ([^,:]{3,160}):\s*/i))){o.cond.push(m[0].replace(/:\s*$/,"").trim());s=s.slice(m[0].length);again=true;}
      if((m=s.match(/,? (for the rest of the (?:battle round|turn|phase|battle)|until the start of your next turn|until the end of the (?:turn|phase)|this (?:turn|phase))$/i))){o.dur=m[1].toLowerCase();s=s.slice(0,-m[0].length);again=true;}
      if((m=s.match(/,? including (?:those made with |attacks made with )?Companion weapons$/i))){o.companion=true;s=s.slice(0,-m[0].length);again=true;}
      if((m=s.match(/,? while (?:they are|it is|those friendly units are|that unit is) (wholly )?within (\d+)" of (this unit|the caster|the chanter|them)$/i))){o.range=+m[2];o.wholly=!!m[1];s=s.slice(0,-m[0].length);again=true;}
      if((m=s.match(/,? while (?:they are|it is) (.{3,120})$/i))&&!/within \d+" of this unit/.test(m[1])){o.cond.push("while "+m[1]);s=s.slice(0,-m[0].length);again=true;}
      if((m=s.match(/,? while (they|it) (have|has) (.{3,120})$/i))){o.cond.push("while "+m[1]+" "+m[2]+" "+m[3]);s=s.slice(0,-m[0].length);again=true;}
      // "... made by friendly X units that target an enemy unit that is contesting an objective you do not control"
      if((m=s.match(/ that target (?:an enemy unit|enemy units) (that (?:is|are|has|have|charged) .{3,120})$/i))){o.cond.push("the target "+m[1].replace(/^that /,""));s=s.slice(0,-m[0].length);again=true;}
      if((m=s.match(/ that charged in the same turn(?= that target|$)/i))){o.cond.push("charged this turn");s=s.replace(m[0],"");again=true;}
      if((m=s.match(/,? while (?:they are|it is) (wholly )?within (\d+)" of (?:this unit|the caster|the chanter) and (.{3,80})$/i))){o.range=+m[2];o.wholly=!!m[1];o.cond.push("while "+m[3]);s=s.slice(0,-m[0].length);again=true;}
    }
    return {...o,core:s.trim()};
  }
  /* One clause: {kind, role, who, scope, mods, ...}. kind: "attack" (changes the attacker), "defence" (changes
   * the unit attacked), "mortal", "mortalDice", "order", "heal", "upgrade". */
  function readCore(core){
    core=core.charAt(0).toLowerCase()+core.slice(1);
    // the export writes some ability names in capitals ("CRIT (2 HITS)"): the reader's shapes use "Crit (2 Hits)"
    core=core.replace(/\bCRIT \((2 HITS|AUTO-WOUND|MORTAL)\)/g,(x,k)=>"Crit ("+{"2 HITS":"2 Hits","AUTO-WOUND":"Auto-wound",MORTAL:"Mortal"}[k]+")");
    let m;const R=(re)=>core.match(new RegExp(re,"i")),RS=(re)=>core.match(new RegExp(re));
    // hit / wound / save modifiers
    if((m=RS(`^(add|subtract) (\\d) (?:to|from) (hit|wound|save) rolls(?: and (hit|wound) rolls)? for (combat |shooting |melee |ranged )?attacks made by ${SUBJ}$`))||
       (m=RS(`^(add|subtract) (\\d) (?:to|from) (hit|wound|save) rolls(?: and (hit|wound) rolls)? for ()${SUBJ.replace(/\)$/,"")})'s? (?:(combat |shooting )?attacks)$`))){
      const W=who(m[6]);if(!W)return null;const v=SIGN(m[1])*+m[2],mods={};for(const k of [m[3],m[4]].filter(Boolean))mods[k.toLowerCase()]=v;
      if(mods.save!=null)return null;
      return {kind:"attack",who:W,scope:SCOPE(m[5]||m[7]),mods};
    }
    if((m=RS(`^(add|subtract) (\\d) (?:to|from) (hit|wound|save) rolls(?: and (hit|wound) rolls)? for (combat |shooting |melee |ranged )?attacks that target ${SUBJ}$`))){
      const W=who(m[6]);if(!W)return null;const v=SIGN(m[1])*+m[2],mods={};for(const k of [m[3],m[4]].filter(Boolean))mods[k.toLowerCase()]=v;
      return {kind:"defence",who:W,scope:SCOPE(m[5]),mods};
    }
    if((m=RS(`^(add|subtract) (\\d) (?:to|from) save rolls for ${SUBJ}$`))){const W=who(m[3]);return W?{kind:"defence",who:W,scope:null,mods:{save:SIGN(m[1])*+m[2]}}:null;}
    if((m=RS(`^(add|subtract) (\\d) (?:to|from) (hit|wound) rolls(?: and (hit|wound) rolls)? for (combat |shooting )?(?:attacks made by )?${SUBJ}$`))){
      const W=who(m[6]);if(!W)return null;const v=SIGN(m[1])*+m[2],mods={};for(const k of [m[3],m[4]].filter(Boolean))mods[k.toLowerCase()]=v;
      return {kind:"attack",who:W,scope:SCOPE(m[5]),mods};
    }
    // Attacks / Rend / Damage characteristics
    if((m=RS(`^(add|subtract) (\\d) (?:to|from) the (Attacks|Rend|Damage) characteristics? of (?:${SUBJ.replace(/\)$/,"")})'s? |each target's |)(melee |ranged |Companion )?weapons(?: used by ${SUBJ})?$`))){
      const sub=m[4]||m[6]||"the target";const W=who(sub);if(!W)return null;
      const k={attacks:"attacks",rend:"ap",damage:"extraDamage"}[m[3].toLowerCase()];
      return {kind:"attack",who:W,scope:SCOPE(m[5]),companionOnly:/companion/i.test(m[5]||""),mods:{[k]:SIGN(m[1])*+m[2]}};
    }
    // "add 1 to the Attacks characteristic of friendly X units" (all their weapons) and "... of its melee weapons"
    // after a condition on this unit ("If this unit is a KHAZALITE HOLDS unit, ...")
    if((m=RS(`^(add|subtract) (\\d) (?:to|from) the (Attacks|Rend|Damage) characteristics? of ${SUBJ}$`))&&!/weapons$/.test(core)){
      const W=who(m[4]);if(W&&W.ref!=="target"&&W.ref!=="self"){const k={attacks:"attacks",rend:"ap",damage:"extraDamage"}[m[3].toLowerCase()];return {kind:"attack",who:W,scope:null,mods:{[k]:SIGN(m[1])*+m[2]}};}}
    if((m=RS(`^(add|subtract) (\\d) (?:to|from) the (Attacks|Rend|Damage) characteristics? of its (melee |ranged |Companion )?weapons$`))){
      const k={attacks:"attacks",rend:"ap",damage:"extraDamage"}[m[3].toLowerCase()];
      return {kind:"attack",who:{ref:"self"},scope:SCOPE(m[4]),companionOnly:/companion/i.test(m[4]||""),mods:{[k]:SIGN(m[1])*+m[2]}};}
    // ward-roll modifiers (M10): "Subtract 1 from ward rolls for enemy units"
    if((m=RS(`^(add|subtract) (\\d) (?:to|from) ward rolls for ${SUBJ}$`))){const W=who(m[3]);return W?{kind:"defence",who:W,scope:null,mods:{wardRoll:SIGN(m[1])*+m[2]}}:null;}
    // a ward against one kind of attack only: "This unit has WARD (3+) against damage inflicted by shooting attacks"
    if((m=RS(`^${SUBJ} (?:has|have) WARD \\((\\d)\\+\\) against damage inflicted by (combat|shooting) attacks$`))){const W=who(m[1]);return W?{kind:"defence",who:W,scope:SCOPE(m[3]),mods:{ward:+m[2]}}:null;}
    // wards
    if((m=RS(`^${SUBJ} (?:has|have) WARD \\((\\d)\\+\\)$`))){const W=who(m[1]);return W?{kind:"defence",who:W,scope:null,mods:{ward:+m[2]}}:null;}
    // Crit abilities
    if((m=RS(`^(?:${SUBJ.replace(/\)$/,"")})'s? )?(melee |ranged |Companion )?weapons(?: used by ${SUBJ})? have Crit \\((2 Hits|Auto-wound|Mortal)\\)$`))){
      const W=who(m[1]||m[3]||"the target");if(!W)return null;
      return {kind:"attack",who:W,scope:SCOPE(m[2]),companionOnly:/companion/i.test(m[2]||""),mods:{critEffect:CRIT[m[4].toLowerCase()]}};
    }
    // re-rolls
    if((m=RS(`^you can re-roll (hit|wound) rolls( of 1)? for (combat |shooting )?attacks made by ${SUBJ}$`))){
      const W=who(m[4]);return W?{kind:"attack",who:W,scope:SCOPE(m[3]),mods:{[m[1]==="hit"?"rerollHits":"rerollWounds"]:m[2]?"ones":"all"}}:null;
    }
    // strike order
    if((m=RS(`^${SUBJ} (?:has|have) (STRIKE-FIRST|STRIKE-LAST)$`))){const W=who(m[1]);return W?{kind:"order",who:W,order:m[2]}:null;}
    // mortal damage
    if((m=R(`^inflict (\\d+|D3|D6) mortal damage on (?:the target|it|each target|that unit|the target unit)$`)))return {kind:"mortal",who:{ref:"target"},amount:m[1].toUpperCase()};
    if((m=R(`^roll (?:a number of dice equal to the number of models in the target unit|a dice for each model in the target unit)$`)))return {kind:"dice",count:"models"};
    if((m=R(`^roll a number of dice equal to the target's Health characteristic(?:, to a maximum of (\\d+))?$`)))return {kind:"dice",count:"health",max:m[1]?+m[1]:null};
    if((m=R(`^roll (\\d+|a) dice$|^roll a dice$`)))return {kind:"dice",count:m[1]&&m[1]!=="a"?+m[1]:1};
    if((m=R(`^for each (?:roll of )?(\\d)(\\+)?, inflict (\\d|D3) mortal damage on (?:the target|that unit|it|each target)$`)))return {kind:"each",need:+m[1],orMore:!!m[2],amount:m[3].toUpperCase()};
    if((m=R(`^on a (\\d)\\+, inflict (\\d+|D3|D6) mortal damage on (?:the target|that unit|it)$`)))return {kind:"each",need:+m[1],orMore:true,amount:m[2].toUpperCase(),single:true};
    if((m=R(`^inflict (\\d+|D3|D6) mortal damage(?: on the target)? instead(?: of (?:\\d+|D3|D6))?$`)))return {kind:"upgrade",amount:m[1].toUpperCase()};
    if((m=R(`^you can pick (?:another|an additional|a second) eligible unit to be (?:a |the )?(?:second|another) target$`)))return {kind:"extra",what:"a second target"};
    if((m=R(`^roll a number of dice equal to the unmodified (casting|chanting) roll$`)))return {kind:"dice",count:"roll"};
    if((m=R(`^on a (\\d)\\+, inflict an amount of mortal damage on the target equal to the roll$`)))return {kind:"each",need:+m[1],orMore:true,amount:"ROLL",single:true};
    // Rend reduction on the attacks that target a unit, or on a unit's own weapons
    if((m=RS(`^subtract (\\d) from the Rend characteristic of (melee |ranged )?weapons used for (?:combat |shooting )?attacks that target ${SUBJ}$`))){
      const W=who(m[3]);return W?{kind:"defence",who:W,scope:SCOPE(m[2]),mods:{rendMinus:+m[1]}}:null;}
    if((m=RS(`^subtract (\\d) from the Rend characteristic of (?:the target|that unit|each target)’?'?s? (melee |ranged )?weapons$`)))return {kind:"attack",who:{ref:"target"},scope:SCOPE(m[2]),mods:{ap:-(+m[1])}};
    // a single dice roll whose result the next sentence uses
    if((m=R(`^roll a (D3|D6)(?: for each target)?$`)))return {kind:"dice",count:1,sides:m[1].toUpperCase()==="D3"?3:6};
    // "pick an enemy unit in combat with the target and roll a D3": the roll's damage goes to that enemy unit
    if((m=R(`^pick an enemy unit in combat with (?:the target|this unit) and roll a (D3|D6)$`)))return {kind:"dice",count:1,sides:m[1].toUpperCase()==="D3"?3:6};
    if((m=R(`^on a (\\d)\\+[,:]\\s*inflict an amount of mortal damage on (?:that enemy unit|the enemy target|each target|that unit|it|the target) equal to the roll$`)))return {kind:"each",need:+m[1],orMore:true,amount:"ROLL",single:true};
    // control scores and charge rolls: listed for Pip, not in the attack calculator
    // the keyword phrase ("friendly GITMOB CAVALRY units") is kept as who.kw (M7)
    const kwOf=x=>x?[up(x).trim()]:null;
    if((m=RS(`^(add|subtract) (\\d+) (?:to|from) the control scores of (enemy|friendly) (?:(${KW}) )?units$`)))return {kind:"control",who:{ref:m[3].toLowerCase(),kw:kwOf(m[4])},value:SIGN(m[1])*+m[2]};
    if((m=RS(`^(add|subtract) (\\d+) (?:to|from) charge rolls for (enemy|friendly) (?:(${KW}) )?units$`)))return {kind:"charge",who:{ref:m[3].toLowerCase(),kw:kwOf(m[4])},value:SIGN(m[1])*+m[2]};
    if((m=R(`^(add|subtract) (\\d+) (?:to|from) charge rolls for (?:the target|this unit|that unit|it)$`)))return {kind:"charge",who:{ref:"target"},value:SIGN(m[1])*+m[2]};
    // one charge dice more (to a maximum of 3) or fewer (to a minimum of 1)
    if((m=RS(`^(add|subtract) 1 (?:to|from) the number of dice rolled when making charge rolls for (?:(the targets?|this unit|that unit|it)|(enemy|friendly) (?:(${KW}) )?units), to a (maximum of 3|minimum of 1)$`))&&(m[1]==="add")===/^max/.test(m[5]))
      return {kind:"chargeDice",who:m[2]?(m[2]==="this unit"?{ref:"self"}:{ref:"target"}):{ref:m[3],kw:kwOf(m[4])},value:SIGN(m[1])};
    // power level (Magic 1.1): N10, 2026-12-20
    if((m=R(`^(add|subtract) (\\d+) (?:to|from) (?:(the target|this unit|that unit|it|the caster)['’]s|its) (?:casting )?power level(?:, to a (?:minimum|maximum) of \\d+)?$`)))return {kind:"power",who:m[3]?who(m[3])||{ref:"target"}:{ref:"it"},value:SIGN(m[1])*+m[2]};
    if((m=R(`^(add|subtract) (\\d+) (?:to|from) the power level of (?:each target|the target)$`)))return {kind:"power",who:{ref:"target"},value:SIGN(m[1])*+m[2]};
    if((m=R(`^heal \\((\\d+|D3|D6)\\) each target$`)))return {kind:"heal",who:{ref:"target"},amount:m[1].toUpperCase()};
    // listed for Pip and Rules in play, not in the attack calculator (2026-12-22): survive on a roll, fight twice,
    // retaliation on unmodified saves, a PRIEST or WIZARD level granted, casting/chanting/unbinding roll modifiers
    if((m=R(`^on a (\\d)\\+, (?:this unit|the target|it) is not destroyed(?: and any remaining damage points inflicted on it have no effect)?$`)))return {kind:"survive",who:{ref:"self"},need:+m[1]};
    if((m=R(`^(?:(?:the first time )?(?:if )?this unit would be destroyed, )?before removing it from play, roll a dice$`)))return {kind:"dice",count:1,sides:6,survive:true};
    if((m=R(`^(this unit|the target|it) can use 2 FIGHT abilities(?: this (?:phase|turn))?$`)))return {kind:"fightTwice",who:who(m[1])||{ref:"self"}};
    if((m=R(`^each time you make an unmodified save roll of (\\d)(\\+)? for an? (combat |shooting )?attack that targets this unit, inflict (\\d+|D3|D6) mortal damage on the attacking unit(?: after .*)?$`)))
      return {kind:"retaliate",who:{ref:"self"},scope:SCOPE(m[3]),save:+m[1],orMore:!!m[2],amount:m[4].toUpperCase()};
    if((m=RS(`^(?:this unit|it) (?:has|have) (PRIEST|WIZARD) \\((\\d)\\)$`)))return {kind:"grant",who:{ref:"self"},keyword:m[1],level:+m[2]};
    if((m=R(`^(add|subtract) (\\d) (?:to|from) (casting|chanting|unbinding|banishment) rolls for (this unit|the target|it|the caster|the chanter)$`)))
      return {kind:"rollMod",who:who(m[4])||{ref:"target"},roll:m[3].toLowerCase(),value:SIGN(m[1])*+m[2]};
    if((m=R(`^return (up to )?(\\d+|D3|D6) slain models? to (each target|the target unit|each target unit|the target|this unit|it)(?: that has a Health characteristic of (.+))?$`)))
      return {kind:"return",who:who(m[3].replace(/ unit$/,""))||{ref:"target"},amount:m[2].toUpperCase(),upTo:!!m[1],health:m[4]||null};
    if((m=R(`^(each target|the target|this unit|it) can (?:immediately )?move (?:a distance )?up to (\\d+|D6|D3|2D6)"?( and has FLY when it does so)?$`))||(m=R(`^(each target|the target|this unit|it) can move (\\d+|D6|D3|2D6)"$`)))
      return {kind:"move",who:who(m[1])||{ref:"target"},distance:m[2].toUpperCase(),fly:!!m[3]};
    // Battle Damaged (2026-12-22): one weapon's Attacks characteristic while the unit has N or more damage points
    // (the threshold comes from strip as damagedAt); an optional Control characteristic beside it
    if((m=R(`^the Attacks characteristic of (?:its |this unit['’]s |the )?(.+?) is (\\d+|D3|D6|2D6)\\s*(?: and this unit has a Control characteristic of (\\d+))?$`))&&!/ for /.test(m[1]))
      return {kind:"battleDamaged",who:{ref:"self"},weapon:m[1].trim(),attacks:m[2].toUpperCase(),control:m[3]?+m[3]:null};
    // a weapon with two profiles, written "<weapon>: <profile>" in the export: "... of its Fortcrusha Flail is 11 for
    // Calamitous Sweep and 4 for Crushing Blow" gives one clause per profile
    if((m=R(`^the Attacks characteristic of (?:its |this unit['’]s |the )?(.+?) is (\\d+) for (.+?) and (\\d+) for (.+?)$`)))
      return {kind:"battleDamaged",who:{ref:"self"},weapon:m[1].trim()+": "+m[3].trim(),attacks:m[2],control:null,
        also:{weapon:m[1].trim()+": "+m[5].trim(),attacks:m[4]}};
    // healing
    if((m=R(`^heal \\((\\d+|D3|D6)\\) (the target|this unit|that unit|it|the caster)$`)))return {kind:"heal",who:who(m[2])||{ref:"target"},amount:m[1].toUpperCase()};
    return null;
  }
  // splits an Effect into sentences and reads each one
  function readEffect(text){
    const D=readDeclare(text),body=(D.effect||"").replace(/\bo f\b/g,"of")
      // the Cogforts' tables: "While this unit has 10 or more damage points: The Attacks ... is 3. It has a Control characteristic of 5."
      .replace(/(While this unit has \d+ or more damage points):\s*The (Attacks characteristic of its [^.:]+? is \d+)\.\s*It has (a Control characteristic of \d+)\./gi,"$1, the $2 and this unit has $3.");
    // "Until the start of your next turn: A.B." lists carry the lead-in to each item; "X and subtract 1 ..." is two clauses
    let lead="";const parts=[];
    for(let s of body.replace(/\.(?=[A-Z])/g,". ").split(/(?<=[.!])\s+(?=[A-Z'])/).map(s=>s.trim()).filter(Boolean)){
      const m=s.match(/^((?:For the rest of the (?:turn|phase)|Until the start of your next turn)):\s*(.*)$/i);
      if(m){lead=m[1]+", ";s=m[2];} else if(lead&&/^(Add|Subtract|The target|Each target|You can)/.test(s))s=lead+s.charAt(0).toLowerCase()+s.slice(1); else lead="";
      const dur=(s.match(/^(For the rest of the (?:turn|phase)|Until the start of your next turn),\s*/i)||[])[0]||"";
      const bits=s.split(/ and (?=(?:add|subtract|inflict) )/i);
      bits.forEach((x,i)=>parts.push(i&&dur&&!x.startsWith(dur)?dur+x:x));
    }
    const sentences=parts;
    const clauses=[],unread=[];let pend=null;
    for(const raw of sentences){
      let S=strip(raw),c=readCore(S.core),onRoll=null;
      // "Roll a dice. On a 3+, <effect>": the effect happens on that one D6 roll, (7-N)/6 of the time (2026-12-22).
      // Kept as a condition, so nothing applies it unasked; the attack calculator weights a ticked one by its chance.
      const om=!c&&pend&&pend.count===1&&!pend.survive&&S.core.match(/^On a ([2-6])\+[,:]\s*(.+)$/i);
      if(om){
        const S2=strip(om[2]),c2=readCore(S2.core);
        if(c2&&!["dice","each","upgrade","survive"].includes(c2.kind)){
          const need=+om[1],sides=pend.sides||6,p=Math.max(0,sides+1-need)/sides;onRoll={need,sides,p};c=c2;
          S={...S2,cond:["on a "+need+"+ on "+(sides===3?"a D3":"the dice")+" ("+Math.round(100*p)+"%)",...(pend.cond||[]),...S.cond,...S2.cond],dur:S2.dur||S.dur,range:S2.range??S.range,rollAt:S2.rollAt||S.rollAt};
          pend=null;
        }
      }
      // "subtract 1 from its power level" beside a damage threshold is the same table for a WIZARD or PRIEST
      if(c&&c.kind==="power"&&S.damagedAt!=null&&["self","it"].includes(c.who?.ref))c={...c,kind:"damagedPower",who:{ref:"self"}};
      if(c&&(c.kind==="battleDamaged"||c.kind==="damagedPower")!==(S.damagedAt!=null))c=null;
      if(!c){unread.push(raw);pend=null;continue;}
      if(c.kind==="dice"){pend={...c,cond:S.cond};continue;}
      if(c.kind==="each"){
        if(c.single&&pend&&pend.count===1){clauses.push({kind:"mortalDice",who:{ref:"target"},count:1,sides:pend.sides||6,need:c.need,orMore:true,amount:c.amount,cond:[...(pend.cond||[]),...S.cond],dur:S.dur,rollAt:S.rollAt});pend=null;continue;}
        if(!pend){unread.push(raw);continue;}
        clauses.push({kind:"mortalDice",who:{ref:"target"},count:pend.count,sides:pend.sides||6,max:pend.max||null,need:c.need,orMore:c.orMore,amount:c.amount,cond:[...(pend.cond||[]),...S.cond],dur:S.dur,rollAt:S.rollAt});pend=null;continue;
      }
      if(pend&&pend.survive&&c.kind==="survive"){pend=null;clauses.push({...c,cond:S.cond,dur:S.dur});continue;}
      if(pend){unread.push("(dice roll with no stated result)");pend=null;}
      if(c.kind==="upgrade"){const last=[...clauses].reverse().find(x=>x.kind==="mortal");if(last&&S.rollAt){last.upgrade={roll:S.rollAt.roll,at:S.rollAt.at,amount:c.amount};continue;}unread.push(raw);continue;}
      clauses.push({...c,cond:S.cond,dur:S.dur,range:S.range,wholly:!!S.wholly,companion:S.companion,side:S.side,kw:S.kw,rollAt:S.rollAt,...(onRoll?{onRoll}:{}),...(S.damagedAt!=null?{damagedAt:S.damagedAt}:{})});
      if(c.also){const last=clauses[clauses.length-1];delete last.also;clauses.push({...last,...c.also});}
    }
    if(pend)unread.push("(dice roll with no stated result)");
    return {declare:D,clauses,unread,sentences:sentences.length};
  }
  // plain words for one clause
  const MODW={hit:"hit rolls",wound:"wound rolls",save:"save rolls",ap:"Rend",attacks:"Attacks",extraDamage:"Damage",rendMinus:"Rend"};
  function clauseText(c){
    const sg=v=>(v>0?"+":"−")+Math.abs(v);
    const tgt=c.who?c.who.ref==="target"?"the target":c.who.ref==="self"?"this unit":c.who.ref==="friendly"?"friendly "+(c.who.kw?c.who.kw.join(" ")+" ":"")+"units":"enemy "+(c.who.kw?c.who.kw.join(" ")+" ":"")+"units":"the target";
    const sc=c.scope==="melee"?"combat ":c.scope==="ranged"?"shooting ":"",ws=c.scope==="melee"?"melee ":c.scope==="ranged"?"ranged ":"";
    let s;
    if(c.kind==="attack")s=Object.entries(c.mods).map(([k,v])=>k==="critEffect"?`Crit (${{"2hits":"2 Hits",auto:"Auto-wound",mortal:"Mortal"}[v]}) on ${ws}weapons of ${tgt}`:
      k==="rerollHits"||k==="rerollWounds"?`re-roll ${k==="rerollHits"?"hit":"wound"} rolls${v==="ones"?" of 1":""} for ${sc}attacks by ${tgt}`:
      k==="hit"||k==="wound"?`${sg(v)} to ${k} rolls for ${sc}attacks by ${tgt}`:`${sg(v)} ${MODW[k]} on ${ws}weapons of ${tgt}`).join(", ");
    else if(c.kind==="defence")s=Object.entries(c.mods).map(([k,v])=>k==="ward"?`${tgt} has Ward ${v}+`:k==="wardRoll"?`${sg(v)} to ward rolls for ${tgt}`:k==="rendMinus"?`−${v} Rend for ${sc}attacks that target ${tgt}`:k==="save"?`${sg(v)} to save rolls for ${tgt}`:`${sg(v)} to ${k} rolls for ${sc}attacks that target ${tgt}`).join(", ");
    else if(c.kind==="mortal")s=c.amount+" mortal damage"+(c.upgrade?" ("+c.upgrade.amount+" on a "+c.upgrade.roll+" roll of "+c.upgrade.at+"+)":"");
    else if(c.kind==="mortalDice")s=(c.count==="models"?"a dice per model in the target":c.count==="health"?"dice equal to the target's Health"+(c.max?" (max "+c.max+")":""):c.count==="roll"?"dice equal to the unmodified roll":c.count===1&&c.sides===3?"a D3":c.count+" dice")+", "+(c.amount==="ROLL"?"mortal damage equal to the roll":c.amount+" mortal damage")+" on each "+c.need+(c.orMore?"+":"");
    else if(c.kind==="order")s=tgt+" has "+c.order;
    else if(c.kind==="heal")s="Heal ("+c.amount+") "+tgt;
    else if(c.kind==="control")s=(c.value>0?"+":"−")+Math.abs(c.value)+" to the control scores of "+(c.who.ref==="target"?"the target":c.who.ref+" units");
    else if(c.kind==="charge")s=(c.value>0?"+":"−")+Math.abs(c.value)+" to charge rolls for "+(c.who.ref==="target"?"the target":c.who.ref+" units");
    else if(c.kind==="chargeDice")s=(c.value>0?"1 more charge dice (maximum 3)":"1 fewer charge dice (minimum 1)")+" for "+(c.who.ref==="target"?"the target":c.who.ref==="self"?"this unit":c.who.ref+" units");
    else if(c.kind==="damagedPower")s=(c.value>0?"+":"−")+Math.abs(c.value)+" to its power level with "+c.damagedAt+" or more damage points";
    else if(c.kind==="power")s=(c.value>0?"+":"−")+Math.abs(c.value)+" to the power level of "+tgt;
    else if(c.kind==="extra")s=c.what;
    else if(c.kind==="return")s="return "+(c.upTo?"up to ":"")+c.amount+" slain model"+(c.amount==="1"?"":"s")+" to "+tgt+(c.health?" (Health "+c.health+")":"");
    else if(c.kind==="move")s=tgt+" can move "+(/^\d+$/.test(c.distance)?"up to ":"")+c.distance+"\""+(c.fly?" with FLY":"");
    else if(c.kind==="survive")s="not destroyed on a "+c.need+"+ (rolled when it would be destroyed)";
    else if(c.kind==="fightTwice")s=tgt+" can fight twice";
    else if(c.kind==="retaliate")s=c.amount+" mortal damage to the attacker on each unmodified save of "+c.save+(c.orMore?"+":"")+(c.scope==="melee"?" (combat attacks)":c.scope==="ranged"?" (shooting attacks)":"");
    else if(c.kind==="grant")s=tgt+" has "+c.keyword+" ("+c.level+")";
    else if(c.kind==="rollMod")s=(c.value>0?"+":"−")+Math.abs(c.value)+" to "+c.roll+" rolls for "+tgt;
    else s=c.kind;
    return s+(c.range?" (within "+c.range+"\")":"")+(c.rollAt?" (on a "+c.rollAt.roll+" roll of "+c.rollAt.at+"+)":"")+(c.cond&&c.cond.length?" ["+c.cond.join("; ")+"]":"");
  }

  // ---------------------------------------------------------------- what each army knows
  const LORES=["Spell Lore","Prayer Lore","Manifestation Lore"];
  function loresOf(rules){const o={};for(const r of (rules&&rules.faction_rules)||[])if(LORES.includes(r.kind))(o[r.kind]||(o[r.kind]=new Set())).add(r.group);return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,[...v]]));}
  /* Lores named in a list ("Spell Lore - Lore of Undeath", "Prayer Lore: X", or the lore's name on its own line). */
  function loresInList(rules,text){
    const norm=s=>String(s||"").toLowerCase().replace(/[’‘`]/g,"'").replace(/[^a-z0-9' ]+/g," ").replace(/\s+/g," ").trim();
    const all=loresOf(rules),out={};
    for(const raw of String(text||"").replace(/\r/g,"").split("\n")){
      const line=raw.replace(/^\s*[•◦\-–*·▪]\s*/,"").replace(/\s*[\(\[]?\s*\+?\s*\d{1,4}\s*(points|pts)\s*[\)\]]?\s*$/i,"").trim();
      const pre=line.match(/^(spell|prayer|manifestation) lore\s*[:\-–—]\s*(.+)$/i),name=norm(pre?pre[2]:line);
      for(const [kind,groups] of Object.entries(all)){
        if(pre&&kind.toLowerCase()!==pre[1].toLowerCase()+" lore")continue;
        const g=groups.find(x=>norm(x)===name);if(g)out[kind]=g;
      }
    }
    return out;
  }
  const power=u=>{const pm=u&&u.params;for(const t of ["WIZARD","PRIEST"])if(pm&&pm[t]!=null&&/^\d$/.test(String(pm[t]).trim()))return +String(pm[t]).trim();
    for(const k of (u&&u.keywords)||[]){const m=up(k).match(/^(WIZARD|PRIEST) \((\d)\)$/);if(m)return +m[2];}return null;};
  const isWizard=u=>((u&&u.keywords)||[]).some(k=>/^WIZARD\b/.test(up(k))),isPriest=u=>((u&&u.keywords)||[]).some(k=>/^PRIEST\b/.test(up(k)));
  const hasKw=(u,k)=>((u&&u.keywords)||[]).some(x=>{const X=up(x).replace(/ \(\d\)$/,"");return X===k||X.replace(/S$/,"")===String(k).replace(/S$/,"");});
  /* "BLOODBOUND INFANTRY" or "FLESH-EATER COURTS HERO" names several keywords at once: the unit must have all of
   * them. Multi-word keywords ("DAUGHTERS OF KHAINE") are matched whole first. */
  function kwPhrase(u,k){
    if(hasKw(u,k)||up(u&&u.name)===up(k))return true;
    let rest=" "+up(k).trim()+" ";
    const own=((u&&u.keywords)||[]).map(x=>up(x).replace(/ \(\d\)$/,"")).sort((a,b)=>b.length-a.length);
    for(const x of own){for(const v of [x,x+"S",x.replace(/S$/,"")]){const i=rest.indexOf(" "+v+" ");if(i>=0){rest=rest.slice(0,i)+" "+rest.slice(i+v.length+1);break;}}}
    return !rest.trim();
  }
  const fitsKw=(u,kw,not)=>(!kw||kw.some(k=>kwPhrase(u,k)))&&(!not||!kwPhrase(u,not));
  /* Everything one army can cast or chant: warscroll spells/prayers of its WIZARDS and PRIESTS, and every spell
   * and prayer in the lores named in its list. lores: {"Spell Lore": name, ...} (from loresInList or picked). */
  /* What a warscroll's own passive ability always adds to its casting or chanting rolls ("Effect: Add 2 to casting rolls
   * for this unit."). A bonus with a condition, a target, a limit to SUMMON spells or a range is not applied. */
  function selfBonus(u){
    const out={spell:0,prayer:0,from:[]};
    for(const a of (u&&u.abilities)||[]){
      const cond=a.more&&a.more.condition;if(cond&&!/^passive$/i.test(String(cond).trim()))continue;
      const m=clean(a.text).match(/^Effect: Add (\d) to (casting|chanting) rolls for this unit(?:\.|$)/i);if(!m)continue;
      out[m[2].toLowerCase()==="casting"?"spell":"prayer"]+=+m[1];out.from.push(a.name);
    }
    return out;
  }
  function known(rules,match,lores={},renown=null){
    const units=((match&&match.found)||[]).filter(e=>e&&e.unit).map(e=>e.unit);
    const casters=units.flatMap((u,i)=>isWizard(u)||isPriest(u)?[{
      index:i,name:u.name,wizard:isWizard(u),priest:isPriest(u),power:power(u),bonus:selfBonus(u)
    }]:[]);
    const out=[],seen=new Set();
    for(const u of units)for(const a of u.abilities||[]){
      const D=readDeclare(a.text);if(!D.kind||seen.has(u.name+"|"+a.name))continue;seen.add(u.name+"|"+a.name);
      out.push(entry(a.name,D.kind,"warscroll",u.name,num(a.cv??a.points),a.text,[u.name]));
    }
    // an Army of Renown has its own lores in the data (kind = its name, group = "Spell Lore" etc.)
    for(const r of (rules&&rules.faction_rules)||[]){
      const aor=renown&&r.kind===renown&&LORES.includes(r.group),lk=aor?r.group:r.kind;
      if(!aor&&(!LORES.includes(r.kind)||lores[r.kind]!==r.group))continue;
      const D=readDeclare(r.text),kind=D.kind||(lk==="Prayer Lore"?"prayer":"spell"),
        typed=casters.filter(c=>kind==="prayer"?c.priest:c.wizard),
        fit=typed.filter(c=>!D.caster||kwPhrase(units[c.index],D.caster.replace(/ (WIZARD|PRIEST)$/,""))),
        can=(!fit.length&&aor?typed:fit).map(c=>c.name); // a keyword the army gains (an Army of Renown's) is not on the warscrolls
      out.push(entry(r.name,kind,lk,aor?renown+" "+lk.toLowerCase():r.group,num(r.points),r.text,can,lk==="Manifestation Lore"));
    }
    // the best of its casters' own bonuses (the odds shown are for that caster)
    for(const sp of out){let b=null;for(const n of sp.casters){const x=selfBonus(units.find(u=>u.name===n)),v=x[sp.kind==="prayer"?"prayer":"spell"];if(v>0&&(!b||v>b.v))b={v,unit:n,from:x.from};}
      sp.mod=b?b.v:0;if(b)sp.modFrom=b.unit+", "+b.from.join(" and ");}
    return {casters,spells:out,lores};
  }
  function entry(name,kind,source,from,cv,text,casters,summon=false){
    const E=readEffect(text);
    return {id:(source==="warscroll"?"w:":"l:")+from+"|"+name,name,kind,source,from,cv,casters,summon:summon||E.declare.summon,
      target:E.declare.target,limits:E.declare.limits,clauses:E.clauses,unread:E.unread,text:clean(text)};
  }
  /* Aura abilities on the army's warscrolls: an ability that affects friendly or enemy units within a range of
   * this unit, with no Declare step, or an Effect that reads as such. Each one carries its clauses. */
  function auras(match){
    const out=[];
    for(const e of ((match&&match.found)||[])){const u=e&&e.unit;if(!u)continue;
      for(const a of u.abilities||[]){
        const t=clean(a.text);if(!/(within|wholly within) \d+" of this unit/.test(t)||/Declare:/i.test(t))continue;
        if(!/(friendly|enemy) [^.]*units?/i.test(t))continue;
        const E=readEffect(t),cl=E.clauses.filter(c=>c.who&&(c.who.ref==="friendly"||c.who.ref==="enemy"));
        out.push({id:"a:"+u.name+"|"+a.name,unit:u.name,name:a.name,clauses:cl,unread:E.unread,range:cl.find(c=>c.range)?.range??(+(t.match(/within (\d+)" of this unit/)||[])[1]||null),text:t});
      }
    }
    return out;
  }
  /* Battle traits, the chosen formation and Army of Renown traits that the page did not already apply. */
  function traitEffects(rules,formation){
    const out=[],applied=new Set(((formation&&formation.effects)||[]).map(x=>x.rule));
    const name=formation&&formation.name,renown=!!(formation&&formation.renown);
    for(const r of (rules&&rules.faction_rules)||[]){
      const isTrait=r.kind==="Battle Traits"&&!renown,isForm=r.kind==="Battle Formations"&&r.group===name,isRen=renown&&r.kind===name&&r.group==="Battle Traits";
      if(!(isTrait||isForm||isRen)||applied.has(r.name))continue;
      const E=readEffect(r.text),cl=E.clauses.filter(c=>c.kind==="attack"||c.kind==="defence");
      if(!cl.length)continue;
      out.push({id:"t:"+r.kind+"|"+r.name,name:r.name,source:isForm?"battle formation "+name:isRen?"Army of Renown "+name:"battle trait",declared:!!E.declare.declare,
        target:E.declare.target,clauses:cl,unread:E.unread,text:clean(r.text)});
    }
    return out;
  }

  /* Heroic traits, artefacts of power and monstrous traits named on units in the list (listparse e.enhs), read
   * with the same sentence reader. Effects on "this unit" apply only to the unit that carries the enhancement. */
  const ENH_KINDS=/^(Heroic Traits|Artefacts of Power|Monstrous Traits)$/;
  function enhancementsOf(rules,match,renown=null){
    const out=[],rs=((rules&&rules.faction_rules)||[]).filter(r=>ENH_KINDS.test(r.kind)||(renown&&r.kind===renown&&ENH_KINDS.test(r.group||"")));
    const key=x=>String(x||"").toLowerCase().replace(/[’']/g,"'").replace(/[^a-z0-9' ]+/g," ").replace(/\s+/g," ").trim();
    const found=((match&&match.found)||[]).filter(e=>e&&e.unit);
    for(const [i,e] of found.entries()){
      // M4 (2026-12-19): the bearer is this list entry, not every unit with its name; a second copy is labelled "(2nd)"
      const same=found.filter(x=>x.unit.name===e.unit.name),k=same.indexOf(e)+1;
      const label=e.unit.name+(same.length>1?` (${k}${k===1?"st":k===2?"nd":k===3?"rd":"th"})`:"");
      for(const n of (e.enhs&&e.enhs.length?e.enhs:e.enh?[e.enh]:[])){
        const r=rs.find(x=>key(x.name)===key(n));
        if(!r){out.push({unit:label,entry:e,name:n,kind:null,found:false});continue;}
        const E=readEffect(r.text),kind=ENH_KINDS.test(r.kind)?r.kind:r.group;
        out.push({id:"e:"+i+"|"+r.name,unit:label,entry:e,name:r.name,kind:kind.replace(/s$/,"").replace(/Artefacts of Power/,"Artefact of Power"),found:true,
          declared:!!E.declare.declare,target:E.declare.target,clauses:E.clauses,unread:E.unread,unreadKinds:unreadKinds(E.unread),text:clean(r.text)});
      }
    }
    return out;
  }
  // what kind of rule a sentence the reader could not apply is, for Pip ("2 movement, 1 set-up")
  const UNREAD=[["set-up",/set (?:it|this unit|that unit|them|the target|a replacement unit|up)\b.*(?:battlefield|more than \d+"|wholly within)|in reserve|replacement unit/i],
    ["movement",/\bmove\b|\bmoves\b|\brun\b|retreat|pile-in|charge/i],["resources",/\bpoints?\b|fury|rage dice|discipline|tokens?\b/i],
    ["objectives",/control|objective/i],["healing",/heal|slain models?|return/i],["commands",/command points?|\bCP\b|command/i],
    ["attacks",/hit rolls?|wound rolls?|save rolls?|rend|damage|attacks?\b|crit/i]];
  function unreadKinds(list){const o={};for(const x of list||[]){const k=(UNREAD.find(([,re])=>re.test(x))||["other"])[0];o[k]=(o[k]||0)+1;}return o;}
  const kindsText=o=>Object.entries(o||{}).map(([k,v])=>v+" "+k).join(", ");

  // ---------------------------------------------------------------- one attack
  // tgt: the declared target of the ability that carries the clause (traits), if any
  const affects=(c,unit,isOwnSide,tgt=null)=>{
    const W=c.who||{ref:"target"};
    if(W.ref==="target"||W.ref==="self"){
      const side=c.side||(tgt&&tgt.side)||"friendly";
      if(side!=="any"&&(side==="friendly")!==isOwnSide)return false;
      return (!tgt||fitsKw(unit,tgt.kw,tgt.not))&&(!c.kw||fitsKw(unit,c.kw));
    }
    if(W.ref==="friendly"){if(!isOwnSide)return false;return fitsKw(unit,W.kw,W.not)&&(!c.kw||fitsKw(unit,c.kw));}
    if(W.ref==="enemy"){if(isOwnSide)return false;return fitsKw(unit,W.kw);}
    return true;
  };
  /* The spells, prayers, auras and traits that can change one attack by U (army s) on T (army o).
   * sides: {A:{known, auras, traits}, B:{...}}; returns [{id, label, side, role, kind, p, mods, scope, ...}] */
  function options(U,T,s,sides,opts={}){
    const o=s==="A"?"B":"A",S=sides[s]||{},O=sides[o]||{},out=[];
    const pool=side=>{
      const all=sides[side]?.known?.casters||[];
      return all.map((c,i)=>({...c,id:side+((c.index??i)+1),side,
        label:c.name+(all.filter(x=>x.name===c.name).length>1?" #"+(1+all.slice(0,i).filter(x=>x.name===c.name).length):"")}));
    };
    const casters={A:pool("A"),B:pool("B")};
    const source=(sp,side)=>{
      const key=side+"|"+sp.id, cv=opts.cv?.[key]??opts.cv?.[sp.id]??sp.cv, prayer=sp.kind==="prayer";
      const eligible=casters[side].filter(c=>(prayer?c.priest:c.wizard)&&sp.casters.includes(c.name));
      const responders=prayer?[]:casters[side==="A"?"B":"A"].filter(c=>c.wizard);
      const cast={key,name:sp.name,kind:sp.kind,eligible,responders};
      const unbind=responders.some(c=>c.power!==0);
      const p=prayer?chantOdds(cv,sp.mod||0,0,1)?.thisTurn:castOdds(cv,sp.mod||0,unbind?{mod:0}:null)?.goesOff;
      return {kind:sp.kind,source:sp.source,from:sp.from,cv,cast,castP:p??null,p:p??null,unbind};
    };
    const add=(src,c,affectsAttacker,castSide,extra)=>{
      if(c.kind!=="attack"&&c.kind!=="defence")return;
      if((c.kind==="attack")!==affectsAttacker)return;
      // an effect that needs a D6 roll (c.onRoll) goes off that share of the time: its chance multiplies the casting chance
      const x={...extra};if(c.onRoll&&x.p!=null){x.p*=c.onRoll.p;x.onRoll=c.onRoll;}
      out.push({id:src.id+"#"+out.length,src:src.id,name:src.name,side:castSide,role:c.kind,scope:c.scope,companionOnly:!!c.companionOnly,mods:c.mods,
        label:clauseText(c),cond:c.cond||[],range:c.range||null,...x});
    };
    // Battle Damaged on the attacker's own warscroll (2026-12-22): ticked by hand, because it needs N+ damage points
    for(const a of (U&&U.abilities)||[]){
      if(!/damage points/i.test(a.text||"")||/Declare:/i.test(a.text||""))continue;
      for(const c of readEffect(a.text).clauses)if(c.kind==="battleDamaged"&&!c.cond.length)
        out.push({id:"bd:"+a.name+"#"+out.length,src:"bd:"+U.name+":"+a.name,name:a.name,side:s,role:"attack",scope:null,companionOnly:false,mods:{attacksSet:c.attacks},weaponName:c.weapon,
          label:c.weapon+" Attacks "+c.attacks+" while "+U.name+" has "+c.damagedAt+" or more damage points",cond:["this unit has "+c.damagedAt+" or more damage points"],range:null,kind:"damaged",p:1,always:false,from:U.name});
    }
    for(const [side,X,own] of [[s,S,true],[o,O,false]]){
      for(const sp of (X.known&&X.known.spells)||[]){
        if(sp.summon)continue;
        const meta=source(sp,side);
        for(const c of sp.clauses){
          // the unit the spell lands on: a friendly target is on the caster's side, an enemy target on the other
          const tSide=c.side||(sp.target&&sp.target.side)||(c.who&&c.who.ref==="self"?"friendly":null);
          if(c.who&&c.who.ref!=="target"&&c.who.ref!=="self")continue;
          const onAtt=own?tSide==="friendly"||tSide==="any":tSide==="enemy"||tSide==="any",onTgt=own?tSide==="enemy"||tSide==="any":tSide==="friendly"||tSide==="any";
          const kwOk=u=>(!sp.target||fitsKw(u,sp.target.kw,sp.target.not))&&(!c.kw||fitsKw(u,c.kw));
          const self=c.who&&c.who.ref==="self";
          if(c.kind==="attack"&&onAtt&&kwOk(U)&&(!self||sp.casters.includes(U.name)))add(sp,c,true,side,{...meta,self:self?opts.attId:null});
          if(c.kind==="defence"&&onTgt&&kwOk(T)&&(!self||sp.casters.includes(T.name)))add(sp,c,false,side,{...meta,self:self?opts.tgtId:null});
        }
      }
      // M12: auras of the manifestations this army can summon, weighted by the chance the SUMMON spell goes off
      for(const sp of (X.known&&X.known.spells)||[]){
        const m=sp.summon&&sp.manifest;if(!m||!m.found||!(m.auras||[]).length)continue;
        const meta=source(sp,side);
        for(const a of m.auras){
          const onAtt=a.kind==="attack",u=onAtt?U:T,applies=(a.side==="friendly")===(onAtt?own:!own);
          if(!applies||!fitsKw(u,a.kw,a.not))continue;
          out.push({id:sp.id+"#m"+out.length,src:sp.id,name:m.name+" ("+a.name+")",side,role:a.kind,scope:a.scope,companionOnly:false,mods:a.mods,label:a.label,cond:[],range:a.range,
            ...meta,kind:"manifestation",from:sp.name});
        }
      }
      for(const a of X.auras||[])for(const c of a.clauses){
        if(c.kind==="attack"&&affects(c,U,own))add(a,c,true,side,{kind:"aura",p:1,from:a.unit,name:a.name});
        if(c.kind==="defence"&&affects(c,T,!own))add(a,c,false,side,{kind:"aura",p:1,from:a.unit,name:a.name});
      }
      for(const t of X.traits||[])for(const c of t.clauses){
        // an enhancement's effect on "this unit" belongs to the unit that carries it
        // when the calculator passes the list entries (opts.att, opts.tgt), the bearer is matched exactly
        if(t.unit&&(!c.who||c.who.ref==="self"||c.who.ref==="target"&&!t.target)){
          const ent=c.kind==="attack"?opts.att:opts.tgt;
          if(t.entry&&ent?ent!==t.entry:(c.kind==="attack"?U:T).name!==t.unitName)continue;
        }
        const always=!t.declared&&!(c.cond||[]).length&&!c.range&&c.who&&c.who.ref==="friendly";
        if(c.kind==="attack"&&affects(c,U,own,t.target))add(t,c,true,side,{kind:"trait",p:1,from:t.source+(t.declared?", used during the battle":""),always});
        if(c.kind==="defence"&&affects(c,T,own?false:true,t.target))add(t,c,false,side,{kind:"trait",p:1,from:t.source+(t.declared?", used during the battle":""),always});
      }
    }
    return out;
  }
  // One reservation per spell, prayer or summon in the selected window, even for a multi-clause effect.
  // An assigned unbind is reserved for that spell only. It is never silently spent a second time.
  function plan(list, settings={}){
    const rows=new Map(),people=new Map(),errors=[];
    const count=v=>Math.max(0,Math.floor(+v||0));
    function register(c){
      if(!people.has(c.id)){
        const power=c.power??1,castUsed=count(settings.castUsed?.[c.id]),unbindUsed=count(settings.unbindUsed?.[c.id]);
        people.set(c.id,{...c,power,assumed:c.power==null,castUsed,unbindUsed,
          castsLeft:Math.max(0,power-castUsed),unbindsLeft:Math.max(0,power-unbindUsed)});
      }
      return people.get(c.id);
    }
    for(const x of list)if(x.cast){
      const {key,kind,name,eligible,responders}=x.cast;
      if(!rows.has(key))rows.set(key,{key,kind,name,cv:x.cv,side:x.side,
        eligible:eligible.map(register),responders:responders.map(register)});
      const r=rows.get(key);
      if(x.self)r.eligible=r.eligible.filter(c=>c.id===x.self);
    }
    // Respect explicit choices first, then place spells with fewer alternatives.
    const sequence=[...rows.values()].sort((a,b)=>a.key.localeCompare(b.key));
    const ordered=sequence.slice().sort((a,b)=>Number(!!settings.caster?.[b.key])-Number(!!settings.caster?.[a.key])
      ||a.eligible.length-b.eligible.length||a.key.localeCompare(b.key));
    for(const r of ordered){
      const picked=settings.caster?.[r.key];
      const byBonus=r.eligible.slice().sort((a,b)=>(b.bonus?.[r.kind]||0)-(a.bonus?.[r.kind]||0));
      const c=r.caster=picked?r.eligible.find(c=>c.id===picked):byBonus.find(c=>c.castsLeft)||byBonus[0];
      if(!c){errors.push(r.name+" needs an eligible "+(r.kind==="spell"?"wizard":"priest")+".");continue;}
      if(!c.castsLeft)errors.push(c.label+" has no attempts left for "+r.name+". Choose another caster or untick the spell or prayer.");
      else c.castsLeft--;
    }
    for(const r of sequence){
      if(!r.caster)continue;
      const mod=r.caster.bonus?.[r.kind]||0;
      if(r.kind==="prayer"){r.p=chantOdds(r.cv,mod,0,1)?.thisTurn??null;continue;}
      const chosen=settings.unbinder?.[r.key];
      const distance=c=>{
        const value=settings.distance?.[r.caster.id+"|"+c.id];
        return value!=null&&value!==""&&Number.isFinite(+value)&&+value>=0?+value:null;
      };
      const available=r.responders.filter(c=>c.unbindsLeft>0);
      const u=r.unbinder=chosen?r.responders.find(c=>c.id===chosen):
        available.find(c=>distance(c)!=null&&distance(c)<=30)||available.find(c=>distance(c)==null)||r.responders[0];
      if(!u)r.reason=chosen==="none"?"No attempt selected":"No enemy wizard";
      else{
        r.pair=r.caster.id+"|"+u.id;
        r.distance=distance(u);
        if(!u.unbindsLeft)r.reason=u.label+" has no unbind attempts left";
        else if(r.distance>30)r.reason=u.label+' is beyond 30"';
        else{u.unbindsLeft--;r.unbind=true;r.conditional=r.distance==null;}
      }
      const odds=castOdds(r.cv,mod,r.unbind?{mod:0}:null);
      r.unopposed=odds?.cast??null;r.p=odds?.goesOff??null;
    }
    const effects=list.map(x=>{
      if(!x.cast)return x;
      const r=rows.get(x.cast.key);
      return {...x,castP:r.p??null,p:r.p==null?null:r.p*(x.onRoll?.p??1),
        caster:r.caster?.id,unbind:!!r.unbind,conditional:!!r.conditional};
    });
    return {rows:sequence,people:[...people.values()],effects,errors};
  }

  /* Turn ticked options into calculator inputs. melee: the attack's type; companion: weapon is Companion. */
  function modsFor(list,melee){
    const att={},def={};let ward=null;const used=[];
    for(const x of list){
      if(x.scope&&(x.scope==="melee")!==melee)continue;
      for(const [k,v] of Object.entries(x.mods)){
        if(x.role==="attack"){
          if(k==="critEffect"){att.critEffect=att.critEffect||v;continue;}
          if(k==="rerollHits"||k==="rerollWounds"){att[k]=att[k]==="all"?"all":v;continue;}
          att[k]=(att[k]||0)+v;
        } else {
          if(k==="ward"){ward=ward?Math.min(ward,v):v;continue;}
          if(k==="hit"){def[melee?"hitMelee":"hitRanged"]=(def[melee?"hitMelee":"hitRanged"]||0)+v;continue;}
          def[k]=(def[k]||0)+v;
        }
      }
      used.push(x);
    }
    return {att,def,ward,used};
  }
  // Options carry a marginal probability p. A spell's castP is the shared roll BEFORE
  // any separate follow-up dice. A trait that needs a roll has no casting step.
  function rolls(list){
    const groups=new Map();
    for(const [i,x] of list.entries()){
      const cast=["spell","prayer","manifestation"].includes(x.kind);
      if(!cast&&!x.onRoll)continue;
      const id=x.cast?.key??JSON.stringify([x.side,cast?"cast":"roll",cast?(x.src??x.id??i):i]);
      if(!groups.has(id))groups.set(id,{id,cast,kind:x.cast?.kind||x.kind,name:x.cast?.name||x.name,side:x.side,caster:x.caster,effects:[]});
      groups.get(id).effects.push(x);
    }
    for(const g of groups.values()){
      const plain=g.effects.find(x=>!x.onRoll),known=g.effects.find(x=>x.castP!=null);
      g.p=g.cast?(known?.castP??plain?.p??g.effects[0].p):g.effects[0].onRoll.p;
    }
    return [...groups.values()].sort((a,b)=>a.id.localeCompare(b.id));
  }
  const MAX_SCENARIOS=256;
  function scenarios(list,groups=rolls(list)){
    const uncertain=new Set(groups.flatMap(g=>g.effects));
    let states=[{p:1,on:list.filter(x=>!uncertain.has(x)),halted:[]}];
    for(const [i,g] of groups.entries()){
      const next=[];
      function emit(z){
        if(z.p<=0)return;
        if(next.length>=MAX_SCENARIOS)throw new RangeError("Exact weighted odds are unavailable for more than "+MAX_SCENARIOS+" outcomes. Untick an uncertain effect to reduce the number of rolls.");
        next.push(z);
      }
      if(!Number.isFinite(g.p)||g.p<0||g.p>1)throw new RangeError("A roll probability is missing or invalid.");
      const later=g.caster&&g.kind!=="prayer"&&groups.slice(i+1).some(h=>h.caster===g.caster&&h.kind!=="prayer");
      const miscast=later?Math.min(1-g.p,1/36):0;
      const plain=g.effects.filter(x=>!g.cast||!x.onRoll),follow=g.effects.filter(x=>g.cast&&x.onRoll);
      for(const z of states){
        if(g.kind!=="prayer"&&z.halted.includes(g.caster)){emit(z);continue;}
        // A miscast ends this wizard's later casts in the displayed order.
        if(miscast)emit({...z,p:z.p*miscast,halted:[...z.halted,g.caster]});
        emit({...z,p:z.p*(1-g.p-miscast)});
        if(!g.p)continue;
        let success=[{...z,p:z.p*g.p,on:z.on.concat(plain)}];
        for(const x of follow){
          const p=x.onRoll.p;
          if(!Number.isFinite(p)||p<0||p>1)throw new RangeError("A follow-up probability is missing or invalid.");
          success=success.flatMap(a=>[{...a,p:a.p*(1-p)},{...a,p:a.p*p,on:a.on.concat(x)}]).filter(a=>a.p>0);
          if(success.length>MAX_SCENARIOS)throw new RangeError("Exact weighted odds are unavailable for more than "+MAX_SCENARIOS+" outcomes. Untick a follow-up effect.");
        }
        for(const a of success)emit(a);
      }
      states=next;
    }
    return states.map(({p,on})=>({p,on}));
  }

  // ---------------------------------------------------------------- mortal-damage spells
  function mortalExpected(c,T){
    // expected mortal damage before wards on unit T (models, health per model)
    if(c.rollAt)return null; // only on a high roll: listed, not averaged
    if(c.kind==="mortal"){const m=diceMean(c.amount);return m==null?null:m*(c.onRoll?c.onRoll.p:1);}
    if(c.kind!=="mortalDice"||c.count==="roll")return null;
    const n=c.count==="models"?T.models:c.count==="health"?Math.min(c.max||Infinity,T.health||0):+c.count;
    const S=c.sides||6;
    if(c.amount==="ROLL"){let e=0;for(let r=c.need;r<=S;r++)e+=r/S;return n*e;}
    const A=diceMean(c.amount);if(A==null)return null;
    const p=c.orMore?Math.max(0,S+1-c.need)/S:1/S;
    return n*p*A;
  }
  function mortalFor(sp,T){
    let e=0,any=false;
    for(const c of sp.clauses){const v=mortalExpected(c,T);if(v!=null){e+=v;any=true;}}
    if(!any)return null;
    const ward=T.ward?(T.ward-1)/6:1; // each damage point is negated on the ward roll
    return e*ward;
  }

  // ---------------------------------------------------------------- facts for Rules in play and Pip
  /* sides: {A:{rules, match, lores, formation}, B:{...}}; unitFacts: {A:[...],B:[...]} from aos_play.unitFacts */
  // M11: the manifestation warscroll a SUMMON spell sets up, as the five-round replay reads it (aos_manifest.js)
  const manLib=()=>(typeof window!=="undefined"&&window.WHManifest)||(typeof module!=="undefined"&&module.exports&&typeof require==="function"?require("./aos_manifest.js"):null);
  function manifestOf(sp,rules,banishers){
    const W=manLib();if(!W)return null;
    const how=W.summonOf(sp.text),ws=how&&W.warscroll(how.name,rules||{});
    if(!how)return null;
    if(!ws)return {name:how.name,found:false};
    const r=W.read(ws);
    return {name:r.name||ws.name,found:true,banish:r.banish,banishOdds:banishOdds(r.banish),banishers,move:r.move,parts:how.parts,layoutRead:how.parts<2||!!how.layout,
      setup:how.range,away:how.away,fights:r.fights,usable:r.usable,effects:W.describe(r),notPlayed:r.other.slice(),wildForm:r.wildForm,
      auras:r.auras.filter(a=>a.kind==="attack"||a.kind==="defence").map(a=>({name:a.name,kind:a.kind,side:a.side,kw:a.kw,not:a.not,range:a.range,mods:a.mods,scope:a.scope,label:a.label}))};
  }
  function compute(sides,unitFacts={}){
    const res={version:VERSION};
    const K={},AU={},TR={};
    const EN={};
    for(const s of ["A","B"]){const X=sides[s]||{},ren=X.formation&&X.formation.renown?X.formation.name:null;K[s]=known(X.rules,X.match,X.lores||{},ren);AU[s]=auras(X.match);
      EN[s]=enhancementsOf(X.rules,X.match,ren);
      TR[s]=[...traitEffects(X.rules,X.formation),...EN[s].filter(x=>x.found).map(x=>({id:x.id,name:x.name,source:x.kind.toLowerCase()+" on "+x.unit,declared:x.declared,target:x.target,unit:x.unit,unitName:x.entry.unit.name,entry:x.entry,
        clauses:x.clauses.filter(c=>c.kind==="attack"||c.kind==="defence"),unread:x.unread,text:x.text})).filter(t=>t.clauses.length)];}
    for(const s of ["A","B"]){
      const o=s==="A"?"B":"A",unb=K[o].casters.filter(c=>c.wizard),enemyUnits=unitFacts[o]||[],banishers=K[o].casters.filter(c=>c.wizard||c.priest).length;
      for(const sp of K[s].spells)if(sp.summon)sp.manifest=manifestOf(sp,(sides[s]||{}).rules,banishers);
      const spells=K[s].spells.map(sp=>{
        const p=sp.kind==="prayer"?chantOdds(sp.cv,sp.mod||0,0,3):castOdds(sp.cv,sp.mod||0,null),pu=sp.kind==="spell"&&unb.length?castOdds(sp.cv,sp.mod||0,{mod:0}):null;
        const calc=sp.clauses.filter(c=>c.kind==="attack"||c.kind==="defence"),mort=sp.clauses.filter(c=>c.kind==="mortal"||c.kind==="mortalDice");
        let best=null;
        if(mort.length&&sp.target&&sp.target.side!=="friendly")for(const T of enemyUnits){if(T.static)continue;const v=mortalFor(sp,T);if(v!=null&&(!best||v>best.v))best={unit:T.name,v};}
        return {...sp,odds:p?sp.kind==="prayer"?{thisTurn:p.thisTurn,within3:p.byTurn[2]}:{cast:p.cast,miscast:p.miscast}:null,vsUnbind:pu?pu.goesOff:null,
          inCalc:calc.map(clauseText),mortal:best,order:sp.clauses.filter(c=>c.kind==="order").map(clauseText),heal:sp.clauses.filter(c=>c.kind==="heal").map(clauseText),
          ...(sp.summon?{manifest:sp.manifest}:{})};
      });
      res[s]={lores:K[s].lores,casters:K[s].casters,spells,unbinders:unb.length,auras:AU[s].map(a=>({unit:a.unit,name:a.name,range:a.range,inCalc:a.clauses.filter(c=>c.kind==="attack"||c.kind==="defence").map(clauseText),unread:a.unread.length})),
        traits:TR[s].filter(t=>!t.unit).map(t=>({name:t.name,source:t.source,inCalc:t.clauses.map(clauseText),declared:t.declared})),
        enhancements:EN[s].map(x=>x.found?{unit:x.unit,name:x.name,kind:x.kind,read:x.clauses.map(clauseText),mortal:x.clauses.some(c=>c.kind==="mortal"||c.kind==="mortalDice"),unread:x.unread.length,unreadKinds:kindsText(x.unreadKinds),declared:x.declared}:{unit:x.unit,name:x.name,found:false})};
    }
    res.sides={A:{known:K.A,auras:AU.A,traits:TR.A},B:{known:K.B,auras:AU.B,traits:TR.B}};
    return res;
  }
  function lines(M,names={A:"Army A",B:"Army B"}){
    if(!M)return [];
    const L=[],li=(a,max=8)=>a.length?a.slice(0,max).join("; ")+(a.length>max?" and "+(a.length-max)+" more":""):"none";
    L.push("Magic (core rules): a spell is cast on 2D6 equal to or above its casting value; two unmodified 1s are a miscast (1 in 36: fails, D3 mortal damage to the caster, no more spells that phase). One enemy WIZARD within 30\" can try to unbind it, needing 2D6 above the casting roll; each WIZARD can unbind as many times per phase as its power level. A prayer is chanted on D6: an unmodified 1 fails and loses D3 ritual points; otherwise bank points equal to the roll, or add the banked points and the prayer is answered at or above its chanting value. Each WIZARD or PRIEST uses as many spells or prayers per phase as its power level; each spell or prayer once per turn per army.");
    for(const s of ["A","B"]){
      const X=M[s],n=names[s];if(!X)continue;
      const lore=[...Object.entries(X.lores||{}).map(([k,v])=>k+" "+v),...[...new Set(X.spells.filter(x=>/ (spell|prayer|manifestation) lore$/.test(x.from)).map(x=>x.from))]];
      L.push(`${n}: wizards and priests ${li(X.casters.map(c=>c.name+" ("+[c.wizard?"WIZARD":"",c.priest?"PRIEST":""].filter(Boolean).join("/")+(c.power?" "+c.power:"")+")"))}${X.casters.some(c=>!c.power)?" (power level not in this rules bundle: most are 1)":""}; lores ${lore.length?lore.join(", "):"not named in the list (warscroll spells and prayers only)"}; enemy unbinders ${M[s==="A"?"B":"A"].casters.filter(c=>c.wizard).length}.`);
      const sp=X.spells.filter(x=>!x.summon);
      if(sp.length)L.push(`${n} spells and prayers: `+sp.map(x=>{
        const odds=x.cv==null?"casting value not in the rules data":x.kind==="prayer"?`chanting value ${x.cv}: answered ${pct(x.odds.thisTurn)} this turn with no banked points, ${pct(x.odds.within3)} within 3 turns if banking`:`casting value ${x.cv}: cast ${pct(x.odds.cast)}${x.vsUnbind!=null?", "+pct(x.vsUnbind)+" if the enemy tries to unbind":""}`;
        const own=x.mod&&x.cv!=null?`, with +${x.mod} from ${x.modFrom}`:"";
        const eff=[...(x.inCalc.length?["attack calculator: "+x.inCalc.join(", ")]:[]),...(x.mortal?[`about ${(Math.round(x.mortal.v*10)/10)} mortal damage after wards on ${x.mortal.unit} if it goes off`]:[]),...x.order,...x.heal,...(x.unread.length?[x.unread.length+" sentence"+(x.unread.length>1?"s":"")+" not modelled"]:[])];
        return `${x.name} (${x.kind}, ${x.source==="warscroll"?x.from:x.from}; ${odds}${own}${eff.length?"; "+eff.join("; "):""})`;}).join("; ")+".");
      const sm=X.spells.filter(x=>x.summon);
      if(sm.length)L.push(`${n} manifestations it can summon: ${li(sm.map(x=>{
        const m=x.manifest,cv=x.cv!=null?(x.kind==="prayer"?"chanting value ":"casting value ")+x.cv+", "+(x.kind==="prayer"?"answered "+pct(x.odds&&x.odds.thisTurn)+" this turn":"cast "+pct(x.odds&&x.odds.cast))+(x.mod?" with +"+x.mod+" from "+x.modFrom:""):"casting value not in the rules data";
        if(!m)return x.name+" ("+cv+")";
        if(!m.found)return x.name+" ("+cv+"; sets up "+m.name+", whose warscroll is not in the rules data)";
        const bits=[cv,"set up within "+m.setup+"\""+(m.away?", more than "+m.away+"\" from enemy units":""),
          m.banish!=null?"banishment "+m.banish+"+ (one enemy attempt "+pct(m.banishOdds)+", "+(m.banishers?m.banishers+" enemy WIZARD or PRIEST":"no enemy WIZARD or PRIEST")+" to try)":"banishment value not read",
          m.move>0?"moves "+m.move+"\"":m.move===0?"does not move":"Move not read",...(m.parts>1?[m.parts+" parts"+(m.layoutRead?"":" (set-up rule not read)")]:[]),
          m.usable?"in the replay: "+m.effects:"no effect the replay applies",...(m.notPlayed.length?["not modelled: "+m.notPlayed.join(", ")]:[])];
        return m.name+" ("+bits.join("; ")+")";}),12)}. Manifestations are not units: they never count for objective control.`);
      if(X.auras.length)L.push(`${n} auras: ${li(X.auras.map(a=>a.unit+": "+a.name+(a.range?" ("+a.range+"\")":"")+(a.inCalc.length?" [attack calculator: "+a.inCalc.join(", ")+"]":" [listed, not modelled]")),10)}.`);
      if((X.enhancements||[]).length)L.push(`${n} enhancements in the list: ${X.enhancements.map(e=>e.found===false?`${e.name} on ${e.unit} (not found in the faction rules; check the name)`:`${e.name} (${e.kind} on ${e.unit}${e.read.length?"; "+(e.declared?"used during the battle: ":"")+e.read.join(", "):""}${e.unread?"; not modelled: "+e.unreadKinds:""})`).join("; ")}.`);
      if(X.traits.length)L.push(`${n} battle traits and formation clauses offered in the attack calculator: ${li(X.traits.map(t=>t.name+" ("+t.source+"): "+t.inCalc.join(", ")))}.`);
    }
    return L;
  }

  // ---------------------------------------------------------------- reference tables (odds table, rule checks)
  function oddsRows(){
    const cast=[5,6,7,8,9,10].map(cv=>({cv,cast:castOdds(cv).cast,plus1:castOdds(cv,1).cast,unbind:castOdds(cv,0,{mod:0}).goesOff,unbindPlus1:castOdds(cv,1,{mod:0}).goesOff}));
    const chant=[3,4,5,6,7,8].map(cv=>{const a=chantOdds(cv,0,0,3),b=chantOdds(cv,1,0,1);return {cv,turn1:a.byTurn[0],plus1:b.thisTurn,turn2:a.byTurn[1],turn3:a.byTurn[2]};});
    // M12: Banish Manifestation, 2D6 + 1 for each enemy manifestation after the first
    const banish=[5,6,7,8,9,10].map(bv=>({bv,one:banishOdds(bv,0),two:banishOdds(bv,1),three:banishOdds(bv,2)}));
    return {cast,chant,banish};
  }
  function oddsHtml(esc=s=>String(s)){
    const R=oddsRows(),td=v=>`<td class="num">${pct(v)}</td>`;
    return `<div class="scroll"><table class="ot-t"><caption class="src">Spells: chance the casting roll (2D6) reaches the casting value, and the chance the spell goes off when one enemy WIZARD tries to unbind it (2D6 that must beat your roll). Two unmodified 1s are a miscast.</caption>
<thead><tr><th>Casting value</th><th class="num">Cast</th><th class="num">Cast, +1</th><th class="num">Goes off, unbind tried</th><th class="num">Same, your +1</th></tr></thead><tbody>
${R.cast.map(r=>`<tr><th scope="row">${r.cv}</th>${td(r.cast)}${td(r.plus1)}${td(r.unbind)}${td(r.unbindPlus1)}</tr>`).join("")}</tbody></table></div>
<div class="scroll"><table class="ot-t"><caption class="src">Prayers: chance it is answered, starting with no ritual points. Each turn the priest answers if the chanting roll (D6) plus banked points reaches the value, otherwise banks the roll; an unmodified 1 fails and loses D3 points.</caption>
<thead><tr><th>Chanting value</th><th class="num">This turn</th><th class="num">This turn, +1</th><th class="num">Within 2 turns</th><th class="num">Within 3 turns</th></tr></thead><tbody>
${R.chant.map(r=>`<tr><th scope="row">${r.cv}</th>${td(r.turn1)}${td(r.plus1)}${td(r.turn2)}${td(r.turn3)}</tr>`).join("")}</tbody></table></div>
<div class="scroll"><table class="ot-t"><caption class="src">Banish Manifestation: chance one attempt removes an enemy manifestation (2D6 equal to or above its banishment value, +1 for each enemy manifestation on the battlefield after the first). A WIZARD or PRIEST uses it instead of a spell or prayer, on a manifestation within 30" that was not summoned this turn.</caption>
<thead><tr><th>Banishment value</th><th class="num">1 enemy manifestation</th><th class="num">2</th><th class="num">3</th></tr></thead><tbody>
${R.banish.map(r=>`<tr><th scope="row">${r.bv}+</th>${td(r.one)}${td(r.two)}${td(r.three)}</tr>`).join("")}</tbody></table></div>
<p class="src">Exact dice maths from the core rules' Magic section. Casting and chanting modifiers have no cap in the core rules. A priest that chants another prayer, or uses Sacred Rites, changes the banking; that is not shown here.</p>`;
  }
  // one casting or chanting check from typed values (Rule checks)
  function checkText(f){
    const cv=num(f.cv),mod=+f.mod||0;if(cv==null)return f.kind==="banish"?"Enter the banishment value.":"Enter the casting or chanting value.";
    if(f.kind==="banish"){const n=Math.max(1,Math.min(6,num(f.mans)||1)),p=banishOdds(cv,n-1);
      return `Banished: ${pct(p)} (2D6${n>1?" + "+(n-1)+" for the other enemy manifestation"+(n>2?"s":""):""} needs ${cv}+). Used instead of a spell or prayer; the banishment roll is not changed by casting modifiers or Magical Intervention's −1.`;}
    if(f.kind==="prayer"){const turns=Math.max(1,Math.min(5,num(f.turns)||1)),r=chantOdds(cv,mod,num(f.rp)||0,turns);
      return `Answered this turn: ${pct(r.thisTurn)}${turns>1?"; within "+turns+" turns, banking when it falls short: "+pct(r.byTurn[turns-1]):""}. An unmodified 1 (1 in 6) fails and loses D3 ritual points.`;}
    const r=castOdds(cv,mod,f.unbind===""||f.unbind==null?null:{mod:+f.unbind||0});
    return `Cast: ${pct(r.cast)} (miscast 1 in 36)${r.unbind?"; goes off after the unbind attempt: "+pct(r.goesOff)+" (unbound "+pct(r.unbound)+")":""}.`;
  }

  const api={VERSION,selfBonus,fitsKw,enhancementsOf,unreadKinds,mortalExpected,oddsRows,oddsHtml,checkText,castOdds,chantOdds,banishOdds,atLeast,readDeclare,readEffect,clauseText,loresOf,loresInList,known,auras,traitEffects,options,plan,modsFor,rolls,scenarios,mortalFor,compute,lines,power};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHMagic=api;
})(typeof globalThis!=="undefined"?globalThis:this);
