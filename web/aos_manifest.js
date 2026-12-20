/* Age of Sigmar (4th edition) manifestations for the five-round replay.
 * Core rules read (Wahapedia aos4, "Magic 2026-27"):
 *   7.0 Manifestations are not units but can be interacted with in similar ways. Endless spells are summoned by
 *       WIZARDS, invocations by PRIESTS, with the SUMMON spell or prayer in their manifestation lore. A Move of '-'
 *       means they cannot move; a manifestation with a Move is treated as a unit for movement and combat range.
 *       Models can move through them but cannot end a move on them.
 *   7.2 Banish Manifestation: instead of a SPELL or PRAYER, a WIZARD or PRIEST picks a manifestation within 30" that
 *       was not summoned this turn and makes a 2D6 banishment roll, adding 1 for each enemy manifestation on the
 *       battlefield after the first; on the banishment value or more it is removed from play. The same
 *       manifestation cannot be picked more than once per turn.
 *   FAQ (3.0 Warscrolls): an ability that refers to a manifestation's Control characteristic treats it as 0.
 * Control scores belong to units (32.2), so a manifestation never counts towards objective control.
 * 7.1 (Severed Connection, read 2026-12-20): a manifestation is removed when the unit that summoned it is destroyed;
 * the replay (round_game.js) applies it.
 * On manifestation warscrolls the export's Control column holds the banishment value (e.g. "7" or "7+").
 *
 * read(unit) keeps only the abilities this file can apply and names the rest:
 *   auras  - hit, wound and save modifiers and control-score reductions on friendly or enemy units within a range
 *            of the manifestation, with no Declare step and no condition (aos_magic.readEffect does the reading);
 *   pulses - hero-phase mortal damage on each enemy unit within a range ("Roll a D3 for each enemy unit within
 *            6"...", "pick each enemy unit within 6"... Roll a dice for each target. On a 4+, inflict D3 mortal
 *            damage"), with "was summoned this phase" / "was not set up this turn" kept as conditions.
 * No tournament or player data is used. Exposed as window.WHManifest (module.exports in Node).
 */
(function(root){
  "use strict";
  const lib=(name,path)=>root[name]||(typeof module!=="undefined"&&module.exports&&require(path));
  const clean=s=>String(s||"").replace(/<[^>]*>/g,"").replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g," ").trim();
  const norm=s=>clean(s).toLowerCase().replace(/[^a-z0-9' ]+/g," ").replace(/\s+/g," ").trim();
  const num=x=>{const v=parseInt(String(x??"").replace(/[^\d-]/g,""));return Number.isFinite(v)?v:null;};
  const isMan=u=>((u&&u.keywords)||[]).some(k=>String(k).toUpperCase()==="MANIFESTATION");

  /* The SUMMON spell or prayer: which manifestation, how far from the caster and how far from enemy units. */
  function summonOf(text){
    const t=clean(text),m=t.match(/Set up (?:an? |the )?(?:first part of (?:the |an? )?)?(.+?) (?:wholly )?within (\d+)" of (?:and visible to )?the (?:caster|chanter)/i);
    if(!m)return null;
    const away=t.match(/more than (\d+)" from all enemy units/i),parts=t.match(/has (\d) parts/i);
    // M9: how the parts are set up relative to each other
    const anyOne=t.match(/parts that must each be set up within (\d+)" of at least 1 other part/i),each=t.match(/parts that must be set up within (\d+)" of each other/i),
      exact=t.match(/set up the (?:second|other)(?: and third)? parts? exactly (\d+)" from the first part(?: and exactly \d+" from each other)?/i),ring=/parts that must be set up touching each other/i.test(t);
    const n=parts?+parts[1]:exact?(/second and third/i.test(t)?3:2):1;
    const layout=n<2?null:anyOne?{rule:"any",gap:+anyOne[1]}:each?{rule:"each",gap:+each[1]}:exact?{rule:"exact",gap:+exact[1]}:ring?{rule:"touch",gap:2}:null;
    return {name:m[1].trim().replace(/ (endless spell|invocation|spell)$/i,""),range:+m[2],away:away?+away[1]:null,parts:n,layout,
      firstOnly:/first part of/i.test(t),visible:/visible to (?:them|the caster|the chanter)/i.test(t)};
  }
  /* The manifestation's warscroll: in the army's own units or the universal manifestations (rules.manifestations). */
  function warscroll(name,rules){
    const bare=s=>norm(s).replace(/^the /,""),n=bare(name);
    return [...((rules&&rules.units)||[]),...((rules&&rules.manifestations)||[])].find(u=>isMan(u)&&bare(u.name)===n)||null;
  }
  const PULSE=[
    // "Roll a D3 for each enemy unit within 6" of this unit. On a 2+, inflict an amount of mortal damage on that enemy unit equal to the roll."
    {re:/^Roll a (D3|dice) for each enemy unit within (\d+)" of this unit\. On a (\d)\+,? inflict (an amount of mortal damage on that enemy unit equal to the roll|(\d|D3|D6) mortal damage on that enemy unit)\./i,
      read:m=>({sides:/D3/i.test(m[1])?3:6,range:+m[2],need:+m[3],amount:m[5]?m[5].toUpperCase():"ROLL"})},
    // "Declare: [If ...,] pick each / any number of enemy units within 6" of this unit to be the targets. Effect: Roll a (dice|D3) for each target. On a 4+, inflict D3 mortal damage on the target."
    {re:/^Declare: (?:(If this unit (?:was summoned this phase|was not set up this turn)), )?pick (?:each|any number of) enemy units? within (\d+)" of (?:it|this unit) to be the targets\. Effect: Roll a (D3|dice) for each target\. On a (\d)\+,? inflict (an amount of mortal damage on the target equal to the roll|(\d|D3|D6) mortal damage on the target)\.?$/i,
      read:m=>({when:m[1]?/not set up/i.test(m[1])?"old":"new":null,range:+m[2],sides:/D3/i.test(m[3])?3:6,need:+m[4],amount:m[6]?m[6].toUpperCase():"ROLL"})}
  ];
  /* What the replay can do with one manifestation warscroll. */
  function read(unit){
    const M=lib("WHMagic","./aos_magic.js"),st=(unit&&unit.stats)||{};
    const moveText=String(st.Move||"").trim(),move=/^-?$/.test(moveText)?0:/^\d+"?$/.test(moveText)?num(moveText):null;
    const out={name:unit.name,move,moveText,banish:num(st.Control),save:num(st.Save),health:num(st.Health),ward:num(st.Ward),
      weapons:(unit.weapons||[]).length,unit,auras:[],pulses:[],heals:[],other:[],hops:[],bridge:null,noSetup:null,wildForm:false,parts:false,keywords:(unit.keywords||[]).slice()};
    for(const a of unit.abilities||[]){
      if(/^multiple parts$/i.test(clean(a.name))){out.parts=true;out.armedParts=/each part of this MANIFESTATION is armed with/i.test(a.text||"");continue;}
      if(/^wild form$/i.test(clean(a.name)))out.wildForm=true;
      let t=clean(a.text).replace(/this MANIFESTATION's/gi,"this unit's").replace(/this MANIFESTATION/gi,"this unit");
      // "When this MANIFESTATION is set up, the range of this ability is 6". ... within range of this MANIFESTATION's ability."
      const r0=t.match(/^Effect: When this unit is set up, the range of this ability is (\d+)"\.\s*/i);
      if(r0)t="Effect: "+t.slice(r0[0].length).replace(/within range of this unit's ability/i,"within "+r0[1]+"\" of this unit");
      const body=t.replace(/^Effect:\s*/i,"");
      // N2: a part that is removed and set up again near the other part (and what it does where it lands)
      const hop=/movement/i.test(a.phase||"")&&t.match(/^(?:Declare: Pick a part of this unit to be the target\.\s*Effect: Remove the target from the battlefield and set it up again|Effect: Pick a part of this unit, remove it from the battlefield and set it up again) on the battlefield wholly within (\d+)" of the other part(?: of this unit)?(?: and more than (\d+)" from all enemy units)?\.?\s*(?:Then, roll a D3 for each enemy unit within (\d+)" of the target\. On a (\d)\+:?\s*Inflict an amount of mortal damage on that unit equal to the roll\.?\s*(.*))?$/i);
      if(hop){
        const stomp=hop[5]&&/has the (\w+) keyword until the start of your next turn\.?\s*Subtract 1 from the number of dice rolled when making charge rolls for \1 units, to a minimum of 1\.?$/i.exec(hop[5]);
        out.hops.push({name:a.name,gap:+hop[1],away:hop[2]?+hop[2]:null,dmg:hop[3]?{range:+hop[3],need:+hop[4]}:null,stomp:stomp?stomp[1].toUpperCase():null,
          unread:hop[5]&&!stomp?hop[5]:null});
        continue;
      }
      // N2: a teleport: a friendly unit near one part is set up again near the other
      const br=/movement/i.test(a.phase||"")&&t.match(/^Declare: Pick a friendly unit wholly within (\d+)" of one part of this unit to be the target\.\s*Effect: Remove the target from the battlefield and set it up again on the battlefield wholly within (\d+)" of the other part of this unit and more than (\d+)" from all enemy units\.?$/i);
      if(br){out.bridge={name:a.name,from:+br[1],to:+br[2],away:+br[3]};continue;}
      // N2: "Enemy units cannot be set up within N" of either part" (the rest of the ability, if any, is listed as not played)
      const ban=t.match(/Enemy units cannot be set up within (\d+)" of (?:either|any|each) parts? of this unit\.?/i);
      if(ban){out.noSetup={name:a.name,range:+ban[1]};if(clean(t.replace(ban[0],"")).replace(/^Effect:\s*/i,""))out.other.push(a.name+" (all but the set-up ban)");continue;}
      // N2: one enemy unit within N" of each part (each unit once), D3, mortal damage equal to the roll
      const pp=/hero phase/i.test(a.phase||"")&&t.match(/^Declare: For each part of this unit, you can pick an enemy unit within (\d+)" of that part to be the targets\..*?Effect: Roll a D3 for each target\. On a (\d)\+:?\s*Inflict an amount of mortal damage on the target equal to the roll\.?\s*(.*)$/i);
      if(pp){out.pulses.push({name:a.name,phase:"hero",perPart:true,range:+pp[1],sides:3,need:+pp[2],amount:"ROLL",unread:pp[3]||null});if(pp[3])out.other.push(a.name+" (the Move reduction)");continue;}
      const pulse=/hero phase/i.test(a.phase||"")&&PULSE.map(p=>{const m=body.match(p.re)||t.match(p.re);return m?p.read(m):null;}).find(Boolean);
      if(pulse){out.pulses.push({name:a.name,phase:"hero",...pulse});continue;}
      // M8: end-of-turn mortal damage on an enemy unit in combat with it ("Pick an enemy unit in combat with this MANIFESTATION")
      const ec=/end of turn/i.test(a.phase||"")&&t.match(/^Declare: Pick an enemy unit in combat with (?:this unit|it) to be the target\.\s*Effect: Inflict (\d|D3|D6) mortal damage on the target\.?$/i);
      if(ec){out.pulses.push({name:a.name,phase:"end",combat:true,amount:ec[1].toUpperCase()});continue;}
      // M8: one modifier "for friendly and enemy units" within a range is two auras, one per side
      const both=t.match(/^Effect: (Add|Subtract) (\d) (?:to|from) (save|ward) rolls for friendly and enemy units while they are within (\d+)" of this unit\.?$/i);
      if(both){
        const v=(/^subtract/i.test(both[1])?-1:1)*+both[2],k=both[3].toLowerCase()==="save"?"save":"wardRoll";
        for(const side of ["friendly","enemy"])out.auras.push({name:a.name,kind:"defence",side,kw:null,not:null,range:+both[4],wholly:false,scope:null,mods:{[k]:v},value:null,
          label:(v>0?"+":"\u2212")+Math.abs(v)+" to "+k.replace("wardRoll","ward")+" rolls for "+side+" units (within "+both[4]+"\")"});
        continue;
      }
      // healing: a friendly unit within a range of it, or the manifestation itself
      const phase=/hero/i.test(a.phase||"")?"hero":/movement/i.test(a.phase||"")?"movement":/end of turn/i.test(a.phase||"")?"end":null;
      let h=t.match(/^Declare: Pick a (?:visible )?friendly unit (?:wholly )?within (\d+)" of this unit to be the target\.\s*Effect: Heal \((\d+|D3|D6)\) the target\.?$/i);
      if(h&&phase){out.heals.push({name:a.name,phase,range:+h[1],amount:h[2].toUpperCase(),self:false});continue;}
      h=t.match(/^Effect: Heal \((\d+|D3|D6)\) this unit\.?$/i);
      if(h&&phase){out.heals.push({name:a.name,phase,amount:h[1].toUpperCase(),self:true});continue;}
      if(/Declare:/i.test(t)){out.other.push(a.name);continue;}
      const E=M.readEffect(t),auras=E.clauses.filter(c=>["attack","defence","control","charge"].includes(c.kind)&&c.range&&
        ["enemy","friendly"].includes(c.who?.ref)&&!c.cond?.length&&!c.rollAt&&!c.dur);
      if(auras.length&&!E.unread.length&&auras.length===E.clauses.length){
        for(const c of auras)out.auras.push({name:a.name,kind:c.kind,side:c.who.ref,kw:c.who.kw||null,not:c.who.not||null,range:c.range,wholly:!!c.wholly,
          scope:c.scope||null,mods:c.mods?{...c.mods}:null,value:c.value??null,label:M.clauseText(c)});
      }else out.other.push(a.name);
    }
    // a manifestation with weapons and a Health characteristic fights as a unit would (7.0)
    out.fights=out.weapons>0&&out.health>0&&out.move!=null;
    // healing itself only matters for one that can be damaged (a manifestation that fights)
    out.usable=out.auras.length+out.pulses.filter(p=>!p.combat||out.fights).length>0||out.fights||out.heals.some(x=>!x.self)||out.hops.some(h=>h.dmg)||!!out.bridge||!!out.noSetup;
    // where it wants to stand: near enemy units (damage, enemy debuffs), on a marker (control) or by its own army
    out.aim=out.bridge?"bridge":out.pulses.length||out.hops.some(h=>h.dmg)||out.auras.some(x=>x.side==="enemy"&&x.kind==="attack")?"enemy":
      out.heals.some(x=>!x.self)?"friendly":out.fights?"enemy":out.auras.some(x=>x.kind==="control")?"marker":out.auras.some(x=>x.side==="friendly")||out.heals.some(x=>!x.self)?"friendly":"enemy";
    out.reach=Math.max(0,...(out.bridge?[out.bridge.from]:[]),...out.hops.filter(h=>h.dmg).map(h=>h.dmg.range),...out.auras.map(x=>x.range),...out.pulses.filter(x=>x.range).map(x=>x.range),...out.heals.filter(x=>!x.self).map(x=>x.range));
    return out;
  }
  /* A set-up point for a summoned manifestation on a 1" grid: wholly within the spell's range of the caster (its
   * centre at least 1" inside), visible to it, clear of solid terrain, more than the stated distance from every
   * enemy unit (and outside 3" of them anyway), more than 1" from every unit, then the best point for its aim. */
  // o.taken: parts already set up; o.layout {rule any|each|exact|touch, gap}: where the next part may go;
  // o.free: no caster range or visibility (the later parts of a manifestation whose first part alone is set up by range)
  function place(o){
    const {caster,range,away,enemies,friends,markers,graph,aim,reach,side,friendFits}=o,taken=o.taken||[],lay=o.layout;
    const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    const fitsLayout=p=>!taken.length||taken.every(q=>d(p,q)>=1-1e-8)&&(lay.rule==="any"?taken.some(q=>d(p,q)<=lay.gap+1e-8):
      lay.rule==="exact"?taken.every(q=>Math.abs(d(p,q)-lay.gap)<=.5+1e-8):taken.every(q=>d(p,q)<=lay.gap+1e-8));
    let best=null;
    const box=taken.length&&o.free?{x0:taken[0][0]-lay.gap-1,x1:taken[0][0]+lay.gap+1,y0:taken[0][1]-lay.gap-1,y1:taken[0][1]+lay.gap+1}:
      {x0:caster[0]-range,x1:caster[0]+range,y0:caster[1]-range,y1:caster[1]+range};
    for(let x=Math.ceil(box.x0);x<=box.x1;x++)for(let y=Math.ceil(box.y0);y<=box.y1;y++){
      const p=[x,y];
      if(!(taken.length&&o.free)&&(d(p,caster)>range-1+1e-8||!graph.visible(caster,p))||!graph.valid(p)||!fitsLayout(p))continue;
      if(enemies.some(e=>d(p,e.pos)<=(o.minEnemy!=null?o.minEnemy:Math.max(away||0,3))+1e-8)||[...enemies,...friends].some(u=>d(p,u.pos)<=1+1e-8))continue;
      let score;
      if(aim==="marker"){
        const goal=markers.filter(m=>m.owner!==side).sort((a,b)=>(b.owner!=="neutral")-(a.owner!=="neutral")||d(p,a.pos)-d(p,b.pos))[0];
        score=goal?d(p,goal.pos):enemies.length?Math.min(...enemies.map(e=>d(p,e.pos))):0;
      }else if(aim==="friendly")score=-friends.filter(u=>(!friendFits||friendFits(u))&&d(p,u.pos)<=reach+1e-8).length*100+d(p,caster);
      else score=enemies.length?Math.min(...enemies.map(e=>d(p,e.pos))):d(p,caster);
      if(!best||score<best.score-1e-9)best={pos:p,score};
    }
    return best&&best.pos;
  }
  /* M9: every part of a manifestation, first to last, each by place() with the layout the SUMMON spell states;
   * null when a part has no legal spot. */
  function placeAll(o){
    const n=o.parts||1,out=[];
    // a teleport ("bridge"): the first part by its own army, the others toward a marker it does not hold
    for(let i=0;i<n;i++){const p=place({...o,taken:out,free:i>0&&o.firstOnly,aim:o.aim==="bridge"?(i===0?"friendly":"marker"):o.aim});if(!p)return null;out.push(p);}
    return out;
  }
  // distance from a point to the closest part of a manifestation ({pos, parts?})
  const dist=(m,p)=>Math.min(...(m.parts&&m.parts.length?m.parts:[m.pos]).map(q=>Math.hypot(q[0]-p[0],q[1]-p[1])));
  /* Weapons of a manifestation whose parts are each armed: Attacks summed over the parts (one profile, the same total). */
  function armParts(unit,n){
    if(n<2)return unit;
    return {...unit,weapons:(unit.weapons||[]).map(w=>({...w,A:Array(n).fill(String(w.A||"1").replace(/\s+/g,"")).join("+")}))};
  }
  /* Aura entries for one attack, in the shape aos_play.attackCompute reads from opts.magic: modifiers from the
   * manifestations on the board that reach the attacker (role "attack") or the unit attacked (role "defence").
   * mans: [{side, pos, man}], fits(unit, kw, not): keyword test, att/def: replay tokens with side and pos. */
  function auraEntries(mans,att,def,fits){
    const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),out=[];
    for(const m of mans)for(const a of m.man.auras){
      if(a.kind==="control"||a.kind==="charge")continue;
      const subject=a.kind==="attack"?att:def,own=subject.side===m.side;
      // manifestations are not affected by friendly abilities (7.0)
      if(own&&subject.manifestation)continue;
      if((a.side==="friendly")!==own||dist(m,subject.pos)>a.range+1e-8||!fits(subject,a.kw,a.not))continue;
      out.push({name:m.man.name+" ("+a.name+")",label:a.label,role:a.kind,mods:{...a.mods},scope:a.scope,friendly:own,manifestation:m.id});
    }
    return out;
  }
  /* The control-score change on a unit from manifestations within range (enemy manifestations lowering it,
   * friendly ones raising it). */
  function controlChange(mans,u,fits){
    const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);let v=0;const from=[];
    for(const m of mans)for(const a of m.man.auras){
      if(a.kind!=="control"||(a.side==="friendly")!==(u.side===m.side)||dist(m,u.pos)>a.range+1e-8||!fits(u,a.kw,a.not))continue;
      v+=a.value;from.push(m.man.name);
    }
    return {value:v,from};
  }
  function describe(r){
    const bits=[...(r.fights?["attacks with its weapons ("+r.unit.weapons.map(w=>w.name).join(", ")+")"]:[]),...r.auras.map(a=>a.label),...r.pulses.filter(p=>p.combat).map(p=>"end of turn: "+p.amount+" mortal damage on an enemy unit in combat with it"),...r.pulses.filter(p=>p.perPart).map(p=>"hero phase: one enemy unit within "+p.range+"\" of each part, a D3 each, on a "+p.need+"+ mortal damage equal to the roll"),
      ...r.hops.map(h=>"movement phase: one part set up again within "+h.gap+"\" of the other"+(h.away?", more than "+h.away+"\" from enemy units":"")+(h.dmg?", then a D3 for each enemy unit within "+h.dmg.range+"\" of it, on a "+h.dmg.need+"+ mortal damage equal to the roll"+(h.stomp?" and 1 fewer charge dice for that unit until your next turn":""):"")),
      ...(r.bridge?["movement phase: a friendly unit wholly within "+r.bridge.from+"\" of one part is set up again wholly within "+r.bridge.to+"\" of the other, more than "+r.bridge.away+"\" from enemy units"]:[]),
      ...(r.noSetup?["enemy units cannot be set up within "+r.noSetup.range+"\" of either part"]:[]),
      ...r.pulses.filter(p=>!p.combat&&!p.perPart).map(p=>(p.when==="new"?"when summoned: ":p.when==="old"?"from the next hero phase: ":"")+
      (p.sides===3?"a D3":"a dice")+" for each enemy unit within "+p.range+"\", on a "+p.need+"+ "+(p.amount==="ROLL"?"mortal damage equal to the roll":p.amount+" mortal damage")),
      ...r.heals.map(x=>"Heal ("+x.amount+") "+(x.self?"itself":"a friendly unit within "+x.range+"\"")+" ("+{hero:"hero phase",movement:"movement phase",end:"end of turn"}[x.phase]+")")];
    return bits.join("; ");
  }
  const RULES="Manifestations (core rules 7.0 and 7.2): summoned with the SUMMON spell or prayer of their lore and set up as that spell says; they are not units, so they never count towards objective control (control scores belong to units); Banish Manifestation is used instead of a spell or prayer on a manifestation within 30\" that was not summoned this turn, 2D6 plus 1 for each enemy manifestation after the first, removed on its banishment value or more.";
  const api={summonOf,warscroll,read,place,placeAll,dist,armParts,auraEntries,controlChange,describe,isMan,RULES};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHManifest=api;
})(typeof globalThis!=="undefined"?globalThis:this);
