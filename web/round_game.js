/* A reproducible practice game on the existing deployment cards. One position
 * per attached group. Each turn mutates private live state and publishes a
 * separate snapshot. No forecast, outcome, assistant or personal history input. */
(function(root){
  "use strict";
  const lib=(name,path)=>root[name]||(typeof module!=="undefined"&&module.exports&&require(path));
  const sides=["own","enemy"],other=k=>k==="own"?"enemy":"own";
  const pointDistance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const need=(v,s)=>{if(!v)throw Error(s);};
  const places=n=>Number(n.toFixed(2));
  const copy=p=>p?.slice()||null;
  const on=u=>u.pos&&u.models>0;
  const inReserve=u=>[u.deploy,...u.members.map(m=>m.deploy?.kind)].find(x=>x==="reserves"||x==="embarked");
  // A draw belongs to a particular turn, actor and action. Removing a unit
  // cannot shift all subsequent random numbers in the paired run.
  function draw(...key){
    let x=2166136261;
    for(const c of JSON.stringify(key))x=Math.imul(x^c.charCodeAt(0),16777619);
    x=Math.imul(x^(x>>>16),0x7feb352d);
    x=Math.imul(x^(x>>>15),0x846ca68b);
    return ((x^(x>>>16))>>>0)/4294967296;
  }
  // ocOf(u): a unit's control score when something changes it (AoS manifestations); defaults to its OC.
  function capture(markers,units,aos,ocOf=null){
    for(const m of markers){
      const here=units.filter(u=>on(u)&&pointDistance(u.pos,m.pos)<=3+1e-8);
      for(const k of sides){
        const team=here.filter(u=>u.side===k);
        m[k+"OC"]=team.some(u=>u.oc==null)?null:team.reduce((v,u)=>v+(ocOf?ocOf(u):u.oc),0);
      }
      m.owner=m.ownOC==null||m.enemyOC==null?"unknown":m.ownOC===m.enemyOC?
        aos?m.owner:"neutral":m.ownOC>m.enemyOC?"own":"enemy";
    }
  }
  // Clip a normal move at the first opposing screen, including one crossed
  // partway through a long leg. For a charge ignore only the declared target.
  function travel(path,budget,blockers,radius){
    const pts=[copy(path.points[0])];
    let used=0,blocker=null;
    for(const b of path.points.slice(1)){
      const a=pts.at(-1),len=pointDistance(a,b);
      if(len<1e-8)continue;
      const dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len;
      let step=Math.min(budget-used,len);
      for(const u of blockers){
        const x=u.pos[0]-a[0],y=u.pos[1]-a[1],along=x*dx+y*dy;
        const square=radius*radius-(x*dy-y*dx)**2;
        if(square<0||along<0)continue;
        const entry=Math.max(0,along-Math.sqrt(square));
        if(entry<=step){step=Math.max(0,entry-.01);blocker=u.id;}
      }
      if(step>0)pts.push(step===len?copy(b):[a[0]+step*dx,a[1]+step*dy]);
      used+=step;
      if(blocker||budget-used<=1e-8)break;
    }
    return {points:pts,distance:used,blocker};
  }
  function create(o,cfg={},which="before"){
    const B=lib("WHBattlefield","./battlefield.js"),E=lib("WHBattleExchange","./battle_exchange.js");
    const setup=lib("WHRoundSetup","./round_setup.js"),paths=lib("WHFieldPaths","./field_paths.js");
    const scoring=lib("WHRoundScore","./round_score.js");
    need(!o.benchmark&&!o.setup?.benchmark,"Practice is unavailable in benchmark mode.");
    need(["40k","aos"].includes(o.game)&&["A","B"].includes(o.side)&&["before","after"].includes(which)&&o[which],"Check the game, army and build.");
    const aos=o.game==="aos",first=cfg.first||o.first,seed=cfg.seed??1;
    need(sides.includes(first),"Choose who goes first for this exercise.");
    // AoS priority: round 1 uses first; rounds 2-5 may name the side that
    // takes the first turn (cfg.priority[round]). Unnamed rounds repeat first.
    const priority={};
    if(aos&&cfg.priority)for(const r of [2,3,4,5]){
      const k=cfg.priority[r];
      need(k==null||k===""||sides.includes(k),"Choose who takes the first turn in round "+r+".");
      if(k)priority[r]=k;
    }
    const leadOf=r=>aos&&priority[r]||first;
    need(Number.isSafeInteger(seed)&&seed>=0&&seed<=999999999,"Enter a seed from 0 to 999999999.");
    const board=setup.board(o.game,cfg.layout,o.side,o.boardDeps),terrain=cfg.terrain??setup.preset(board);
    need(Array.isArray(terrain)&&terrain.length<=12,"Use up to 12 solid rectangles.");
    const graph=paths.prepare({...board,terrain,clearance:.25});
    need(board.markers.every(m=>graph.valid(m.pos)),"Leave each marker clear of solid terrain and the quarter-inch route margin.");
    const markers=board.markers.map(m=>({...m,owner:"neutral",previous:"neutral"}));
    const reach=aos?3:board.er,contact=board.er;
    const teams=B.roster(o),rules={own:o[which],enemy:o.enemy};
    const pieces=new Map(),listed=new Map(),layouts=[],units=[],checks=new Set(),frames=[],order={...cfg.order};
    const commandRules=lib("WHRoundCommand","./round_command.js");
    const transport=lib("WHRoundTransport","./round_transport.js");
    const response=lib("WHRoundResponse","./round_response.js");
    const cp={own:0,enemy:0},braveryUsed={own:false,enemy:false};
    // AoS core commands in the replay (General's Handbook 2026-27, our summary in aos_commands.js):
    // 4 CP each round plus 1 for the underdog (fewer VP), unspent CP lost; each command once per army per phase.
    // Spent greedily: Forward to Victory on a failed charge, then Power Through at the end of the turn.
    const aosCommands=aos&&cfg.commands!==false,usedCommand=new Set();
    // M13: AoS run moves (cfg.runs:false = the replay before 2026-12-20); 40K Advance moves by the same rule since 2026-12-22
    const runsOn=cfg.runs!==false;
    // N5: battle tactics (aos_tactics.js) for the cards each army names (o.cards {own,enemy}); cfg.tactics:false or no
    // cards leaves the replay as before (battle tactics unresolved in the scoring).
    const tacticsLib=aos&&cfg.tactics!==false?lib("WHAoSTactics","./aos_tactics.js"):null;
    const cardsOf={own:[],enemy:[]};
    if(tacticsLib)for(const k of sides)cardsOf[k]=(o.cards?.[k]||[]).filter(n=>o.deck?.battle_tactics?.[n]).slice(0,2).map(n=>({name:n,...o.deck.battle_tactics[n],done:0}));
    const tacticsOn=!!tacticsLib&&(cardsOf.own.length+cardsOf.enemy.length)>0,tacticTurn={own:null,enemy:null};
    if(tacticsOn)checks.add(tacticsLib.POLICY+" Cards: you "+(cardsOf.own.map(c=>c.name).join(" + ")||"none")+"; opponent "+(cardsOf.enemy.map(c=>c.name).join(" + ")||"none")+". The 11-VP limit on seizing the initiative is not checked (the priority you set is used).");
    // Auxiliary units come from the list's "Auxiliary Units" header (listparse regiment "aux").
    const aux={own:0,enemy:0};
    if(aosCommands)checks.add("AoS commands are spent automatically by fixed rules: Rally, Redeploy, Covering Fire, Counter-charge, Forward to Victory, All-out Attack, All-out Defence and Power Through"+
      (cfg.spells===true?", and Magical Intervention (1 CP in the enemy hero phase: one WIZARD or PRIEST casts, chants or banishes at \u22121 to the casting or chanting roll, when its best attempt has at least a 40% chance at \u22121 or an enemy manifestation can be banished)"+(runsOn?", and At the Double (1 CP) on a run that needs a 4 or more.":". At the Double (run moves are off) is not played."):
        (runsOn?", and At the Double (1 CP) on a run that needs a 4 or more. Magical Intervention (the replay casts no spells unless spells are switched on) is not played.":". At the Double (run moves are off) and Magical Intervention (the replay casts no spells unless spells are switched on) are not played.")));
    if(runsOn&&!aos)checks.add("Advance moves (Move + D6; no charge that turn): a group without ranged weapons Advances when its normal move leaves it short of control range of a marker its army does not hold, Move + 6 would reach it, and no enemy unit is within 12\u2033 after a normal move. Units with ranged weapons never Advance here, and abilities that let a unit charge after Advancing are not applied. Fixed rule, not a recommendation.");
    if(runsOn&&aos)checks.add("Run moves (AoS core rules: Move + D6, never into combat; a unit that ran cannot shoot or charge that turn): a group without ranged weapons runs when its normal move leaves it short of control range of a marker its army does not hold, Move + 6 would reach it, and no enemy unit is within 12\u2033 after a normal move. Fixed rule, not a recommendation.");
    if(aosCommands)for(const k of sides)aux[k]=(k==="own"?teams[which]:teams.enemy).reduce((n,g)=>n+g.members.filter(m=>m.regiment==="aux").length,0);
    // Optional commands (Rally, Redeploy, Covering Fire, All-out Attack/Defence) are used only while the side
    // keeps at least 1 CP afterwards; Forward to Victory and Power Through may spend the last CP.
    // A unit can be picked for only 1 command per phase (unit given as u).
    // M9 (2026-12-19): cfg.decline [{side, turn, command}] turns down a command the fixed rules would spend in that
    // turn (every attempt that turn); the frame's spent list shows it as declined at 0 CP. Same dice otherwise.
    const decline=Array.isArray(cfg.decline)?cfg.decline:[],declinedLog=new Set();
    const spend=(k,name,phase,price=1,reserve=0,u=null)=>{
      const key=k+"|"+name+"|"+turn+"|"+phase,unitKey=u&&"unit|"+u.id+"|"+turn+"|"+phase;
      if(u?.manifestation)return false;
      if(!aosCommands||cp[k]<price+reserve||usedCommand.has(key)||unitKey&&usedCommand.has(unitKey))return false;
      if(decline.some(d=>d&&d.side===k&&d.command===name&&+d.turn===turn)){
        if(!declinedLog.has(key)){declinedLog.add(key);ledger.push({side:k,command:name,cost:0,phase,declined:true});}
        return false;
      }
      usedCommand.add(key);if(unitKey)usedCommand.add(unitKey);cp[k]-=price;ledger.push({side:k,command:name,cost:price,phase});return true;
    };
    const label=k=>k==="own"?"you":"opponent";
    let ledger=[];
    const canSpend=(k,name,phase,price=1,reserve=0)=>aosCommands&&cp[k]>=price+reserve&&!usedCommand.has(k+"|"+name+"|"+turn+"|"+phase);
    // 40K core stratagems beyond Insane Bravery and Heroic Intervention (2026-12-22; 11th edition summaries in
    // reminders.js CORE_STRATS): Command Re-roll on a failed charge roll, Explosives, Crushing Impact and
    // Counteroffensive. cfg.strats (both sides; cfg.ownStrats overrides yours) turns them on; off = the replay as before.
    // Each stratagem once per phase per army; a Battle-shocked unit can't be picked; the core CP pool pays.
    const stratsOn=k=>!aos&&(k==="own"?(cfg.ownStrats??cfg.strats):cfg.strats)===true,stratUsed=new Set();
    const strat=(k,name,phase,price,u)=>{
      const key=k+"|"+name+"|"+turn+"|"+phase;
      if(!stratsOn(k)||cp[k]<price||stratUsed.has(key)||u&&u.shocked===true)return false;
      stratUsed.add(key);cp[k]-=price;return true;
    };
    if(!aos&&(cfg.strats===true||cfg.ownStrats===true))checks.add("Core stratagems are spent by fixed rules: Command Re-roll on a failed charge roll that needed 9 or less, Explosives (the first eligible unit, at a visible enemy within 8″, on a marker first), Crushing Impact after a MONSTER or VEHICLE charge, and Counteroffensive (2 CP) when the enemy still has a charger to fight. Rapid Ingress is spent only while the side keeps 1 CP, Fire Overwatch and Smokescreen only while it keeps 2: Overwatch snap shoots (unmodified 6s hit) at an enemy that moved or arrived within 24″, on a marker first; Rapid Ingress brings one waiting reserve in rounds 2-3 when reserve arrivals are on; Smokescreen covers the SMOKE unit only, not units behind it. Epic Challenge is spent when a CHARACTER's melee weapons (with any other Precision weapons in the unit) have at least a 1 in 4 chance to destroy the CHARACTER in the target.");
    if(!aos&&cfg.precision!==false)checks.add("Precision attacks always go to a CHARACTER in an attached unit first, with every CHARACTER assumed visible. At the table the attacker may choose the bodyguard instead.");
    const ingress=!aos&&cfg.ingress===true;
    // AoS (2026-12-19): declared reserves arrive with the set-up ability their warscroll or battle traits give
    // them (aos_reserves.js), in the owner's movement phase from cfg.reserveRound (1-3, default 2).
    const aosArrive=aos&&cfg.ingress===true,reserveRound=cfg.reserveRound??2;
    const reserveRules=aos?lib("WHAoSReserves","./aos_reserves.js"):null;
    // AoS charge rules (2026-12-22): a third charge dice, bonuses on arrival abilities, auras that start once their
    // bearer has charged, and charges that can start beyond 12" when the roll could cover it. cfg.chargeRules:false is
    // the replay before.
    const chargeRules=aos&&cfg.chargeRules!==false;
    if(aosArrive){
      need([1,2,3].includes(reserveRound),"Choose round 1, 2 or 3 for reserve arrivals.");
      checks.add(reserveRules.CORE+" Arrival rounds are a practice choice (from round "+reserveRound+");"+
        (chargeRules?" an arrival ability's own bonus to charge rolls lasts for that turn.":" charge bonuses on arrival abilities are not applied."));
    }
    const leader=(a,b)=>a.id.localeCompare(b.id,"en",{numeric:true});
    // AoS spells and prayers (2026-12-19, opt-in cfg.spells). In the active army's hero phase each WIZARD attempts one
    // spell and each PRIEST one prayer the army knows (warscrolls plus the lores named in its list, aos_magic.known)
    // that has a casting or chanting value in the data and a target the replay can pick. Damage: mortal damage the
    // effect reader can roll. Modifiers: hit, wound, save, Rend, Attacks, Damage, ward and similar clauses on the
    // target or the caster "for the rest of the turn" or "until the start of your next turn", applied to the attacks
    // they change. Core magic rules as summarised in aos_magic.js: a spell needs 2D6 >= its casting value, two
    // unmodified 1s miscast (fails, D3 mortal damage to the caster), one enemy WIZARD within 30" may unbind by beating
    // the casting roll; a prayer is chanted on D6, an unmodified 1 fails and loses D3 ritual points, otherwise the roll
    // plus banked ritual points answers it at the chanting value (points reset) or the roll is banked.
    // Replay policies, stated in the checks: attempts per phase = power level (Magic 1.1; 1 when the data lacks it), each
    // spell or prayer once per army per turn, damage before modifiers, each enemy WIZARD unbinds at most once per hero
    // phase, conditional clauses and other effects not applied.
    const spellsOn=aos&&cfg.spells===true,magic=spellsOn?lib("WHMagic","./aos_magic.js"):null,spellBook={own:[],enemy:[]};
    // Manifestations (2026-12-19, with cfg.spells; cfg.manifestations:false leaves them out). Summoned by the SUMMON
    // spells and prayers of the lores named in the list, read by aos_manifest.js; see the checks for the policies.
    const mansOn=spellsOn&&cfg.manifestations!==false,manRules=mansOn?lib("WHManifest","./aos_manifest.js"):null,mans=[];
    let manCount=0;
    const DUR=/^(for the rest of the turn|until the start of your next turn)/i;
    if(spellsOn){
      for(const k of sides){
        // cfg.lores {own|enemy: {"Spell Lore": group, ...}} replaces the lore named in the list (lore comparisons, M4)
        const r=rules[k],pickLores={...magic.loresInList(r.rules,r.list||"")},have=magic.loresOf(r.rules);
        for(const [kind,g] of Object.entries(cfg.lores?.[k]||{})){need((have[kind]||[]).includes(g),"Choose a "+kind.toLowerCase()+" this army can take.");pickLores[kind]=g;}
        if(k==="own"&&cfg.ownMagic===false){checks.add("You · magic switched off for this replay: no spells, prayers, summons, banishing or Magical Intervention.");continue;}
        const K=magic.known(r.rules,r.match,pickLores,null);
        let skipped=0;const summons=[],unsummoned=[];
        for(const sp0 of K.spells){
          if(sp0.summon&&mansOn&&["spell","prayer"].includes(sp0.kind)){
            const how=manRules.summonOf(sp0.text),ws=how&&manRules.warscroll(how.name,r.rules),man=ws&&manRules.read(ws);
            if(sp0.cv!=null&&man&&man.usable&&man.banish!=null){spellBook[k].push({...sp0,summoning:how,man});summons.push(man.name+" ("+sp0.cv+"): "+manRules.describe(man)+
              (man.other.length?"; not played: "+man.other.join(", "):"")+(man.move?"; moves "+man.move+"\u2033":man.move===0?"; does not move":"; its Move is not read, so it stays put"));}
            else unsummoned.push(how?.name||sp0.name);
            continue;
          }
          if(!["spell","prayer"].includes(sp0.kind)||sp0.summon)continue;
          const sp={...sp0};
          // "pick the closest visible enemy unit to them ... to be the target": any range, the closest one.
          if(!sp.target&&/pick the closest visible enemy unit to (?:them|this unit)/i.test(sp.text))sp.target={side:"enemy",range:Infinity,closest:true,kw:null,not:null};
          const ranged=sp.target&&(Number.isFinite(sp.target.range)||sp.target.closest);
          const rolls=sp.clauses.filter(c=>(c.kind==="mortal"||c.kind==="mortalDice")&&(c.who?.ref??"target")==="target");
          const rollsOk=rolls.length&&sp.target?.side==="enemy"&&rolls.every(c=>!c.rollAt&&!c.cond?.length&&(c.kind==="mortal"||Number.isFinite(+c.count)||c.count==="models")&&
            (c.amount==="ROLL"||/^(\d+|D3|D6)$/.test(String(c.amount))));
          const effects=sp.clauses.filter(c=>(c.kind==="attack"||c.kind==="defence"||c.kind==="order"||c.kind==="charge"||chargeRules&&c.kind==="chargeDice"||c.kind==="power")&&["target","self"].includes(c.who?.ref??"target")&&
            !c.cond?.length&&!c.rollAt&&!c.range&&DUR.test(c.dur||"")&&(c.who?.ref==="self"||ranged&&["enemy","friendly"].includes(sp.target?.side)));
          // M6: Heal (X) on the spell's friendly target or the caster (core 21.0: remove that many damage points)
          const heals=sp.clauses.filter(c=>c.kind==="heal"&&["target","self"].includes(c.who?.ref??"target")&&!c.cond?.length&&!c.rollAt&&/^(\d+|D3|D6)$/.test(String(c.amount))&&
            (c.who?.ref==="self"||ranged&&sp.target?.side==="friendly"));
          const ok=sp.cv!=null&&(rollsOk?ranged:effects.length+heals.length>0);
          if(ok)spellBook[k].push({...sp,rolls:rollsOk?rolls:[],effects,heals,damage:!!rollsOk,
            other:sp.clauses.length>(rollsOk?rolls.length:0)+effects.length+heals.length||sp.unread.length>0});
          else skipped++;
        }
        checks.add((k==="own"?"You":"Opponent")+" · spells and prayers in the replay: "+(spellBook[k].map(x=>x.name+" ("+x.cv+")").join(", ")||"none")+
          (skipped?". "+skipped+" other"+(skipped===1?" is":"s are")+" not used: no casting or chanting value in the data, no target the replay can pick, or no effect it can apply.":"."));
        if(mansOn&&(summons.length||unsummoned.length))checks.add((k==="own"?"You":"Opponent")+" · manifestations in the replay: "+(summons.join(". ")||"none")+
          (unsummoned.length?". Not summoned (no effect the replay can apply, or the warscroll is not in the data): "+unsummoned.join(", "):"")+".");
      }
      if(mansOn)checks.add(manRules.RULES+" Replay policies: a WIZARD or PRIEST banishes first when an enemy manifestation is in range, then summons a manifestation that is not on the battlefield before casting other spells; a manifestation is set up on a 1\u2033 grid, moves up to its Move toward the enemy units, marker or friendly units its effects need (not in the turn it is set up), and stays until banished or destroyed ("+(cfg.severed===false?"what-if: it stays when its caster is destroyed, against Severed Connection (Magic 7.1)":"or until the unit that summoned it is destroyed, Severed Connection, Magic 7.1")+"). One with weapons and a Move acts as a group: it charges, shoots and fights, can be attacked and destroyed (not counted as a destroyed unit), has no control, is never picked for commands or friendly spells, and friendly army effects do not change its attacks. Distances are measured from group positions. A control-score reduction does not take a unit below 0. Effects applied: weapons, hit, wound and save modifiers and control-score changes within a range, and hero-phase mortal damage in the owner\u2019s hero phase; other abilities are not played. M9: a manifestation with several parts is set up part by part by the spacing its SUMMON spell states (\u201cexactly\u201d within half an inch on the 1\u2033 grid; \u201ctouching\u201d read as within 2\u2033), ranges are measured to its closest part, its parts move together, and one whose parts are each armed attacks with all of them from its first part\u2019s position. Part moves (\u201cset it up again within N\u2033 of the other part\u201d): the part farther from the enemy goes to the spot closest to an enemy unit, then rolls for each enemy unit near it when the ability says so; a keyword that takes 1 charge dice away is applied until its owner\u2019s next turn. Teleports: before moving, the unit whose route to a marker its army does not hold gets shorter by more than its Move is set up by the other part and makes no normal move that phase. Set-up bans stop the other army\u2019s reserves and teleports being set up within range of any part.");
      checks.add("Spells and prayers: each WIZARD or PRIEST makes as many attempts per phase as its power level (Magic 1.1)"+", read from the rules data"+(sides.some(k=>(rules[k].rules?.units||[]).some(u=>u.params))?"":" (this rules bundle has no power levels, so 1 each)")+"; each spell or prayer once per army per turn, damage before modifiers, each enemy WIZARD unbinds up to its power level per hero phase (4.0); spells and prayers that add to or subtract from a power level (to a minimum of 0) change those counts while they last, and go on a WIZARD or PRIEST; conditional clauses and other effects are not applied."+(mansOn?"":" Manifestations are not summoned."));
    }
    const goals=new Map(markers.map(m=>[m.id,m]));
    for(const k of sides){
      const army=k==="own"?o.side:o.side==="A"?"B":"A",byName=new Map();
      const list=k==="own"?teams[which]:teams.enemy;
      if(rules[k].match.missed?.length)checks.add(army+" · "+rules[k].match.missed.length+" unmatched list lines excluded.");
      if(rules[k].match.found?.length>list.reduce((n,u)=>n+u.members.length,0))checks.add(army+" · fixed terrain and non-mobile entries excluded.");
      for(const [i,g] of list.entries()){
        const id=army+(i+1),wounds=E.health(g),waiting=inReserve(g);
        const count=1+(byName.get(g.name)||0);byName.set(g.name,count);
        const token={id,side:k,name:g.name,key:[army,g.name,count],models:g.models,oc:g.oc,move:g.move,
          shocked:false,rapid:false,melee:g.melee,ranged:g.ranged,range:g.maxRange,points:g.points??0,wounds,max:wounds,pos:null,goal:null};
        pieces.set(id,g);listed.set(id,g);
        if(aos){
          const M=lib("WHMagic","./aos_magic.js"),po=[];
          for(const a of (g.members||[]).flatMap(e=>e.unit?.abilities||[])){
            if(/Declare:/i.test(a.text||"")||!/STRIKE-(FIRST|LAST)/.test(a.text||""))continue;
            for(const c of M.readEffect(a.text).clauses)if(c.kind==="order"&&c.who?.ref==="self"&&!c.cond?.length&&!c.dur)po.push(c.order);
          }
          if(po.length)token.passiveOrder=po;
          // M7: charge-roll auras ("Add 1 to charge rolls for friendly X units while they are wholly within 12" of this unit")
          const ca=[];
          for(const a of (g.members||[]).flatMap(e=>e.unit?.abilities||[])){
            if(/Declare:/i.test(a.text||"")||!/charge rolls/i.test(a.text||""))continue;
            for(const c of M.readEffect(a.text).clauses)if(c.kind==="charge"&&c.range&&["friendly","enemy"].includes(c.who?.ref)&&!c.cond?.length&&!c.dur)
              ca.push({name:a.name,side:c.who.ref,kw:c.who.kw||null,range:c.range,value:c.value});
          }
          // The bearer's own third dice, its aura that gives one, and auras that need the bearer to have charged this turn.
          if(chargeRules)for(const a of (g.members||[]).flatMap(e=>e.unit?.abilities||[])){
            if(/Declare:/i.test(a.text||"")||!/charge rolls/i.test(a.text||""))continue;
            const yours=/your charge phase/i.test(a.more?.condition||"");
            for(const c of M.readEffect(a.text).clauses){
              const passing=!c.dur||/this turn|rest of the (?:turn|phase)/i.test(c.dur),after=(c.cond||[]).length===1&&/^If this unit charged this turn$/i.test(c.cond[0]);
              if(!passing||(c.cond||[]).length&&!after)continue;
              if(c.kind==="chargeDice"&&c.who.ref==="self"&&!after&&!c.range)token.chargeDie={name:a.name,once:/once per turn \(army\)/i.test(a.more?.condition||""),yours};
              else if(c.kind==="chargeDice"&&["friendly","enemy"].includes(c.who.ref)&&c.range&&!after)
                (token.chargeDiceAuras||=[]).push({name:a.name,side:c.who.ref,kw:c.who.kw||null,range:c.range,value:c.value,yours});
              else if(c.kind==="charge"&&after&&c.range&&["friendly","enemy"].includes(c.who?.ref))ca.push({name:a.name,side:c.who.ref,kw:c.who.kw||null,range:c.range,value:c.value,after:true});
            }
          }
          if(ca.length)token.chargeAuras=ca;
          // Battle Damaged (2026-12-22): a single-model unit's weapon uses a lower Attacks characteristic while it has
          // N or more damage points (and a Control characteristic, if the table sets one). On unless cfg.battleDamaged is false.
          if(cfg.battleDamaged!==false&&g.models===1&&(g.members||[]).length===1){
            const bd=[];
            for(const a of g.members[0].unit?.abilities||[])if(/damage points/i.test(a.text||"")&&!/Declare:/i.test(a.text||""))
              for(const c of M.readEffect(a.text).clauses)if(c.kind==="battleDamaged"&&!c.cond?.length)bd.push({name:a.name,weapon:c.weapon,attacks:c.attacks,at:c.damagedAt,control:c.control});
            const dp=[];
            for(const a of g.members[0].unit?.abilities||[])if(/damage points/i.test(a.text||"")&&!/Declare:/i.test(a.text||""))
              for(const c of M.readEffect(a.text).clauses)if(c.kind==="damagedPower"&&!c.cond?.length)dp.push({at:c.damagedAt,value:c.value});
            if(dp.length){token.damagedPower=dp;checks.add("Battle Damaged: "+g.name+"'s power level changes by "+dp.map(d=>d.value+" from "+d.at+" damage points").join(", ")+" (fewer spells, prayers and unbinds).");}
            if(bd.length){token.battleDamaged=bd;checks.add("Battle Damaged tables are applied to single-model units ("+bd.map(b=>b.weapon+" Attacks "+b.attacks+" from "+b.at+" damage points").join("; ")+" on "+g.name+"). A Control characteristic in the same table replaces the unit's from that point.");}
          }
        }
        if(!wounds||g.models>50||!Number.isFinite(g.move)||g.move<0){
          token.excluded="Check movement, defensive allocation or group size";
        }else if(waiting){
          token.waiting=waiting;
          if(waiting==="reserves"&&aosArrive){
            const a=reserveRules.arrival(g.members[0]?.unit,rules[k].rules?.faction_rules||[],rules[k].names||null);
            if(a.status==="read")token.arrival={name:a.name,source:a.source,shape:a.shape,chargeBonus:a.chargeBonus,
              reserve:a.reserve.name,deploy:a.reserve.deploy,keeps:a.reserve.keepsPastRound3,limit:a.reserve.limit};
            else token.excluded="In reserve · "+a.reason;
          }else if(waiting!=="reserves"||!ingress)token.excluded=waiting==="reserves"?"In reserve":"Embarked";
        }
        if(g.oc==null)checks.add(id+" · control unresolved.");
        units.push(token);
      }
      need(units.some(u=>u.side===k&&!u.excluded&&!u.waiting),"Army "+army+" needs an active group with a known movement and wound profile.");
    }
    let ride=null;
    if(!aos&&cfg.ride){
      const {carrier,passenger,mode,round:when}=cfg.ride;
      const lookup=id=>units.find(u=>u.id===(which==="after"?lib("WHRoundOptions","./round_options.js").remap(teams,o.side,id):id));
      const vehicle=lookup(carrier),group=lookup(passenger);
      need(vehicle&&group,"Choose a carrier and passenger present in each build.");
      need(["rapid","tactical"].includes(mode)&&Number.isInteger(when)&&when>=1&&when<=5,"Check disembark timing.");
      need(!vehicle.waiting&&!vehicle.excluded&&(!group.excluded||group.excluded==="Embarked")&&
        group.waiting!=="reserves","Use an active carrier and a passenger with a complete profile outside reserves.");
      const seats=transport.capacity(pieces.get(vehicle.id),pieces.get(group.id),{faction:rules[vehicle.side].faction});
      need(seats.status==="eligible",seats.reason);
      delete group.excluded;
      group.waiting="embarked";group.carrier=vehicle.id;
      ride={vehicle,group,mode,when,seats};
    }
    for(const u of units)if(u.excluded)checks.add(u.id+" "+u.name+" · "+u.excluded+". Excluded from the exercise.");
    const available=units.filter(u=>!u.excluded);
    need(available.length<=80,"This exercise supports up to 80 active groups.");
    if(order.id){
      need(available.some(u=>u.side==="own"&&u.id===order.id&&!u.waiting),"Choose an active group for the alternate order.");
      need(order.goal==="hold"||goals.has(order.goal),"Choose an order from this layout.");
      need(Number.isInteger(order.round)&&order.round>=1&&order.round<=5,"Choose a round for the order.");
    }
    const deploying=available.filter(u=>!u.waiting);
    const placements=setup.deploy(board,deploying,graph);
    for(const u of deploying){
      const p=placements.find(x=>x.id===u.id);
      need(p&&graph.valid(p.pos)&&goals.has(p.goal),"Deployment failed for "+u.id+".");
      u.pos=copy(p.pos);u.goal=p.goal;
    }
    const live=k=>available.filter(u=>u.side===k&&on(u));
    const phaseNames={command:"Command","own-end":"Turn end","opponent-end":"Opponent’s turn end","battle-end":"Battle end"};
    const vp={own:0,enemy:0},roundVP={own:0,enemy:0},open={own:false,enemy:false};
    let turn=0,round=0,active=null,losses={own:0,enemy:0},events=[],awards=[],moves=[];
    const describe=(kind,u,text,extra={})=>events.push({kind,id:u?.id,text,...extra});
    const position=()=>({markers:markers.map(m=>({...m,pos:copy(m.pos)})),
      units:units.map(u=>({...u,pos:copy(u.pos),key:copy(u.key)})),
      ...(mansOn?{manifestations:liveMans().map(m=>({id:m.id,side:m.side,name:m.name,pos:copy(m.pos),parts:(m.parts||[m.pos]).map(copy),unit:!!m.token,caster:m.caster,summoned:m.summoned,
        banish:m.man.banish,move:m.man.move,effects:manRules.describe(m.man)}))}:{})});
    const shiftParts=(m,to)=>{const dx=to[0]-m.pos[0],dy=to[1]-m.pos[1];if(m.parts)m.parts=m.parts.map(p=>[p[0]+dx,p[1]+dy]);m.pos=copy(to);};
    // Severed Connection (Magic 7.1, 2026-27, read 2026-12-20): "If the unit that summoned a manifestation is
    // destroyed, that manifestation is removed from the battlefield." On by default; cfg.severed:false is the what-if
    // where manifestations stay.
    const severed=mansOn&&cfg.severed!==false;
    const sever=()=>{if(!severed)return;for(const m of mans.filter(m=>!m.gone)){const c=units.find(u=>u.id===m.caster);
      if(c&&!(c.models>0)){m.gone=turn;if(m.token){m.token.pos=null;m.token.removed="Removed in turn "+turn+" (caster destroyed)";}
        describe("spell",{id:m.id},m.name+" is removed from play: its caster "+c.id+" "+c.name+" was destroyed (Severed Connection, Magic 7.1).",{magic:"severed",manifestation:m.id,caster:c.id});}}};
    const liveMans=()=>{sever();return mans.filter(m=>!m.gone).map(m=>{if(m.token&&m.token.pos)shiftParts(m,m.token.pos);return m;});};
    const mDist=(m,p)=>manRules.dist(m,p);
    const fitsU=(u,kw,not)=>!kw&&!not||!!magic?.fitsKw((pieces.get(u.id)?.members||[])[0]?.unit||{keywords:[]},kw,not);
    // A unit's control score with the manifestations' changes, never below 0 (the replay's reading).
    const ocOf=mansOn?u=>{if(u.oc==null)return null;const c=manRules.controlChange(liveMans(),u,fitsU);u.ocCut=c.value||0;return Math.max(0,u.oc+c.value);}:null;
    const captureNow=()=>{for(const u of available)u.ocCut=0;capture(markers,available,aos,ocOf);};
    let command=null;
    function record(){
      const lead=round?leadOf(round):null,double=aos&&round>1&&turn%2===1&&lead!==leadOf(round-1);
      const frame={round,turn,active,priority:aos&&round?{lead,double,chosen:!!priority[round]}:null,events,awards,moves,vp:{...vp},open:{...open},
        ...position(),command,cp:aos&&!aosCommands?null:{...cp},...(aosCommands?{spent:ledger.slice()}:{}),checks:[...checks]};
      frames.push(frame);
      return frame;
    }
    captureNow();
    for(const p of placements)describe("deploy",p,p.reason,{goal:p.goal});
    if(ride){
      const {vehicle,group,mode,when,seats}=ride;
      describe("embark",group,"Aboard "+vehicle.id+" · "+seats.used+"/"+seats.capacity+" spaces. "+
        seats.source+". Plan a "+mode+" exit in round "+when+".",{carrier:vehicle.id,used:seats.used,capacity:seats.capacity});
    }
    for(const u of available.filter(u=>u.waiting==="reserves")){
      if(u.arrival){
        describe("reserve",u,"Wait in reserve ("+u.arrival.reserve+"). Arrives with "+u.arrival.name+" ("+u.arrival.source+"): "+
          reserveRules.describeShape(u.arrival.shape)+", from round "+reserveRound+"."+(u.arrival.limit?" "+u.arrival.limit:""),{ability:u.arrival.name});
        if(u.arrival.limit)checks.add(u.id+" · "+u.arrival.limit);
      }else describe("reserve",u,"Wait off the board for a standard edge arrival in round two or three.");
    }
    record();
    const rangedTo=(u,v)=>pointDistance(u.pos,v.pos);
    const engaged=u=>live(other(u.side)).filter(v=>rangedTo(u,v)<=reach+1e-7&&graph.visible(u.pos,v.pos));
    const closest=(a,f)=>a.slice().sort((x,y)=>f(x)-f(y)||leader(x,y))[0];
    const cost=(u,m)=>pointDistance(u.pos,m.pos);
    const manual=u=>u.side==="own"&&round===order.round&&u.id===order.id;
    const holding=u=>manual(u)&&order.goal==="hold";
    function shift(u,t,kind,extra=null){
      if(t.distance<1e-8)return;
      u.pos=copy(t.points.at(-1));u.moved=true;
      moves.push({id:u.id,points:t.points,kind,distance:t.distance,...(extra||{})});
    }
    function move(only=null){
      // models can move through manifestations; one with a Move has a combat range like a unit (7.0)
      const opposing=live(other(active)).filter(v=>!v.manifestation||v.move>0),friends=only?[only]:live(active).filter(u=>!u.manifestation&&u.teleported!==turn);
      // Reserve one group on a held marker. Surplus groups may reinforce
      // contested objectives or look for a new scoring opportunity.
      const keepers=new Set();
      for(const m of markers.filter(m=>m.owner===active)){
        const holder=closest(friends.filter(u=>cost(u,m)<=3&&(aos||u.oc>0)),u=>u.points+(u.melee?15:0));
        if(holder)keepers.add(holder.id);
      }
      const assigned=new Map();
      for(const u of friends){
        const requested=manual(u),locked=engaged(u);
        u.orderedHold=holding(u);
        if(locked.length||u.orderedHold||!requested&&keepers.has(u.id)){
          u.hold=true;
          describe("hold",u,u.orderedHold?"Your order keeps this group in place.":
            locked.length?"Engaged with "+locked[0].id+". Hold position.":"Keep a scorer on the marker.",
            requested?{order:u.orderedHold?"followed":"blocked"}:{});
          continue;
        }
        const candidates=markers.filter(m=>!requested||m.id===order.goal).map(m=>{
          const path=graph.route(u.pos,m.pos),d=path?.distance;
          const enemy=m.owner===other(active),taken=m.owner===active;
          const priority=cfg.strategy==="centre"&&active==="own"&&m.kind==="centre"?12:0;
          const value=d-Number(m.id===u.goal)*(round===1?30:6)+(assigned.get(m.id)||0)*5+
            (taken?18:enemy&&u.melee?-4:0)-priority;
          return {m,path,value};
        }).filter(a=>a.path).sort((a,b)=>a.value-b.value);
        if(!candidates.length){
          describe("blocked",u,"Solid terrain leaves no route to the assigned objective.",
            requested?{order:"blocked",goal:order.goal}:{});
          continue;
        }
        const {m,path}=candidates[0];
        let t=travel(path,u.move,opposing,reach),run=null;
        // M13 (AoS): run (Move + D6; core rules: no shooting or charging after it) when a normal move leaves the group
        // short of control range of a marker its army does not hold and Move + 6 would reach it; never for a group with
        // ranged weapons or with an enemy unit within 12" after a normal move (it may charge or shoot instead). At the
        // Double (1 CP, Move + 6, keeping 1 CP) when the roll needed is 4 or more.
        if(runsOn&&!requested&&!u.manifestation&&m.owner!==active&&!t.blocker&&!u.ranged){
          const need=Math.ceil(path.distance-3-t.distance-1e-9),end=t.points.at(-1);
          if(need>=1&&need<=6&&!live(other(active)).some(v=>pointDistance(end,v.pos)<=12+1e-8)){
            const double=need>=4&&spend(active,"At the Double","movement",1,1,u);
            const roll=double?6:1+Math.floor(draw(seed,turn,u.key,"run")*6),t2=travel(path,u.move+roll,opposing,reach);
            run={roll,double,need,reached:path.distance-t2.distance<=3+1e-8};t=t2;u.ran=turn;
          }
        }
        // A failed order must not redirect later targeting or other groups.
        if(requested&&t.distance<1e-8&&path.distance>=1e-8){
          describe("blocked",u,t.blocker?"Screened by "+t.blocker+". No progress toward "+m.id+".":
            "No movement available to approach "+m.id+".",{order:"blocked",goal:m.id,blocker:t.blocker});
          continue;
        }
        u.goal=m.id;assigned.set(m.id,1+(assigned.get(m.id)||0));
        const detour=path.distance-cost(u,m);
        shift(u,t,"move",run?{run:run.roll}:null);
        const why=requested?"Your order":m.owner===other(active)?"Contest their marker":
          m.owner===active?"Reinforce the holder":"Claim an open marker";
        const runText=run?(!aos?" · Advances: Move "+places(u.move)+"″ + D6, rolled "+run.roll+" (needed "+run.need+" to reach control range)":run.double?" · At the Double (1 CP): runs Move "+places(u.move)+"″ + 6″":" · Runs: Move "+places(u.move)+"″ + D6, rolled "+run.roll+" (needed "+run.need+" to reach control range)")+
          (run.reached?", in control range":", short of control range")+"; no "+(aos?"shooting or charging":"charge")+" this turn":"";
        describe("move",u,why+" · "+m.id+" "+m.name+" · "+places(t.distance)+"″ of "+places(path.distance)+"″"+
          (detour>.01?" including a "+places(detour)+"″ detour":"")+runText+(t.blocker?". Screened by "+t.blocker+".":"."),
          {distance:t.distance,route:path.distance,goal:m.id,blocker:t.blocker,...(run?{run:true,runRoll:run.roll,atTheDouble:run.double,runNeed:run.need,reached:run.reached}:{}),...(requested?{order:"followed"}:{})});
      }
    }
    function arrivals(){
      if(aosArrive){
        if(round<reserveRound)return;
        for(const u of available.filter(x=>x.side===active&&x.waiting==="reserves"&&x.arrival)){
          const bans=setupBans(active),entry=reserveRules.place({...board,markers},active,u.arrival.shape,available.filter(on),graph,bans.length?{...o.boardDeps,bans}:o.boardDeps);
          if(!entry){describe("reserve",u,"No clear placement "+reserveRules.describeShape(u.arrival.shape)+". Retry next turn.");continue;}
          u.pos=copy(entry.pos);u.goal=entry.goal;u.waiting=null;u.moved=true;u.arrived=turn;
          describe("arrival",u,u.arrival.name+" ("+u.arrival.source+") · "+entry.reason+" Set up this turn: no normal move, but it may charge."+
            (u.arrival.chargeBonus?chargeRules?" +"+u.arrival.chargeBonus+" to its charge rolls this turn.":" Its +"+u.arrival.chargeBonus+" to charge rolls is not applied here.":""),{goal:u.goal,ability:u.arrival.name,enemyDistance:entry.enemyDistance});
        }
        return;
      }
      if(!ingress||round<2||round>3)return;
      for(const u of available.filter(x=>x.side===active&&x.waiting==="reserves")){
        const entry=setup.ingress({...board,markers},u,available.filter(on),graph,round,o.boardDeps);
        if(!entry){
          if(round===3){
            u.excluded="No sampled reserve placement by round three";
            checks.add(u.id+" · "+u.excluded+". Check other placements or special exceptions at the table.");
          }
          describe("reserve",u,u.excluded||"No clear reserve entry found. Retry next round.");
          continue;
        }
        u.pos=copy(entry.pos);u.goal=entry.goal;u.waiting=null;u.moved=true;
        describe("arrival",u,entry.reason,{goal:u.goal});
      }
    }
    const remainingEntries=u=>{
      const g=pieces.get(u.id);
      return new Set(g.allocation.slice(g.models-u.models).map(s=>s.index));
    };
    function sync(u){
      const g=pieces.get(u.id),left=E.alive(g,u.wounds);
      need(left,"Invalid wounds for "+u.id+".");
      Object.assign(u,left);
      // AoS Battle Damaged: a damage table can set the Control characteristic (single-model units only)
      if(aos&&u.models&&u.battleDamaged)for(const b of u.battleDamaged)if(b.control!=null&&u.max-u.wounds>=b.at)u.oc=b.control;
      if(u.manifestation){u.oc=0;
        if(!u.models){const m=mans.find(x=>x.token===u);if(m&&!m.gone){m.gone=turn;describe("spell",u,m.name+" is destroyed and removed from play (it does not count as a destroyed unit).",{magic:"manifestation",manifestation:m.id,destroyed:true});}}}
      if(aos)return;
      if(u.models&&u.shocked!==false)u.oc=u.shocked?0:null;
      const remaining=remainingEntries(u);
      const weapons=g.weapons.flatMap((member,i)=>remaining.has(i)?member.list:[]);
      u.melee=weapons.some(w=>w.melee);
      u.ranged=weapons.some(w=>!w.melee);
      u.range=Math.max(0,...weapons.filter(w=>!w.melee).map(w=>w.range||0));
      const speed=g.members.flatMap((entry,i)=>remaining.has(i)?entry.unit.models.map(m=>parseInt(m.M)):[]);
      if(speed.length&&speed.every(Number.isFinite))u.move=Math.min(...speed);
    }
    function targetMembers(u){
      const g=pieces.get(u.id),remaining=remainingEntries(u);
      return g.members.filter((_,i)=>remaining.has(i));
    }
    function loneOperative(u){
      if(aos)return false;
      const candidates=targetMembers(u);
      if(candidates.length!==1)return false;
      const member=candidates[0].unit;
      return member.abilities?.some(a=>/^lone operative$/i.test(a.name?.trim()))||
        member.keywords?.some(n=>/^lone operative$/i.test(n));
    }
    const witnessed={},heroesAtStart={own:[],enemy:[]},fugitive={};
    const rolls=(u,key,n=2,faces=6)=>Array.from({length:n},(_,i)=>1+Math.floor(draw(seed,turn,u.key,key,i)*faces));
    const pivotal=u=>u.oc>0&&markers.some(m=>m.owner===u.side&&cost(u,m)<=3+1e-8&&
      m[u.side+"OC"]-u.oc<=m[other(u.side)+"OC"]);
    // Before rolling: the exact chance Reanimation returns a model, with and
    // without a Reanimator beam, and the chance it wins back a marker this
    // group is contesting before the end-of-Command-phase scoring check.
    function reanimationOdds(u,faction,beamInRange){
      const args={group:pieces.get(u.id),wounds:u.wounds,faction,assume:cfg.assumeProtocols===true};
      const plain=commandRules.recoveryOdds(args),beamed=commandRules.recoveryOdds({...args,beam:true});
      if(!plain||!beamed)return null;
      const pct=x=>Math.round(x*1000)/10+"%";
      const facts={returnChance:plain.returnChance,returnChanceBeam:beamed.returnChance,beamInRange,marker:null};
      let text="Odds before rolling: "+pct(plain.returnChance)+" to return a model ("+pct(beamed.returnChance)+
        " with a Reanimator beam"+(beamInRange?", which is in range":"")+").";
      const foe=other(u.side);
      const m=u.shocked||!on(u)?null:markers.find(m=>m.owner!==u.side&&pointDistance(u.pos,m.pos)<=3+1e-8);
      if(m&&Number.isFinite(m[u.side+"OC"])&&Number.isFinite(m[foe+"OC"])&&Number.isFinite(u.oc)){
        const need=m[foe+"OC"]-(m[u.side+"OC"]-u.oc)+1;
        const a=plain.ocAtLeast(need),b=beamed.ocAtLeast(need);
        if(a!==null&&b!==null&&need>u.oc){
          facts.marker={id:m.id,need,chance:a,chanceBeam:b};
          text+=" Chance to take "+m.id+" before scoring (needs OC "+need+" here): "+pct(a)+", "+pct(b)+" with the beam, if the returning models fit in range.";
        }
      }
      return {text,facts};
    }
    function commandPhase(){
      for(const k of sides)cp[k]++;
      const friends=live(active);
      const update=u=>{
        sync(u);
        const before=markers.map(m=>m.owner);
        capture(markers,available,false);
        const changed=markers.filter((m,i)=>m.owner!==before[i]).map(m=>m.id);
        return changed.length?" Control changed at "+changed.join(", ")+".":"";
      };
      for(const u of friends){
        if(cfg.shock===false&&u.shocked===false)continue;
        const group=pieces.get(u.id),wounds=u.wounds,shocked=u.shocked;
        // Commit CP on the first pivotal eligible group before rolling.
        const enabled=active==="own"?(cfg.ownBravery??cfg.bravery):cfg.bravery;
        const bravery=!!(enabled&&!braveryUsed[active]&&cp[active]>0&&shocked===false&&pivotal(u)&&
          commandRules.shock({group,wounds,shocked,bravery:true}).required);
        const dice=bravery?[]:rolls(u,"shock");
        const test=commandRules.shock({group,wounds,shocked,dice,bravery});
        if(!test.required)continue;
        if(bravery){cp[active]--;braveryUsed[active]=true;}
        const wasPivotal=pivotal(u);
        u.shocked=test.shocked;
        if(u.shocked===null)checks.add(u.id+" · Battle-shock unresolved. Confirm Leadership before counting control.");
        describe("shock",u,(bravery?"1 CP · ":"")+test.reason+update(u),
          {dice:bravery||test.ld===null?[]:dice,bravery,ld:test.ld,shocked:u.shocked,
            couldProtect:wasPivotal&&shocked===false&&!braveryUsed[active]&&cp[active]>0});
      }
      const faction=rules[active].faction;
      if(cfg.reanimation===false||!/^necrons$/i.test(faction?.trim()))return;
      const beams=friends.filter(u=>commandRules.reanimator(pieces.get(u.id)));
      for(const u of friends){
        if(u.wounds>=u.max)continue;
        const beam=beams.find(b=>rangedTo(u,b)<=3+1e-8);
        const odds=reanimationOdds(u,faction,!!beam);
        const roll=rolls(u,"reanimate",1,3)[0],bonus=beam?rolls(u,"beam",1,3)[0]:0;
        const rec=commandRules.recovery({group:pieces.get(u.id),wounds:u.wounds,faction,roll,bonus,assume:cfg.assumeProtocols===true});
        if(rec.eligible===null)checks.add(u.id+" · "+rec.reason);
        if(!rec.eligible)continue;
        const before=u.models;
        u.wounds=rec.wounds;
        const change=update(u);
        describe("recovery",u,(odds?odds.text+" ":"")+rec.reason+change+(u.shocked?" Still Battle-shocked.":""),
          {restored:rec.restored,returned:u.models-before,roll,bonus,beam:beam?.id,odds:odds?.facts||null});
      }
    }
    function disembark(timing){
      if(!ride||ride.mode!==timing||ride.vehicle.side!==active||round<ride.when||
        ride.group.waiting!=="embarked"||!on(ride.vehicle))return;
      const {group:u,vehicle:v}=ride;
      const pos=transport.exitPoint({carrier:v,goal:goals.get(v.goal).pos,units:available.filter(on),paths:graph});
      if(!pos){
        describe("blocked",u,"No clear 3″ exit from "+v.id+". Check combat disembarkation at the table."+
          (round<5?" Try again next round.":""));
        checks.add(u.id+" · exit blocked. Other placements and combat disembarkation unresolved.");
        return;
      }
      u.waiting=null;u.pos=pos;u.goal=v.goal;u.moved=true;
      u.rapid=u.noCharge=timing==="rapid"&&v.moved;
      describe("exit",u,(u.rapid?"Rapid exit from "+v.id+". No further move or charge this turn.":
        "Tactical exit from "+v.id+". May move and charge."),{carrier:v.id,rapid:u.rapid,pos:copy(pos)});
      // If the carrier stayed still the late exit is tactical too.
      if(timing==="rapid"&&!u.rapid)move(u);
    }
    function emergency(){
      const {vehicle:v,group:u}=ride,g=pieces.get(u.id);
      const dice=rolls(u,"hazard",u.models),failures=dice.filter(x=>x<=2).length;
      const start=u.wounds,saves=[];
      for(let i=0;i<failures&&u.wounds;i++){
        const target=g.defence.target;
        const model=target.perModel?.[g.models-u.models]||target;
        const fnp=Math.min(model.fnp||Infinity,model.fnpMortal||Infinity);
        if(fnp<=6){
          const die=rolls(u,"ignore-"+i,1)[0];saves.push(die);
          if(die>=fnp)continue;
        }
        u.wounds--;sync(u);
      }
      u.shocked=u.noCharge=u.moved=true;u.waiting=null;u.goal=v.goal;
      sync(u);
      if(u.models){
        u.pos=transport.emergencyPoint({carrier:v,units:available.filter(on),paths:graph});
        if(!u.pos){
          u.excluded="Emergency placement unresolved within 3″";
          checks.add(u.id+" · "+u.excluded+". Check bases and remaining models.");
          open.own=open.enemy=true;
        }
      }
      const result=!u.models?"Group destroyed.":!u.pos?"Check placement.":"Battle-shocked. No charge this turn.";
      describe("emergency",u,v.id+" destroyed. Emergency exit · "+failures+" failed hazard rolls out of "+dice.length+
        ". Lost "+(start-u.wounds)+" wounds. "+result,{carrier:v.id,dice,saves,damage:start-u.wounds,pos:copy(u.pos)});
      checks.add(v.id+" · emergency exit uses one position within 3″ when available. Check base placement, any additional losses and Deadly Demise.");
    }
    function react(){
      const side=other(active),mode=side==="own"?(cfg.ownIntervention??cfg.intervention):cfg.intervention;
      if(!["leap","fray"].includes(mode))return;
      // Rank threats on the post-charge position. Do not replace the
      // Command score or turn-start ownership used by mission conditions.
      const current=markers.map(m=>({...m}));
      capture(current,available,false);
      const choice=response.choose({mode,side,cp:cp[side],units:available.filter(on),pieces,graph,travel,markers:current});
      if(!choice)return;
      const {id,target,cost,required,route,reason}=choice,u=units.find(x=>x.id===id);
      cp[side]-=cost;
      const dice=rolls(u,"intervention"),result=Math.min(mode==="fray"?6:12,dice[0]+dice[1]);
      const success=result>=required;
      if(success){shift(u,route,"reaction");u.charged=true;}
      describe("reaction",u,(mode==="fray"?"Into the Fray":"Leap to Defend")+" → "+target+" · "+cost+
        " CP. "+reason+" Needed "+required+"+, rolled "+dice.join(" + ")+(mode==="fray"?" (capped at 6)":"")+
        (success?". Reached the target.":". Failed. CP spent."),{target,cost,required,dice,result,success});
    }
    function attack(u,v,mode,extra={}){
      const k=u.side,z=v.side,actor=pieces.get(u.id),target=pieces.get(v.id);
      const distance=rangedTo(u,v),notes=new Set(),before=remainingEntries(v);
      const plan={effects:cfg.effects!==false&&!u.manifestation,distance,[k+"Stationary"]:active===k?!u.moved:null,
        [k+"Turn"]:active===k?"Your turn":"Opponent's turn"};
      const actorLeft=remainingEntries(u);
      // An attached unit that has lost its bodyguard, or a leader to Precision: check its rules on who is left.
      const solo=actor.G?.bodyguard&&!actorLeft.has(actor.members.indexOf(actor.G.bodyguard));
      let data=rules[k],recipient=actor;
      if(actor.G?.bodyguard&&actorLeft.size<actor.members.length){
        const members=actor.members.filter((_,i)=>actorLeft.has(i));
        data={...data,match:{found:members},...(solo?{survivingLeaders:true}:{})};
        recipient={...actor,id:"G1",members,weapons:actor.weapons.filter((_,i)=>actorLeft.has(i))};
      }
      const buff=B.profile(data,recipient,{...target,members:targetMembers(v)},mode,!!u.charged,plan,k,notes);
      // AoS commands on this attack: All-out Attack (+1 hit; the attacker is -1 save for the rest of the turn),
      // All-out Defence (+1 save against this attack), Covering Fire (-1 hit), and an earlier All-out Attack by the target.
      const used=[];let hitMod=extra.hit||0,saveMod=0;
      if(aos){
        const phase=mode==="ranged"?"shooting":"combat";
        if(spend(k,"All-out Attack",phase,1,1,u)){hitMod+=1;u.allOut=turn;used.push("All-out Attack (1 CP, "+label(k)+"): +1 to hit, −1 save for the rest of the turn");}
        if(spend(z,"All-out Defence",phase,1,1,v)){saveMod+=1;used.push("All-out Defence (1 CP, "+label(z)+"): +1 to save");}
        if(v.allOut===turn){saveMod-=1;notes.add(v.id+" used All-out Attack this turn: −1 to save.");}
      }
      const mod0=b=>hitMod||saveMod?{...b,...(hitMod?{hit:(b?.hit||0)+hitMod}:{}),...(saveMod?{saveBonus:(b?.saveBonus||0)+saveMod}:{})}:b;
      // Fire Overwatch snap shots (extra.snap); Smokescreen gives the SMOKE target the benefit of cover this phase
      const mod=b=>extra.snap?{...mod0(b),snap:true}:mod0(b);
      const smoke=!aos&&mode==="ranged"&&v.smoke===turn;
      // AoS Battle Damaged: damage points on a single model = its Health minus the wounds it has left
      const damaged=aos&&u.battleDamaged?u.battleDamaged.filter(b=>u.max-u.wounds>=b.at).map(b=>({role:"attack",name:b.name,label:b.weapon+" Attacks "+b.attacks+" ("+b.at+"+ damage points)",
        mods:{attacksSet:b.attacks},weaponName:b.weapon,scope:null})):[];
      if(damaged.length)notes.add(u.id+" is battle damaged ("+(u.max-u.wounds)+" damage points): "+damaged.map(d=>d.label).join("; ")+".");
      if(smoke)notes.add(v.id+" used Smokescreen: benefit of cover against this shooting (Ignores Cover removes it).");
      const ctx={game:o.game,mode,first:k,[k]:actor,[z]:target,[k+"Wounds"]:u.wounds,[z+"Wounds"]:v.wounds,
        distance,charged:u.charged?k:v.charged?z:null,buffs:{[k]:mod(buff.buffs)},ledBuffs:{[k]:buff.led},
        soloBuffs:{[k]:buff.solo==null?buff.solo:mod(buff.solo)},formations:{[k]:buff.formation},deps:o.deps,roll:draw(seed,turn,u.key,extra.snap?"overwatch":mode),...(smoke?{debuffs:{[z]:{cover:true}}}:{}),
        ...(spellsOn||damaged.length?{magic:{[k]:[...damaged,...(spellsOn?[...(u.magic||[]).filter(e=>e.role==="attack"),...(v.magic||[]).filter(e=>e.role==="defence"),
          ...(mansOn?manRules.auraEntries(liveMans(),u,v,fitsU):[])]:[])]}}:{})};
      // Precision (40K): its attacks go to a CHARACTER in the target first. Epic Challenge (1 CP) gives it to one
      // CHARACTER model's melee weapons, bought when they have at least a 1 in 4 chance to destroy that CHARACTER.
      let epic=null;
      if(!aos&&cfg.precision!==false){
        ctx.precisionRoll=draw(seed,turn,u.key,extra.snap?"overwatch":mode,"precision");
        if(mode==="melee"&&stratsOn(k)&&cp[k]>=1){
          const odds=E.epicOdds(ctx);
          if(odds&&odds.chance>=.25&&strat(k,"Epic Challenge","fight",1,u)){epic=odds;ctx.epic=odds.member;}
        }
      }
      const hit=E.activate(ctx);
      const verb=extra.verb||(mode==="ranged"?"Shoot":"Fight");
      if(hit.status!=="ok"){
        const why=u.id+" vs "+v.id+" · "+hit.reason;
        checks.add(why);
        describe("skipped",u,verb+" skipped · "+why,{target:v.id});
        return;
      }
      const previous=v.models;
      if(hit.group){pieces.set(v.id,hit.group);v.layout=layouts.push(hit.group)-1;}
      v.wounds-=hit.wounds;
      sync(v);
      const destroyed=before.size-remainingEntries(v).size;
      if(destroyed&&!v.manifestation){
        const e=witnessed[k];
        e.kills+=destroyed;
        if(mode==="melee"&&u.charged&&!v.models&&v.engagedStart)e.rescue=1;
        if(v.startedOn)e.startedObjectiveKill=1;
        if(v.startedCentre)e.startedCentralKill=1;
        if(v.startedOn||markers.some(m=>cost(u,m)<=3))e.objectiveKill=1;
      }
      for(const n of hit.notes)notes.add(n);
      describe(mode,u,verb+" → "+v.id+" "+v.name+" · "+hit.wounds+" damage, "+
        (previous-v.models)+" models lost"+(v.models?" ("+v.wounds+" wounds left).":" · group destroyed.")+
        (hit.precision?" "+(epic?"Epic Challenge (1 CP, "+epic.name+", "+Math.round(epic.chance*100)+"% to destroy "+hit.precision.target+"): ":"Precision: ")+
          hit.precision.damage+" of it on the CHARACTER"+(hit.precision.destroyed.length?", "+hit.precision.destroyed.join(" and ")+" destroyed.":"."):"")+
        (used.length?" "+used.join("; ")+".":""),
        {target:v.id,...(hit.precision?{precision:hit.precision}:{}),...(epic?{stratagem:"Epic Challenge",cost:1,chance:epic.chance}:{}),damage:hit.wounds,lost:previous-v.models,destroyed:!v.models,distance,notes:[...notes],
          ...(extra.stratagem?{stratagem:extra.stratagem,cost:extra.cost||1}:{}),...(smoke?{smokescreen:true}:{}),
          ...(used.length||extra.command?{commands:[...(extra.command?[extra.command]:[]),...used.map(x=>x.split(" (")[0])]}:{})});
      if(!v.models&&v===ride?.vehicle&&ride.group.waiting==="embarked")emergency();
    }
    function shoot(){
      for(const u of live(active)){
        if(!u.ranged||engaged(u).length||u.ran===turn)continue;
        const inRange=live(other(active)).filter(v=>rangedTo(u,v)<=u.range&&!engaged(v).length);
        const seen=inRange.filter(v=>{
          if(loneOperative(v)&&rangedTo(u,v)>12){
            describe("blocked",u,v.id+" is a Lone Operative beyond 12″.");return false;
          }
          return graph.visible(u.pos,v.pos);
        });
        const target=closest(seen,v=>rangedTo(u,v)-(cost(v,goals.get(u.goal))<=3?12:0));
        if(target)attack(u,target,"ranged");
        else if(inRange.some(v=>!graph.visible(u.pos,v.pos)))describe("blocked",u,"No clear shot through the solid terrain.");
      }
    }
    // The best charge for u: the closest reachable enemy, the path and the lane check.
    function chargePlan(u,k){
      const opponents=live(other(k)),far=chargeRules?Math.max(1,6*chargeDice(u,k).n+chargeMod(u).value):12;
      const options=opponents.filter(v=>rangedTo(u,v)<=far+(aos?contact:0)).map(v=>({v,path:graph.route(u.pos,v.pos)}))
        .filter(x=>x.path&&x.path.distance<=far+contact+1e-8)
        .sort((a,b)=>a.path.distance-b.path.distance);
      if(!options.length)return null;
      const {v,path}=options[0],length=Math.max(0,path.distance-contact);
      const t=travel(path,length,opponents.filter(x=>x!==v),contact);
      return {v,path,length,t,blocked:t.blocker||!graph.visible(t.points.at(-1),v.pos)?(t.blocker||"terrain"):null};
    }
    // How many dice u rolls for a charge: 2, one more (maximum 3) or one fewer (minimum 1). A "once per turn (army)" dice
    // goes to the first unit that charges with it.
    const extraDieUsed=new Set();
    const dieKey=(u,k)=>turn+"|"+k+"|"+u.chargeDie.name;
    function chargeDice(u,k){
      const stomp=u.stomped&&!(active===u.stomped.side&&turn>u.stomped.from)?u.stomped:null;
      let up=null,down=stomp;
      if(chargeRules){
        if(u.chargeDie&&!(u.chargeDie.yours&&active!==k)&&!(u.chargeDie.once&&extraDieUsed.has(dieKey(u,k))))up={name:u.chargeDie.name,once:u.chargeDie.once};
        for(const e of u.magic||[])if(e.role==="chargeDice"){if(e.value>0)up||={name:e.name};else down||={name:e.name};}
        for(const w of live("own").concat(live("enemy")))for(const a of w.chargeDiceAuras||[]){
          if(a.yours&&active!==w.side)continue;
          if((a.side==="friendly")!==(w.side===u.side)||u.manifestation&&w.side===u.side||pointDistance(u.pos,w.pos)>a.range+1e-8||!fitsU(u,a.kw,null))continue;
          if(a.value>0)up||={name:a.name+" ("+w.id+")"};else down||={name:a.name+" ("+w.id+")"};
        }
      }
      return {n:2+(up?1:0)-(down?1:0),up,down,stomp};
    }
    // chance that n dice plus a modifier reach the distance needed
    function chargeOdds(n,mod,need){
      let pmf=[1];for(let i=0;i<n;i++){const x=Array(pmf.length+6).fill(0);pmf.forEach((p,s)=>{for(let f=1;f<=6;f++)x[s+f]+=p/6;});pmf=x;}
      return pmf.reduce((t,p,s)=>t+(s+mod>=need?p:0),0);
    }
    // M7: modifiers to u's charge roll from spell effects on it, charge auras of units and manifestations within range.
    function chargeMod(u){
      if(!aos)return {value:0,from:[]};
      let value=0;const from=[];
      const add=(n,name)=>{value+=n;from.push((n>0?"+":"\u2212")+Math.abs(n)+" "+name);};
      for(const e of u.magic||[])if(e.role==="charge")add(e.value,e.name);
      if(chargeRules&&u.arrived===turn&&u.arrival?.chargeBonus)add(u.arrival.chargeBonus,u.arrival.name);
      for(const w of live("own").concat(live("enemy")))for(const a of w.chargeAuras||[]){
        const own=w.side===u.side;
        if((a.side==="friendly")!==own||u.manifestation&&own||pointDistance(u.pos,w.pos)>a.range+1e-8||!fitsU(u,a.kw,null)||a.after&&!w.charged)continue;
        add(a.value,a.name+" ("+w.id+")");
      }
      if(mansOn)for(const m of liveMans())for(const a of m.man.auras.filter(x=>x.kind==="charge")){
        const own=m.side===u.side;
        if((a.side==="friendly")!==own||u.manifestation&&own||mDist(m,u.pos)>a.range+1e-8||!fitsU(u,a.kw,a.not))continue;
        add(a.value,m.name);
      }
      return {value,from};
    }
    function chargeRoll(u,k,plan,tag="charge",prefix=""){
      const {v,t,length}=plan,cm=chargeMod(u);
      // N2: a STOMPED-style keyword from a manifestation: 1 fewer charge dice (minimum 1) until its owner's next turn
      const cd=chargeDice(u,k),{stomp}=cd,nd=cd.n;
      if(cd.up?.once)extraDieUsed.add(dieKey(u,k));
      const dice=[...Array(nd).keys()].map(i=>1+Math.floor(draw(seed,turn,u.key,tag,i)*6));
      // 40K also checks the nominated target against the full roll.
      // Reaching engagement range alone cannot satisfy that check.
      const gap=rangedTo(u,v);
      const required=Math.max(2,Math.ceil(Math.max(length,aos?0:gap)-1e-8));
      const sum=d=>d.reduce((a,b)=>a+b,0);
      let success=sum(dice)+cm.value>=required,reroll=null;
      // Forward to Victory (1 CP): re-roll a failed charge roll.
      if(!success&&aos&&spend(k,"Forward to Victory","charge",1,0,u)){
        reroll=[...Array(nd).keys()].map(i=>1+Math.floor(draw(seed,turn,u.key,tag+"-ftv",i)*6));
        success=sum(reroll)+cm.value>=required;
      }
      // 40K Command Re-roll (1 CP): all the dice of a failed charge roll that needed 9 or less (at least a 10-in-36 chance)
      let crr=false;
      if(!success&&!aos&&required<=9&&strat(k,"Command Re-roll","charge",1,u)){
        crr=true;reroll=[0,1].map(i=>1+Math.floor(draw(seed,turn,u.key,tag+"-crr",i)*6));
        success=sum(reroll)>=required;
      }
      if(success){shift(u,t,"charge");u.charged=true;}
      const crush=success&&!aos?crushingImpact(u,k,v):null;
      describe("charge",u,prefix+"Charge → "+v.id+" · "+required+"+ needed, rolled "+dice.join(" + ")+(nd<2?" (one dice: "+cd.down.name+")":nd>2?" (three dice: "+cd.up.name+")":"")+(cm.from.length?" "+cm.from.join(" ")+" = "+(sum(dice)+cm.value):"")+
        (reroll?(crr?". Command Re-roll (1 CP): re-rolled ":". Forward to Victory (1 CP): re-rolled ")+reroll.join(" + "):"")+
        (success?". Reached the target.":". Stay at the end of the normal move."),
        {target:v.id,dice,required,success,distance:length,gap,...(cm.from.length?{chargeMod:cm.value,chargeFrom:cm.from}:{}),...(reroll?{reroll,command:crr?"Command Re-roll":"Forward to Victory",cost:1,...(crr?{stratagem:"Command Re-roll"}:{})}:{}),
          ...(prefix?{counter:true}:{}),...(stomp?{stomped:stomp.name}:{}),...(chargeRules&&(cd.up||cd.down)?{chargeDice:nd,diceFrom:[cd.up?.name,cd.down?.name].filter(Boolean)}:{})});
      if(crush)describe("stratagem",u,crush.text,crush.facts);
    }
    // 40K mortal wounds on v (Feel No Pain from its card); returns {damage, saved, lost}
    function mortal40k(v,n,by,tag){
      const fnp=pieces.get(v.id)?.defence?.target?.fnp||null;
      const saved=fnp?Array.from({length:n},(_,i)=>1+Math.floor(draw(seed,turn,by.key,tag+"-fnp",i)*6)).filter(d=>d>=fnp).length:0;
      const damage=Math.min(v.wounds,n-saved),before=remainingEntries(v),previous=v.models;
      v.wounds-=damage;sync(v);
      const destroyed=before.size-remainingEntries(v).size;
      if(destroyed&&by.side!==v.side){
        const e=witnessed[by.side];e.kills+=destroyed;
        if(v.startedOn)e.startedObjectiveKill=1;
        if(v.startedCentre)e.startedCentralKill=1;
        if(v.startedOn||markers.some(m=>cost(by,m)<=3))e.objectiveKill=1;
      }
      return {damage,saved,fnp,lost:previous-v.models,destroyed:!v.models};
    }
    const mwText=(v,r)=>r.damage+" mortal wound"+(r.damage===1?"":"s")+(r.fnp?" after Feel No Pain "+r.fnp+"+ saved "+r.saved:"")+" on "+v.id+", "+r.lost+" model"+(r.lost===1?"":"s")+" lost"+(r.destroyed?" · group destroyed":"");
    // Crushing Impact (1 CP): just after a MONSTER or VEHICLE (not AIRCRAFT or FORTIFICATION) ends a charge move:
    // dice equal to one model's Toughness; each 1 is a mortal wound on the charger, each 5+ one on the enemy (max 6 each)
    function crushingImpact(u,k,v){
      const K=kws(u);
      if(!(K.has("MONSTER")||K.has("VEHICLE"))||K.has("AIRCRAFT")||K.has("FORTIFICATION"))return null;
      const T=Number(pieces.get(u.id)?.defence?.target?.toughness);
      if(!Number.isInteger(T)||T<1||!strat(k,"Crushing Impact","charge",1,u))return null;
      const dice=Array.from({length:T},(_,i)=>1+Math.floor(draw(seed,turn,u.key,"crush",i)*6));
      const toEnemy=Math.min(6,dice.filter(d=>d>=5).length),toSelf=Math.min(6,dice.filter(d=>d===1).length);
      const a=mortal40k(v,toEnemy,u,"crush-e"),b=toSelf?mortal40k(u,toSelf,v,"crush-s"):{damage:0,lost:0,saved:0,fnp:null,destroyed:false};
      return {text:"Crushing Impact (1 CP) → "+v.id+" "+v.name+" · "+T+" dice (Toughness "+T+"): "+dice.join(" ")+". "+mwText(v,a)+"; "+b.damage+" back on "+u.id+(b.lost?" ("+b.lost+" lost)":"")+".",
        facts:{stratagem:"Crushing Impact",cost:1,target:v.id,dice,damage:a.damage,toEnemy:a.damage,toSelf:b.damage,lost:a.lost,destroyed:a.destroyed}};
    }
    // Explosives (1 CP, your shooting phase): an unengaged unit with EXPLOSIVES or GRENADES picks a visible unengaged
    // enemy within 8"; six dice, each 4+ is one mortal wound. The first eligible pair, an enemy on a marker first.
    function explosives(){
      const k=active;if(!stratsOn(k)||cp[k]<1)return;
      const opts=[];
      for(const u of live(k)){
        const K=kws(u);if(!(K.has("GRENADES")||K.has("EXPLOSIVES"))||engaged(u).length||u.shocked===true||u.ran===turn)continue;
        for(const v of live(other(k)))if(!engaged(v).length&&rangedTo(u,v)<=8+1e-8&&graph.visible(u.pos,v.pos))
          opts.push({u,v,on:markers.some(m=>cost(v,m)<=3)?1:0});
      }
      if(!opts.length)return;
      opts.sort((a,b)=>b.on-a.on||a.v.wounds-b.v.wounds||leader(a.u,b.u));
      const {u,v}=opts[0];
      if(!strat(k,"Explosives","shooting",1,u))return;
      const dice=Array.from({length:6},(_,i)=>1+Math.floor(draw(seed,turn,u.key,"explosives",i)*6)),hits=dice.filter(d=>d>=4).length;
      const r=mortal40k(v,hits,u,"explosives");
      describe("stratagem",u,"Explosives (1 CP) → "+v.id+" "+v.name+" · rolled "+dice.join(" ")+": "+mwText(v,r)+".",
        {stratagem:"Explosives",cost:1,target:v.id,dice,damage:r.damage,lost:r.lost,destroyed:r.destroyed});
    }
    // Fire Overwatch (1 CP, end of the opponent's Movement phase): an unengaged, non-TITANIC unit with ranged weapons
    // snap shoots one visible enemy within 24" (and its range) that moved or was set up this phase: only unmodified
    // 6s hit, not critical hits, no hit re-rolls. The weakest spend, so only while the side keeps 2 CP (for
    // Counteroffensive or Smokescreen later in the turn); target on a marker, then nearest.
    function overwatch(){
      const z=other(active);if(!stratsOn(z)||cp[z]<3)return;
      const opts=[];
      for(const u of live(z)){
        if(!u.ranged||engaged(u).length||u.shocked===true||kws(u).has("TITANIC"))continue;
        for(const v of live(active)){
          const d=rangedTo(u,v);
          if(!(v.moved===true)||engaged(v).length||d>Math.min(24,u.range)+1e-8||loneOperative(v)&&d>12||!graph.visible(u.pos,v.pos))continue;
          opts.push({u,v,d,on:markers.some(m=>cost(v,m)<=3)?1:0});
        }
      }
      if(!opts.length)return;
      opts.sort((a,b)=>b.on-a.on||a.d-b.d||leader(a.u,b.u));
      const {u,v}=opts[0];
      if(!strat(z,"Fire Overwatch","movement",1,u))return;
      attack(u,v,"ranged",{snap:true,verb:"Fire Overwatch (1 CP, hits on unmodified 6s)",stratagem:"Fire Overwatch"});
    }
    // Rapid Ingress (1 CP, end of the opponent's Movement phase, not round one): one non-AIRCRAFT unit still in
    // Strategic Reserves arrives by the ingress rules. Needs reserve arrivals on; spent only while the side keeps 1 CP.
    function rapidIngress(){
      const z=other(active);
      if(!ingress||!stratsOn(z)||cp[z]<2||round<2||round>3)return;
      for(const u of available.filter(x=>x.side===z&&x.waiting==="reserves"&&x.shocked!==true&&!kws(x).has("AIRCRAFT"))){
        const entry=setup.ingress({...board,markers},u,available.filter(on),graph,round,o.boardDeps,{rapid:true});
        if(!entry||!strat(z,"Rapid Ingress","movement",1,u))continue;
        u.pos=copy(entry.pos);u.goal=entry.goal;u.waiting=null;u.moved=true;
        describe("arrival",u,entry.reason,{goal:u.goal,stratagem:"Rapid Ingress",cost:1});
        return;
      }
    }
    // Smokescreen (1 CP, start of the opponent's Shooting phase): a SMOKE unit an enemy shooter can see in range gains
    // cover for the phase, while the side keeps 2 CP. Only the SMOKE unit itself: cover it gives to units behind it is not modelled.
    function smokescreen(){
      const z=other(active);if(!stratsOn(z)||cp[z]<3)return;
      const shooters=live(active).filter(w=>w.ranged&&!engaged(w).length&&w.ran!==turn);
      const pick=live(z).filter(u=>kws(u).has("SMOKE")&&u.shocked!==true&&!engaged(u).length&&
        shooters.some(w=>rangedTo(w,u)<=w.range&&graph.visible(w.pos,u.pos))).sort(leader)[0];
      if(!pick||!strat(z,"Smokescreen","shooting",1,pick))return;
      pick.smoke=turn;
      describe("stratagem",pick,"Smokescreen (1 CP): "+pick.id+" "+pick.name+" has the benefit of cover this phase (enemy BS worsened by 1; Ignores Cover removes it).",
        {stratagem:"Smokescreen",cost:1});
    }
    function charges(){
      for(const u of live(active)){
        if(!u.melee||u.noCharge||engaged(u).length||holding(u)||u.hold||u.ran===turn)continue;
        const plan=chargePlan(u,active);
        if(!plan)continue;
        if(plan.blocked){describe("blocked",u,"Charge lane to "+plan.v.id+" blocked by "+plan.blocked+".");continue;}
        chargeRoll(u,active,plan);
      }
    }
    // Counter-charge (2 CP, enemy charge phase): one friendly unit not in combat that did not use a RUN ability
    // charges as if it were its charge phase. Used when the side has 2 CP and its closest charge has at least the
    // chance of a 7 on two dice (21 in 36).
    function counterCharge(){
      const z=other(active);
      if(!canSpend(z,"Counter-charge","charge",2))return;
      const ready=live(z).filter(u=>!u.manifestation&&u.melee&&u.ran!==turn&&!engaged(u).length).map(u=>({u,plan:chargePlan(u,z)}))
        .filter(x=>x.plan&&!x.plan.blocked&&(chargeRules?chargeOdds(chargeDice(x.u,z).n,chargeMod(x.u).value,Math.max(2,Math.ceil(x.plan.length-1e-8)))>=21/36-1e-9:x.plan.length<=7)).sort((a,b)=>a.plan.length-b.plan.length||leader(a.u,b.u));
      if(!ready.length||!spend(z,"Counter-charge","charge",2,0,ready[0].u))return;
      chargeRoll(ready[0].u,z,ready[0].plan,"counter","Counter-charge (2 CP) · ");
    }
    // Covering Fire (1 CP, enemy shooting phase): a friendly unit not in combat that did not use a RUN ability
    // shoots the closest enemy unit it can see in range, at -1 to hit.
    function coveringFire(){
      const z=other(active);
      if(!canSpend(z,"Covering Fire","shooting",1,1))return;
      const ready=live(z).filter(u=>!u.manifestation&&u.ranged&&u.ran!==turn&&!engaged(u).length).map(u=>{
        const seen=live(active).filter(v=>rangedTo(u,v)<=u.range&&graph.visible(u.pos,v.pos));
        return {u,v:closest(seen,v=>rangedTo(u,v))};
      }).filter(x=>x.v).sort((a,b)=>b.u.points-a.u.points||leader(a.u,b.u));
      if(!ready.length||!spend(z,"Covering Fire","shooting",1,1,ready[0].u))return;
      const {u,v}=ready[0];
      attack(u,v,"ranged",{hit:-1,verb:"Covering Fire (1 CP, −1 to hit)",command:"Covering Fire"});
    }
    // Redeploy (1 CP, enemy movement phase; a RUN ability): one friendly unit not in combat moves up to D6"
    // toward its marker, never into enemy combat range. Used on the unit closest to a marker it is not yet on.
    function redeploy(){
      const z=other(active);
      if(!canSpend(z,"Redeploy","movement",1,1))return;
      const opposing=live(active);
      const ready=live(z).filter(u=>!u.manifestation&&!engaged(u).length).map(u=>{
        const m=goals.get(u.goal);if(!m||cost(u,m)<=3)return null;
        const path=graph.route(u.pos,m.pos);return path&&path.distance<=9?{u,m,path}:null;
      }).filter(Boolean).sort((a,b)=>a.path.distance-b.path.distance||leader(a.u,b.u));
      if(!ready.length||!spend(z,"Redeploy","movement",1,1,ready[0].u))return;
      const {u,m,path}=ready[0],roll=1+Math.floor(draw(seed,turn,u.key,"redeploy")*6);
      const t=travel(path,Math.min(roll,path.distance),opposing,reach);
      const before=u.moved;shift(u,t,"redeploy");u.moved=before;u.ran=turn;
      describe("command",u,"Redeploy (1 CP) → "+m.id+" "+m.name+" · rolled "+roll+"″, moved "+places(t.distance)+"″"+
        (t.blocker?", stopped outside combat range of "+t.blocker:"")+". A RUN ability: no Counter-charge or Covering Fire this turn.",
        {command:"Redeploy",cost:1,roll,distance:t.distance,goal:m.id});
    }
    // Rally (1 CP, any hero phase): a friendly unit not in combat makes 6 rally rolls; each 4+ is a point.
    // Points heal the damaged model first (1 point = Heal (1)), then return slain models (Health points each).
    function rally(k){
      if(!canSpend(k,"Rally","hero",1,1))return;
      const ready=live(k).filter(u=>!u.manifestation&&!engaged(u).length&&u.wounds<u.max&&healthOf(u)!=null)
        .sort((a,b)=>(b.max-b.wounds)-(a.max-a.wounds)||leader(a,b));
      if(!ready.length||!spend(k,"Rally","hero",1,1,ready[0]))return;
      const u=ready[0],h=healthOf(u),g=pieces.get(u.id);
      const dice=Array.from({length:6},(_,i)=>1+Math.floor(draw(seed,turn,u.key,"rally",i)*6)),points=dice.filter(d=>d>=4).length;
      const damaged=u.models*h-u.wounds,slain=g.models-u.models;
      const heal=Math.min(damaged,points),back=Math.min(slain,Math.floor((points-heal)/h));
      const prev=u.models;u.wounds=Math.min(u.max,u.wounds+heal+back*h);sync(u);
      describe("command",u,"Rally (1 CP) · rolled "+dice.join(" ")+": "+points+" rally point"+(points===1?"":"s")+
        (heal?", healed "+heal:"")+(back?", returned "+back+" model"+(back>1?"s":""):"")+
        (heal||back?" ("+u.wounds+" of "+u.max+" wounds).":", nothing restored.")+" Returned models stay with the group.",
        {command:"Rally",cost:1,dice,points,heal,returned:u.models-prev});
    }
    // AoS strike order (core 19.0): STRIKE-FIRST units in combat fight before all others, then the active player picks
    // next; STRIKE-LAST units fight only once no other unit in combat is left to fight; both at once count as neither.
    // Sources: a warscroll ability that gives the unit STRIKE-FIRST or STRIKE-LAST with no condition, and spell or
    // prayer effects in force (u.magic role "order").
    function strike(u){
      if(!aos)return null;
      const set=new Set([...(u.passiveOrder||[]),...(u.magic||[]).filter(e=>e.role==="order").map(e=>e.order)]);
      return set.has("STRIKE-FIRST")&&set.has("STRIKE-LAST")?null:set.has("STRIKE-FIRST")?"first":set.has("STRIKE-LAST")?"last":null;
    }
    function fight(){
      // Alternate chargers first, then resume with the other side.
      const fought=new Set();
      let k=active,firsts=false;
      while(true){
        const all=s=>live(s).filter(u=>u.melee&&!fought.has(u.id)&&engaged(u).length);
        const both=[...all(active),...all(other(active))],anyFirst=both.some(u=>strike(u)==="first"),anyOther=both.some(u=>strike(u)!=="last");
        if(firsts&&!anyFirst){k=active;firsts=false;}
        if(anyFirst)firsts=true;
        const ready=s=>all(s).filter(u=>anyFirst?strike(u)==="first":!anyOther||strike(u)!=="last")
            .sort((a,b)=>Number(b.charged)-Number(a.charged)||leader(a,b));
        const charger=!aos&&(ready(k).find(x=>x.charged)||ready(other(k)).find(x=>x.charged));
        const u=charger||ready(k)[0]||ready(other(k))[0];
        if(!u)break;
        if(strike(u))describe("order",u,"STRIKE-"+strike(u).toUpperCase()+" · "+(strike(u)==="first"?"fights before units without it (core rule 19.0).":"fights after every other unit in combat (core rule 19.0)."),{order:strike(u)});
        const v=closest(engaged(u),x=>rangedTo(u,x));
        fought.add(u.id);attack(u,v,"melee");k=other(u.side);
        // Counteroffensive (2 CP, 40K): after an enemy unit fights, while that side still has a charger to fight,
        // the other side's first unit able to fight goes next
        const z=other(u.side);
        if(!aos&&u.charged&&ready(u.side).some(x=>x.charged&&x!==u)){
          const w=ready(z)[0];
          if(w&&strat(z,"Counteroffensive","fight",2,w)){
            describe("stratagem",w,"Counteroffensive (2 CP) · "+w.id+" fights next, before "+u.side.replace("own","your").replace("enemy","the enemy's")+" remaining chargers.",{stratagem:"Counteroffensive",cost:2});
            const t=closest(engaged(w),x=>rangedTo(w,x));fought.add(w.id);if(t)attack(w,t,"melee");k=u.side;
          }
        }
      }
    }
    // Power Through (1 CP, end of any turn): a unit that charged this turn inflicts D3 mortal damage on an
    // enemy unit in combat with it that has a lower Health characteristic. Ward rolls apply; then the
    // follow-up move below (up to Move, still in combat only with the units it was fighting).
    const kws=u=>new Set((pieces.get(u.id)?.members||[]).flatMap(e=>e.unit?.keywords||[]).map(x=>String(x).toUpperCase()));
    const wizard=u=>[...kws(u)].some(x=>/^WIZARD\b/.test(x));
    // Power level (Magic 1.1): spells (WIZARD) or prayers (PRIEST) per phase, and Unbind reactions per phase (4.0).
    // From the unit's keyword parameter in the rules data (bundles compiled since 2026-12-20), "WIZARD (2)" keyword
    // spellings, else 1 (stated in the checks).
    const powerOf=(u,t)=>{for(const e of (pieces.get(u.id)?.members||[])){const pm=e.unit?.params?.[t];if(pm!=null&&/^\d+$/.test(String(pm).trim()))return +String(pm).trim();
      for(const x of e.unit?.keywords||[]){const m=String(x).toUpperCase().match(new RegExp("^"+t+" \\((\\d+)\\)$"));if(m)return +m[1];}}return 1;};
    // N10: spells and prayers that add to or subtract from a power level (to a minimum of 0)
    const powerNow=(u,t)=>Math.max(0,powerOf(u,t)+(u.magic||[]).filter(e=>e.role==="power").reduce((a,e)=>a+(e.value||0),0)+(u.damagedPower||[]).filter(d=>u.max-u.wounds>=d.at).reduce((a,d)=>a+d.value,0));
    // Mortal damage from a spell: ward rolls per point (as Power Through), kills credited to the casting side.
    function inflict(k,u,v,amount,tag){
      // M10: ward-roll modifiers in force on the target (spells, prayers, manifestation auras) move its ward
      const w0=pieces.get(v.id)?.defence?.target?.fnp||null,wm=w0&&spellsOn?[...(v.magic||[]).filter(e=>e.role==="defence"),...(mansOn?manRules.auraEntries(liveMans(),v,v,fitsU).filter(e=>e.role==="defence"):[])]
        .filter(e=>!e.scope).reduce((a,e)=>a+(e.mods?.wardRoll||0),0):0;
      const ward=w0?(w0-wm>6?null:Math.max(2,w0-wm)):null;
      const saved=ward?Array.from({length:amount},(_,i)=>1+Math.floor(draw(seed,turn,u.key,tag+"-ward",i)*6)).filter(d=>d>=ward).length:0;
      const had=v.wounds,damage=Math.min(v.wounds,amount-saved),before=remainingEntries(v);
      v.wounds-=damage;sync(v);
      const destroyed=before.size-remainingEntries(v).size;
      if(destroyed&&k&&!v.manifestation){
        const e=witnessed[k];e.kills+=destroyed;
        if(v.startedOn)e.startedObjectiveKill=1;
        if(v.startedCentre)e.startedCentralKill=1;
        if(v.startedOn||markers.some(m=>cost(u,m)<=3))e.objectiveKill=1;
      }
      return {damage,saved,ward,destroyed,had};
    }
    // Effects in force on a unit: {name, label, role "attack"|"defence", mods, scope, friendly, turn | untilSide+from}.
    function expire(){
      for(const u of units)if(u.magic?.length)u.magic=u.magic.filter(e=>e.untilSide?!(active===e.untilSide&&turn>e.from):e.turn===turn);
    }
    // k: the army casting; mi: {caster} for Magical Intervention (one attempt at -1 in the enemy hero phase).
    function castSpells(k=active,mi=null){
      if(!spellsOn||k==="own"&&cfg.ownMagic===false)return false;
      const z=other(k),used=new Set(),unbinds=new Map(),baseMod=mi?-1:0,MI=mi?" (Magical Intervention, \u22121)":"";
      let acted=false;
      const die=(u,tag,i,f=6)=>1+Math.floor(draw(seed,turn,u.key,tag,i)*f);
      const amountOf=(u,tag,a,i)=>/^\d+$/.test(a)?+a:a==="D3"?die(u,tag,i,3):die(u,tag,i,6);
      const priest=u=>[...kws(u)].some(x=>/^PRIEST\b/.test(x));
      const banished=new Set();
      for(const u of (mi?[mi.caster]:live(k).filter(x=>wizard(x)||priest(x)).sort(leader))){
      // Banish Manifestation (7.2), instead of this caster's spell (a WIZARD) or prayer (a PRIEST only).
      const skip=mansOn&&banish(u,k,banished,die,MI)?(wizard(u)?"spell":"prayer"):null;
      if(skip)acted=true;
      for(const kind of ["spell","prayer"]){
        if(mi&&acted)break;
        if(kind==="spell"?!wizard(u):!priest(u))continue;
        // one use per power level; a banish uses one of them (7.2), Magical Intervention is one attempt
        // re-read each time: a spell that raises this caster's power level gives it another use this phase
        const uses=()=>mi?1:powerNow(u,kind==="spell"?"WIZARD":"PRIEST")-(kind===skip?1:0);
        for(let use=0;use<uses();use++){
        if(mi&&use>0||!on(u))break;
        const unit0=pieces.get(u.id).members[0]?.unit,name=unit0?.name;
        // the caster's own always-on bonus to this kind of roll (Lord Kroak's +2)
        const own0=magic.selfBonus?magic.selfBonus(unit0)[kind==="spell"?"spell":"prayer"]:0,mod=baseMod+own0;
        const fits=(sp,v)=>{const t=sp.target,vk=kws(v);
          return rangedTo(u,v)<=t.range+1e-8&&graph.visible(u.pos,v.pos)&&(!t.kw||t.kw.some(x=>vk.has(x)))&&(!t.not||!vk.has(t.not));};
        // Could fight or be fought this turn: an enemy within a move plus a 12" charge (or the target's own shooting range).
        const threatened=v=>live(other(v.side)).some(w=>rangedTo(v,w)<=Math.max(v.move||0,w.move||0)+12+contact+1e-8||v.ranged&&rangedTo(v,w)<=(v.range||0)+(v.move||0));
        const opts=[];
        for(const sp of spellBook[k]){
          if(sp.kind!==kind||used.has(sp.name)||!sp.casters.includes(name))continue;
          if(declinedMagic(k,sp.name))continue;
          const odds=kind==="spell"?magic.castOdds(sp.cv,mod)?.cast||0:magic.chantOdds(sp.cv,mod,u.ritual||0)?.thisTurn||0;
          let target=null,score=0,pos=null;
          if(sp.summoning){
            // "If there is not a friendly X on the battlefield"; not one removed from play this turn (7.0)
            if(mans.some(m=>m.side===k&&m.name===sp.man.name&&(!m.gone||m.gone===turn)))continue;
            const friendFits=w=>sp.man.auras.filter(a=>a.side==="friendly").some(a=>fitsU(w,a.kw,a.not));
            // M9: every part, by the layout the SUMMON spell states (one part when the layout is not read)
            const so=sp.summoning,many=so.parts>1&&so.layout;
            const parts=manRules.placeAll({caster:u.pos,range:so.range,away:so.away,enemies:live(z),friends:live(k),markers,graph,
              aim:sp.man.aim,reach:sp.man.reach,side:k,friendFits,parts:many?so.parts:1,layout:so.layout,firstOnly:so.firstOnly});
            if(!parts)continue;
            pos=parts[0];
            opts.push({sp,target:null,score:2000+odds,pos,parts});continue;
          }
          if(sp.damage){
            target=sp.target.closest?closest(live(z).filter(v=>graph.visible(u.pos,v.pos)),v=>rangedTo(u,v)):closest(live(z).filter(v=>fits(sp,v)),v=>v.wounds);
            if(!target)continue;
            const T={models:target.models,health:target.wounds,ward:pieces.get(target.id)?.defence?.target?.fnp||null};
            score=1000+odds*sp.rolls.reduce((t,c)=>t+(magic.mortalExpected(c,T)||0),0);
          }else if(!sp.effects.length){
            // healing only: the most damaged eligible friendly unit (the caster for "Heal (X) the caster")
            const mean=c=>/^\d+$/.test(String(c.amount))?+c.amount:c.amount==="D3"?2:3.5;
            const onTarget=sp.heals.some(c=>(c.who?.ref??"target")==="target");
            const pool=onTarget?live(k).filter(w=>!w.manifestation&&fits(sp,w)):[u];
            const best=pool.map(w=>({w,d:damagedPoints(w)})).filter(x=>x.d>0).sort((a,b)=>b.d-a.d||leader(a.w,b.w))[0];
            if(!best)continue;
            target=onTarget?best.w:null;
            score=100+odds*Math.min(best.d,sp.heals.reduce((t,c)=>t+mean(c),0));
          }else{
            const onTarget=sp.effects.some(c=>(c.who?.ref??"target")==="target"),powerOnly=sp.effects.every(c=>c.kind==="power");
            if(onTarget){
              // N10: a power-level spell goes on a WIZARD or PRIEST (an enemy one to cut, a friendly one to raise)
              const pool=(sp.target.side==="friendly"?live(k).filter(w=>!w.manifestation):live(z)).filter(v=>(sp.target.side!=="friendly"||v!==u||sp.target.range>=0)&&
                (sp.target.closest?graph.visible(u.pos,v.pos):fits(sp,v))&&(powerOnly?(wizard(v)||priest(v))&&(sp.target.side==="friendly"||powerNow(v,wizard(v)?"WIZARD":"PRIEST")>0):threatened(v)));
              target=pool.slice().sort((a,b)=>b.points-a.points||leader(a,b))[0]||null;
              if(!target)continue;
            }else if(!powerOnly&&!threatened(u))continue;
            score=odds*((target||u).points||1)/1000;
          }
          opts.push({sp,target,score});
        }
        if(!opts.length)continue;
        opts.sort((a,b)=>b.score-a.score||a.sp.name.localeCompare(b.sp.name));
        const {sp,target:v,pos,parts}=opts[0],tag=kind+"-"+sp.name+(mi?"-mi":""),what=kind==="spell"?"casting value":"chanting value";
        // M2: the chance before rolling, shown on the event (unbinding counted when an enemy WIZARD is within 30")
        const canUnbind=w=>wizard(w)&&(unbinds.get(w.id)||0)<powerNow(w,"WIZARD");
        const foeNear=kind==="spell"&&live(z).some(w=>canUnbind(w)&&rangedTo(u,w)<=30+1e-8);
        const pre=kind==="spell"?magic.castOdds(sp.cv,mod,foeNear?{mod:0}:null):magic.chantOdds(sp.cv,mod,u.ritual||0);
        const preP=kind==="spell"?(foeNear?pre.goesOff:pre.cast):pre.thisTurn;
        const odds=" ["+Math.round(preP*100)+"% before rolling"+(kind==="spell"?(foeNear?" that it is cast and not unbound":" to cast"):" to be answered this turn")+"]";
        used.add(sp.name);acted=true;
        const base={spell:sp.name,magic:kind,cv:sp.cv,target:v?.id||u.id,odds:preP,...(mi?{intervention:true}:{}),...(mod?{mod}:{})};
        const nm=sp.name+MI+" ("+what+" "+sp.cv+")"+odds,sg=mod?(mod>0?" + "+mod:" − "+-mod):"";
        let dice,head;
        if(kind==="spell"){
          dice=[die(u,tag,0),die(u,tag,1)];const total=dice[0]+dice[1]+mod;
          if(dice[0]===1&&dice[1]===1){
            const r=die(u,tag+"-miscast",0,3),hit=inflict(null,u,u,r,tag+"-miscast");
            describe("spell",u,nm+" · rolled 1 + 1: miscast. "+hit.damage+" mortal damage to the caster (D3 rolled "+r+").",{...base,dice,miscast:true});
            continue;
          }
          if(total<sp.cv){describe("spell",u,nm+" · rolled "+dice.join(" + ")+sg+": not cast.",{...base,dice,cast:false});continue;}
          const foe=closest(live(z).filter(w=>canUnbind(w)&&rangedTo(u,w)<=30+1e-8),w=>rangedTo(u,w));
          if(foe){
            unbinds.set(foe.id,(unbinds.get(foe.id)||0)+1);
            const ub=[die(foe,tag+"-unbind",0),die(foe,tag+"-unbind",1)];
            if(ub[0]+ub[1]>total){describe("spell",u,nm+" · cast on "+total+"; unbound by "+foe.id+" ("+ub.join(" + ")+").",
              {...base,dice,cast:true,unbound:foe.id,unbind:ub});continue;}
          }
          head=nm+" · cast on "+dice.join(" + ")+sg+(foe?", "+foe.id+" failed to unbind":"");
        }else{
          dice=[die(u,tag,0)];const bank=u.ritual||0;
          if(dice[0]===1){
            const lost=die(u,tag+"-lose",0,3);u.ritual=Math.max(0,bank-lost);
            describe("spell",u,nm+" · rolled 1: not answered, "+Math.min(bank,lost)+" ritual point"+(Math.min(bank,lost)===1?"":"s")+" lost (D3 rolled "+lost+"; "+u.ritual+" banked).",
              {...base,dice,cast:false,ritual:u.ritual});
            continue;
          }
          if(dice[0]+mod+bank<sp.cv){
            u.ritual=bank+Math.max(0,dice[0]+mod);
            describe("spell",u,nm+" · rolled "+dice[0]+sg+(bank?" + "+bank+" banked":"")+": not enough, "+Math.max(0,dice[0]+mod)+" banked ("+u.ritual+" ritual points).",
              {...base,dice,cast:false,banked:Math.max(0,dice[0]+mod),ritual:u.ritual});
            continue;
          }
          u.ritual=0;
          head=nm+" · answered on "+dice[0]+sg+(bank?" + "+bank+" ritual points":"");
        }
        if(sp.summoning){
          const m={id:(k==="own"?o.side:o.side==="A"?"B":"A")+"m"+(++manCount),side:k,name:sp.man.name,pos:copy(pos),parts:(parts||[pos]).map(copy),caster:u.id,summoned:turn,man:sp.man};
          mans.push(m);
          if(sp.man.fights)fighter(m,k);
          const at=p=>p.map(n=>places(n)+"\u2033").join(", "),np=m.parts.length,want=sp.summoning.parts;
          describe("spell",u,head+" → "+sp.man.name+(np>1?" set up in "+np+" parts at "+m.parts.map(p=>"("+at(p)+")").join(", "):" set up at "+at(pos))+" ("+m.id+", banishment "+sp.man.banish+"+): "+
            manRules.describe(sp.man)+(want>np?". It has "+want+" parts; their set-up rule was not read, so one part is played":"")+".",{...base,target:m.id,dice,cast:true,summon:m.id,pos:copy(pos),parts:m.parts.map(copy)});
          continue;
        }
        let text=head,extra={};
        if(sp.damage){
          let amount=0;
          for(const [i,c] of sp.rolls.entries()){
            if(c.kind==="mortal"){amount+=amountOf(u,tag+"-dmg",String(c.amount),i);continue;}
            const n=c.count==="models"?v.models:+c.count,S=c.sides||6;
            for(let j=0;j<n;j++){const r=die(u,tag+"-each-"+i,j,S);if(c.orMore?r>=c.need:r===c.need)amount+=c.amount==="ROLL"?r:amountOf(u,tag+"-amt-"+i,String(c.amount),j);}
          }
          const hit=inflict(k,u,v,amount,tag);
          text+=" → "+v.id+" "+v.name+": "+amount+" mortal damage"+(hit.saved?", "+hit.saved+" saved by ward "+hit.ward+"+":"")+", "+hit.damage+" dealt"+
            (hit.destroyed?", "+hit.destroyed+" model"+(hit.destroyed===1?"":"s")+" slain":"")+".";
          extra={damage:hit.damage,amount,saved:hit.saved,destroyed:hit.destroyed,had:hit.had};
        }
        const applied=[];
        for(const c of sp.effects){
          const w=(c.who?.ref??"target")==="self"?u:v;
          if(!w||!on(w))continue;
          const until=/until the start of your next turn/i.test(c.dur||"");
          const label=magic.clauseText(c);
          w.magic=[...(w.magic||[]),{name:sp.name,label,role:c.kind,mods:{...(c.mods||{})},...(c.kind==="order"?{order:c.order}:{}),...(c.kind==="charge"||c.kind==="chargeDice"||c.kind==="power"?{value:c.value}:{}),scope:c.scope||null,friendly:w.side===k,
            ...(until?{untilSide:k,from:turn}:{turn})}];
          applied.push(w.id+": "+label+(until?" until the start of "+(k==="own"?"your":"the opponent’s")+" next turn":" for the rest of the turn"));
        }
        for(const [i,c] of (sp.heals||[]).entries()){
          const w=(c.who?.ref??"target")==="self"?u:v;
          if(!w||!on(w))continue;
          const amount=amountOf(u,tag+"-heal",String(c.amount),i),h=heal(w,amount);
          applied.push(w.id+": Heal ("+c.amount+(c.amount!==String(amount)?", rolled "+amount:"")+") removed "+h+" damage point"+(h===1?"":"s"));
        }
        if(applied.length)text+=(sp.damage?" ":" → ")+applied.join("; ")+".";
        if(sp.other)text+=" Its other effects are not applied.";
        describe("spell",u,text,{...base,dice,cast:true,...extra,effects:applied});
        }
      }
      }
      if(mansOn&&!mi){manifestationPulses(k,die,amountOf);manifestationHeals("hero");}
      return acted;
    }
    // Magical Intervention (1 CP, enemy hero phase): the reacting army's first WIZARD or PRIEST (in id order) that can
    // banish an enemy manifestation, or whose best spell or prayer has at least a 40% chance at -1, makes one attempt.
    function magicalIntervention(){
      if(!spellsOn||!aosCommands)return;
      const z=other(active);
      if(z==="own"&&cfg.ownMagic===false)return;
      if(!canSpend(z,"Magical Intervention","hero",1,1))return;
      const priest=u=>[...kws(u)].some(x=>/^PRIEST\b/.test(x));
      const pick=live(z).filter(u=>!u.manifestation&&(wizard(u)||priest(u))).sort(leader).find(u=>{
        if(mansOn&&liveMans().some(m=>m.side!==z&&m.summoned!==turn&&!m.man.wildForm&&mDist(m,u.pos)<=30+1e-8))return true;
        const unit0=pieces.get(u.id).members[0]?.unit,name=unit0?.name,own0=magic.selfBonus?magic.selfBonus(unit0):{spell:0,prayer:0};
        return spellBook[z].some(sp=>sp.casters.includes(name)&&(sp.kind==="spell"?wizard(u)&&(magic.castOdds(sp.cv,own0.spell-1)?.cast||0)>=.4:
          priest(u)&&(magic.chantOdds(sp.cv,own0.prayer-1,u.ritual||0)?.thisTurn||0)>=.4));
      });
      if(!pick||!spend(z,"Magical Intervention","hero",1,1,pick))return;
      if(!castSpells(z,{caster:pick})){
        // nothing it could cast or target after all: the CP is not spent
        cp[z]+=1;ledger.pop();usedCommand.delete(z+"|Magical Intervention|"+turn+"|hero");usedCommand.delete("unit|"+pick.id+"|"+turn+"|hero");
      }
    }
    // A manifestation with weapons joins the replay as a group: it moves, charges, shoots and fights, can be attacked
    // and destroyed, has no control (Control counts as 0) and is never picked for commands or friendly spells.
    function fighter(m,k){
      const letter=k==="own"?o.side:o.side==="A"?"B":"A";
      // M9: a manifestation whose parts are each armed attacks with every part (Attacks summed over the parts)
      const np=m.man.armedParts?(m.parts||[]).length:1;
      const g0=E.units({game:"aos",match:{found:[{unit:manRules.armParts(m.man.unit,np),models:1}]},side:letter})[0];
      const g=g0&&{...g0,static:false,move:m.man.move,allocation:g0.allocation.map(x=>({...x,oc:0})),oc:0};
      const wounds=g&&E.health(g);
      if(!wounds){checks.add(m.id+" "+m.name+" · its profile could not be read, so its weapons are not played.");return;}
      pieces.set(m.id,g);listed.set(m.id,g);
      const t={id:m.id,side:k,name:m.name,key:[letter,"manifestation",m.id],models:1,oc:0,move:m.man.move,shocked:false,rapid:false,
        melee:g.melee,ranged:g.ranged,range:g.maxRange,points:0,wounds,max:wounds,pos:copy(m.pos),goal:null,manifestation:true,moved:true};
      units.push(t);available.push(t);m.token=t;
    }
    // Banish Manifestation: an enemy manifestation within 30" not summoned this turn, each at most once per turn;
    // the one with the lowest banishment value first. 2D6 + (enemy manifestations on the battlefield - 1).
    // M3: cfg.decline entries naming a spell, prayer, SUMMON spell or "Banish Manifestation" turn it down for that
    // side and turn (the caster then makes its next-best attempt); logged once as declined at 0 CP.
    function declinedMagic(k,name){
      if(!decline.some(d=>d&&d.side===k&&d.command===name&&+d.turn===turn))return false;
      const key=k+"|"+name+"|"+turn+"|magic";
      if(!declinedLog.has(key)){declinedLog.add(key);ledger.push({side:k,command:name,cost:0,phase:"hero",declined:true,magic:true});}
      return true;
    }
    function banish(u,k,banished,die,MI=""){
      if(declinedMagic(k,"Banish Manifestation"))return false;
      const foes=liveMans().filter(m=>m.side!==k);
      const pick=foes.filter(m=>!banished.has(m.id)&&m.summoned!==turn&&!m.man.wildForm&&mDist(m,u.pos)<=30+1e-8)
        .sort((a,b)=>a.man.banish-b.man.banish||pointDistance(u.pos,a.pos)-pointDistance(u.pos,b.pos)||a.id.localeCompare(b.id))[0];
      if(!pick)return false;
      banished.add(pick.id);
      const dice=[die(u,"banish-"+pick.id,0),die(u,"banish-"+pick.id,1)],bonus=foes.length-1,total=dice[0]+dice[1]+bonus;
      const ok=total>=pick.man.banish,p=manRules&&magic.banishOdds(pick.man.banish,bonus);
      if(ok){pick.gone=turn;if(pick.token){pick.token.pos=null;pick.token.removed="Banished in turn "+turn;}}
      describe("spell",u,"Banish Manifestation"+(MI?" (Magical Intervention)":"")+" → "+pick.id+" "+pick.name+" (banishment "+pick.man.banish+"+, "+Math.round((p||0)*100)+"% before rolling) · rolled "+dice.join(" + ")+
        (bonus?" + "+bonus+" for the other enemy manifestation"+(bonus===1?"":"s"):"")+(ok?": banished and removed from play.":": not banished.")+
        " Used instead of a "+(wizard(u)?"spell":"prayer")+".",{magic:"banish",spell:"Banish Manifestation",target:pick.id,dice,bonus,banished:ok,odds:p,...(MI?{intervention:true}:{})});
      return true;
    }
    // M6: healing by the active army's manifestations in a phase: a friendly unit within range (the most damaged), or itself.
    function manifestationHeals(phase){
      if(!mansOn)return;
      const k=active;
      for(const m of liveMans().filter(x=>x.side===k))for(const [i,x] of m.man.heals.filter(h=>h.phase===phase).entries()){
        const src={id:m.id,key:["manifestation",m.id],pos:m.pos};
        const w=x.self?m.token:live(k).filter(v=>!v.manifestation&&mDist(m,v.pos)<=x.range+1e-8).map(v=>({v,d:damagedPoints(v)})).filter(z=>z.d>0).sort((a,b)=>b.d-a.d||leader(a.v,b.v))[0]?.v;
        if(!w||!on(w)||!damagedPoints(w))continue;
        const amount=/^\d+$/.test(x.amount)?+x.amount:1+Math.floor(draw(seed,turn,src.key,"heal-"+x.name,i)*(x.amount==="D3"?3:6)),h=heal(w,amount);
        describe("spell",src,m.name+" · "+x.name+": Heal ("+x.amount+(x.amount!==String(amount)?", rolled "+amount:"")+") "+(x.self?"itself":w.id+" "+w.name)+", "+h+" damage point"+(h===1?"":"s")+" removed.",
          {magic:"manifestation",spell:x.name,manifestation:m.id,target:w.id,healed:h});
      }
    }
    // Hero-phase mortal damage from the active army's manifestations (owner's hero phase; the data has no Your/Enemy timing).
    function manifestationPulses(k,die,amountOf){
      const z=other(k);
      for(const m of liveMans().filter(x=>x.side===k))for(const p of m.man.pulses.filter(x=>!x.combat)){
        if(p.when==="new"&&m.summoned!==turn||p.when==="old"&&m.summoned===turn)continue;
        if(p.perPart){perPartPulse(m,p,k,die);continue;}
        const src={id:m.id,key:["manifestation",m.id],pos:m.pos},tag="pulse-"+p.name;
        const targets=live(z).filter(v=>mDist(m,v.pos)<=p.range+1e-8).sort(leader),bits=[];
        let dealt=0;
        for(const v of targets){
          const r=die(src,tag,v.id,p.sides);
          if(r<p.need){bits.push(v.id+" rolled "+r);continue;}
          const amount=p.amount==="ROLL"?r:amountOf(src,tag+"-amt",p.amount,v.id),hit=inflict(k,src,v,amount,tag+"-"+v.id);dealt+=hit.damage;
          bits.push(v.id+" rolled "+r+": "+amount+" mortal damage"+(hit.saved?", "+hit.saved+" saved by ward "+hit.ward+"+":"")+", "+hit.damage+" dealt"+(hit.destroyed?", "+hit.destroyed+" slain":""));
        }
        describe("spell",src,m.name+" · "+p.name+": "+(targets.length?bits.join("; "):"no enemy unit within "+p.range+"\u2033")+".",
          {magic:"manifestation",spell:p.name,manifestation:m.id,damage:dealt,targets:targets.map(v=>v.id)});
      }
    }
    // N2: one enemy unit within range of each part (each unit once; the closest unpicked one, by id), D3, on the
    // stated roll mortal damage equal to the roll.
    function perPartPulse(m,p,k,die){
      const z=other(k),src={id:m.id,key:["manifestation",m.id],pos:m.pos},tag="part-"+p.name,picked=new Set(),bits=[];let dealt=0;
      for(const [i,q] of (m.parts||[m.pos]).entries()){
        const v=live(z).filter(v=>!picked.has(v.id)&&pointDistance(q,v.pos)<=p.range+1e-8).sort((a,b)=>pointDistance(q,a.pos)-pointDistance(q,b.pos)||leader(a,b))[0];
        if(!v)continue;picked.add(v.id);
        const r=die(src,tag,v.id,3);
        if(r<p.need){bits.push("part "+(i+1)+": "+v.id+" rolled "+r);continue;}
        const hit=inflict(k,src,v,r,tag+"-"+v.id);dealt+=hit.damage;
        bits.push("part "+(i+1)+": "+v.id+" rolled "+r+": "+r+" mortal damage"+(hit.saved?", "+hit.saved+" saved by ward "+hit.ward+"+":"")+", "+hit.damage+" dealt"+(hit.destroyed?", "+hit.destroyed+" slain":""));
      }
      describe("spell",src,m.name+" · "+p.name+": "+(bits.length?bits.join("; "):"no enemy unit within "+p.range+"\u2033 of any part")+".",
        {magic:"manifestation",spell:p.name,manifestation:m.id,damage:dealt,targets:[...picked]});
    }
    // N2: in its army's movement phase, a manifestation that can set one part up again near the other moves the part
    // farther from the enemy to the spot (within the stated distance of the other part) closest to an enemy unit,
    // then rolls for each enemy unit near it when the ability says so.
    function manifestationHops(){
      if(!mansOn)return;
      const k=active,z=other(k);
      for(const m of liveMans().filter(x=>x.side===k&&x.man.hops.length&&(x.parts||[]).length>1&&x.summoned!==turn))for(const h of m.man.hops){
        const foes=live(z);if(!foes.length)continue;
        const near=q=>Math.min(...foes.map(v=>pointDistance(q,v.pos)));
        const order=m.parts.map((q,i)=>({i,d:near(q)})).sort((a,b)=>b.d-a.d),i=order[0].i,stay=m.parts.filter((_,j)=>j!==i);
        const spot=manRules.place({caster:stay[0],range:h.gap,away:h.away,minEnemy:h.away!=null?h.away:1,enemies:foes,friends:live(k),markers,graph,aim:"enemy",reach:0,side:k,
          taken:stay,layout:{rule:"each",gap:h.gap},free:true});
        if(!spot||near(spot)>=near(m.parts[i])-1e-8)continue;
        const from=m.parts[i];m.parts[i]=copy(spot);if(i===0){m.pos=copy(spot);if(m.token)m.token.pos=copy(spot);}
        moves.push({id:m.id,points:[copy(from),copy(spot)],kind:"manifestation",distance:pointDistance(from,spot),setUp:true});
        const src={id:m.id,key:["manifestation",m.id],pos:spot},bits=[];let dealt=0;
        if(h.dmg)for(const v of foes.filter(v=>pointDistance(spot,v.pos)<=h.dmg.range+1e-8).sort(leader)){
          const r=1+Math.floor(draw(seed,turn,src.key,"hop-"+h.name,v.id.length+v.id.charCodeAt(v.id.length-1))*3);
          if(r<h.dmg.need){bits.push(v.id+" rolled "+r);continue;}
          const hit=inflict(k,src,v,r,"hop-"+h.name+"-"+v.id);dealt+=hit.damage;
          if(h.stomp&&on(v)){v.stomped={side:k,from:turn,name:h.stomp};}
          bits.push(v.id+" rolled "+r+": "+r+" mortal damage"+(hit.saved?", "+hit.saved+" saved by ward "+hit.ward+"+":"")+", "+hit.damage+" dealt"+(hit.destroyed?", "+hit.destroyed+" slain":"")+(h.stomp&&on(v)?", "+h.stomp+" (1 fewer charge dice until "+label(k)+"'s next turn)":""));
        }
        describe("spell",src,m.name+" · "+h.name+": part "+(i+1)+" set up again at "+spot.map(n=>places(n)+"\u2033").join(", ")+" (within "+h.gap+"\u2033 of the other part)"+
          (h.dmg?(bits.length?"; "+bits.join("; "):"; no enemy unit within "+h.dmg.range+"\u2033"):"")+".",{magic:"manifestation",spell:h.name,manifestation:m.id,part:i+1,damage:dealt,pos:copy(spot)});
      }
    }
    // N2: a teleport manifestation sets one friendly unit up again by its other part, before the movement phase's
    // moves: the unit (not in combat, wholly within range of one part) whose route to its closest marker not held by
    // its army gets shorter by more than its Move. A unit set up this way makes no normal move that phase (policy).
    function bridgeTeleports(){
      if(!mansOn)return;
      const k=active,z=other(k),bans=setupBans(k);
      for(const m of liveMans().filter(x=>x.side===k&&x.man.bridge&&(x.parts||[]).length>1&&x.summoned!==turn)){
        const B=m.man.bridge,goalsOf=u=>markers.filter(x=>x.owner!==k);
        let best=null;
        for(const u of live(k).filter(u=>!u.manifestation&&!engaged(u).length&&u.teleported!==turn&&u.ran!==turn)){
          const a=m.parts.findIndex(q=>pointDistance(q,u.pos)<=B.from-1+1e-8);if(a<0)continue;
          const q=m.parts[a===0?1:0],gs=goalsOf(u);if(!gs.length)continue;
          const routeTo=p=>Math.min(...gs.map(g=>graph.route(p,g.pos)?.distance??Infinity));
          const now=routeTo(u.pos);
          for(let x=Math.ceil(q[0]-B.to);x<=q[0]+B.to;x++)for(let y=Math.ceil(q[1]-B.to);y<=q[1]+B.to;y++){
            const p=[x,y];
            if(pointDistance(p,q)>B.to-1+1e-8||!graph.valid(p)||live(z).some(v=>pointDistance(p,v.pos)<=B.away+1e-8)||
              units.some(w=>w!==u&&on(w)&&pointDistance(p,w.pos)<=1+1e-8)||bans.some(b=>pointDistance(p,b.pos)<=b.range+1e-8))continue;
            const gain=now-routeTo(p);
            if(gain>u.move+1e-8&&(!best||gain>best.gain+1e-9))best={u,p,gain};
          }
        }
        if(!best)continue;
        const {u,p}=best,from=copy(u.pos);
        u.pos=copy(p);u.moved=true;u.teleported=turn;
        moves.push({id:u.id,points:[from,copy(p)],kind:"teleport",distance:pointDistance(from,p),setUp:true});
        describe("spell",{id:m.id},m.name+" · "+B.name+": "+u.id+" "+u.name+" is set up again at "+p.map(n=>places(n)+"\u2033").join(", ")+
          " (wholly within "+B.to+"\u2033 of the other part, more than "+B.away+"\u2033 from enemy units), "+places(best.gain)+"\u2033 closer to a marker; no normal move this phase.",
          {magic:"manifestation",spell:B.name,manifestation:m.id,target:u.id,gain:best.gain,pos:copy(p)});
      }
    }
    // N2: points where side k's units cannot be set up ("Enemy units cannot be set up within N\u2033 of either part")
    function setupBans(k){
      return mansOn?liveMans().filter(m=>m.side!==k&&m.man.noSetup).flatMap(m=>(m.parts||[m.pos]).map(pos=>({pos,range:m.man.noSetup.range,name:m.name}))):[];
    }
    // M8: end-of-turn mortal damage from a manifestation that fights, on the enemy unit in combat with it that it hurts most.
    function manifestationCombatPulses(){
      if(!mansOn)return;
      const k=active;
      for(const m of liveMans().filter(x=>x.side===k&&x.token&&on(x.token)))for(const [i,p] of m.man.pulses.filter(x=>x.combat).entries()){
        const v=engaged(m.token).filter(on).sort(leader)[0];
        const src={id:m.id,key:["manifestation",m.id],pos:m.pos},tag="endpulse-"+p.name;
        if(!v){describe("spell",src,m.name+" · "+p.name+": no enemy unit in combat with it.",{magic:"manifestation",spell:p.name,manifestation:m.id,damage:0,targets:[]});continue;}
        const amount=/^\d+$/.test(p.amount)?+p.amount:1+Math.floor(draw(seed,turn,src.key,tag,i)*(p.amount==="D3"?3:6)),hit=inflict(k,src,v,amount,tag+"-"+v.id);
        describe("spell",src,m.name+" · "+p.name+" (end of turn): "+v.id+" "+v.name+" takes "+amount+(p.amount!==String(amount)?" ("+p.amount+")":"")+" mortal damage"+
          (hit.saved?", "+hit.saved+" saved by ward "+hit.ward+"+":"")+", "+hit.damage+" dealt"+(hit.destroyed?", "+hit.destroyed+" slain":"")+".",
          {magic:"manifestation",spell:p.name,manifestation:m.id,damage:hit.damage,targets:[v.id]});
      }
    }
    // Manifestations with a Move go up to it in their army's movement phase, toward what their effects need,
    // never ending in combat range of an enemy unit (moved as a unit, 7.0).
    function manifestationMoves(){
      if(!mansOn)return;
      const k=active,z=other(k);
      for(const m of liveMans().filter(x=>x.side===k&&x.man.move>0)){
        // set up this turn: no move this movement phase (24.0), but one that fights may still charge
        if(m.summoned===turn||m.token&&engaged(m.token).length)continue;
        let goal=null;
        if(m.man.aim==="marker")goal=markers.filter(x=>x.owner!==k).sort((a,b)=>(b.owner!=="neutral")-(a.owner!=="neutral")||pointDistance(m.pos,a.pos)-pointDistance(m.pos,b.pos))[0]?.pos;
        else if(m.man.aim==="friendly"){const fs=live(k).filter(w=>m.man.auras.some(a=>a.side==="friendly"&&fitsU(w,a.kw,a.not)));goal=closest(fs,w=>pointDistance(m.pos,w.pos))?.pos;}
        else goal=closest(live(z),v=>pointDistance(m.pos,v.pos))?.pos;
        if(!goal)continue;
        const path=graph.route(m.pos,goal);if(!path||path.distance<1+1e-8)continue;
        let t=travel(path,Math.min(m.man.move,path.distance-1),live(z),reach);
        // M9: the parts move with it, keeping their spacing; shorter if a part would end off the board, in solid terrain or in an enemy's combat range
        const ok=e=>{const dx=e[0]-m.pos[0],dy=e[1]-m.pos[1];return (m.parts||[]).slice(1).every(p=>{const q=[p[0]+dx,p[1]+dy];return graph.valid(q)&&live(z).every(v=>pointDistance(q,v.pos)>reach+1e-7);});};
        for(let b=Math.min(m.man.move,path.distance-1);b>0&&!ok(t.points.at(-1));b=Math.floor(b-1))t=travel(path,b,live(z),reach);
        if(t.distance<1e-8||!ok(t.points.at(-1)))continue;
        shiftParts(m,t.points.at(-1));if(m.token){m.token.pos=copy(m.pos);m.token.moved=true;}
        moves.push({id:m.id,points:t.points,kind:"manifestation",distance:t.distance});
        describe("spell",{id:m.id},m.name+" moves "+places(t.distance)+"\u2033 toward "+(m.man.aim==="marker"?"a marker it does not hold":m.man.aim==="friendly"?"the friendly units its ability covers":"the closest enemy unit")+
          (t.blocker?", stopping outside combat range of "+t.blocker:"")+".",{magic:"manifestation",manifestation:m.id,distance:t.distance});
      }
    }
    // Damage points on the unit now: only the damaged model's (slain models do not come back by healing).
    function damagedPoints(u){const h=healthOf(u);return h==null||!u.models?0:Math.max(0,u.models*h-u.wounds);}
    function heal(u,amount){const d=damagedPoints(u),n=Math.min(d,amount);if(n>0){u.wounds+=n;sync(u);}return n;}
    function healthOf(u){const a=pieces.get(u.id)?.allocation;return Array.isArray(a)&&a.length&&a.every(x=>x?.wounds===a[0].wounds)?a[0].wounds:null;}
    function powerThrough(){
      if(!aosCommands||cp[active]<1)return;
      const options=[];
      for(const u of live(active)){
        if(!u.charged)continue;
        const h=healthOf(u);if(h==null)continue;
        for(const v of engaged(u)){const hv=healthOf(v);if(hv!=null&&hv<h)options.push({u,v});}
      }
      if(!options.length)return;
      options.sort((a,b)=>a.v.wounds-b.v.wounds||leader(a.u,b.u)||leader(a.v,b.v));
      const {u,v}=options[0];
      if(!spend(active,"Power Through","end",1,0,u))return;
      const roll=1+Math.floor(draw(seed,turn,u.key,"power-through")*3);
      const ward=pieces.get(v.id)?.defence?.target?.fnp||null;
      const saved=ward?Array.from({length:roll},(_,i)=>1+Math.floor(draw(seed,turn,u.key,"power-ward",i)*6)).filter(d=>d>=ward).length:0;
      const fighting=engaged(u),damage=Math.min(v.wounds,roll-saved),before=remainingEntries(v),previous=v.models;
      v.wounds-=damage;sync(v);
      const destroyed=before.size-remainingEntries(v).size;
      if(destroyed&&!v.manifestation){
        const e=witnessed[active];e.kills+=destroyed;
        if(v.startedOn)e.startedObjectiveKill=1;
        if(v.startedCentre)e.startedCentralKill=1;
        if(v.startedOn||markers.some(m=>cost(u,m)<=3))e.objectiveKill=1;
      }
      // The move: up to Move toward the unit's marker, ending in combat range of a unit it was fighting
      // and not in combat range of any other enemy. The longest such step on the route is taken.
      let moved=0,moveText=" Stays in place (no move ends in combat range of the units it was fighting).";
      const still=fighting.filter(x=>on(x)),m=goals.get(u.goal),others=live(other(active)).filter(x=>!still.includes(x));
      const path=still.length&&m?graph.route(u.pos,m.pos):null;
      if(path&&path.distance>1e-8){
        for(let budget=Math.min(u.move,path.distance);budget>.25;budget-=.5){
          const t=travel(path,budget,others,reach),end=t.points.at(-1);
          if(t.distance>1e-8&&still.some(x=>pointDistance(end,x.pos)<=reach+1e-7&&graph.visible(end,x.pos))&&
            others.every(x=>pointDistance(end,x.pos)>reach+1e-7)){
            const was=u.moved;shift(u,t,"power-through");u.moved=was;moved=t.distance;
            moveText=" Moved "+places(moved)+"″ toward "+m.id+", still in combat.";break;
          }
        }
      }else if(!still.length)moveText=" No unit it was fighting is left, so it does not move.";
      describe("command",u,"Power Through (1 CP) → "+v.id+" "+v.name+" · D3 rolled "+roll+
        (ward?", ward "+ward+"+ saved "+saved:"")+": "+damage+" mortal damage, "+(previous-v.models)+" models lost"+
        (v.models?" ("+v.wounds+" wounds left).":" · group destroyed.")+moveText,
        {target:v.id,command:"Power Through",cost:1,roll,saved,damage,lost:previous-v.models,destroyed:!v.models,moved});
    }
    // N5: at the end of side k's turn, the next tactic on each of its cards, when its conditions are met.
    function battleTactics(k){
      tacticTurn[k]=null;
      if(!tacticsOn)return;
      const z=other(k),seized=round>1&&leadOf(round)===k&&leadOf(round-1)!==k&&turn%2===1;
      const zones=k==="own"?board.zones:{own:board.zones.enemy,enemy:board.zones.own},inside=o.boardDeps?.bdIn||(typeof bdIn!=="undefined"?bdIn:null);
      const res={done:0,unknown:[]};tacticTurn[k]=res;
      if(!cardsOf[k].length)return;
      if(seized){describe("tactic",null,label(k)+" seized the initiative this turn, so no battle tactics can be completed.",{side:k,seized:true});return;}
      const hero=u=>kws(u).has("HERO");
      // the fugitive (Burning for Vengeance): the enemy HERO with the most points, picked once (policy)
      if(!(k in fugitive))fugitive[k]=units.filter(u=>u.side===z&&!u.manifestation&&hero(u)).sort((a,b)=>(b.points||0)-(a.points||0)||leader(a,b))[0]?.id||null;
      const fug=fugitive[k]?units.find(u=>u.id===fugitive[k]):null;
      const ctx={side:k,units:{own:live(k).filter(u=>!u.manifestation),enemy:live(z).filter(u=>!u.manifestation)},hero,inCombat:u=>engaged(u).length>0,
        setUp:u=>u.arrived===turn||u.teleported===turn,moved:u=>!!u.moved,charged:u=>!!u.charged,markers,startOwner:id=>markers.find(m=>m.id===id)?.previous,
        inside,zones,width:board.width,height:board.height,destroyed:{own:witnessed[z].kills,enemy:witnessed[k].kills},
        slainHeroes:heroesAtStart[k].some(id=>{const u=units.find(x=>x.id===id);return u&&!(u.models>0);}),
        fugitive:fug&&on(fug)?fug:null,rescue:witnessed[k].rescue,reach,visible:(a,b)=>graph.visible(a,b)};
      for(const c of cardsOf[k]){
        const t=tacticsLib.next(c,c.done);if(!t)continue;
        const r=inside?tacticsLib.check(t[1],ctx):{met:null,why:"territories could not be read"};
        if(r.met===null){res.unknown.push(c.name+": "+t[1]+" ("+r.why+")");continue;}
        if(r.met){c.done++;res.done++;describe("tactic",null,label(k)+" completed "+t[0]+" · "+t[1]+" ("+c.name+"): "+t[2]+" +5 VP.",{side:k,card:c.name,tactic:t[1],level:t[0]});}
      }
    }
    function score(k,window){
      const mission=aos?board.name:o[k+"Mission"];
      const tt=window==="own-end"&&tacticTurn[k]?tacticTurn[k]:null;
      const input={mission,side:k,round,window,priorRound:roundVP[k],priorTotal:vp[k],events:{...witnessed[k]},tactics:tt?tt.done:null,...(tt?{replayTactics:true}:{}),...(tt&&tt.unknown.length?{tacticsUnknown:tt.unknown}:{})};
      const result=scoring.score({game:o.game,deck:o.deck,markers,...input});
      if(!result.active)return;
      awards.push({side:k,window,label:phaseNames[window],mission,input,...result});
      vp[k]+=result.points;roundVP[k]+=result.points;open[k]||=result.open;
    }
    function next(){
      if(turn>=10)return null;
      const starting=turn%2===0;
      const lost=[];
      if(starting){roundVP.own=roundVP.enemy=0;round++;
        // Core 24.1: units set up in reserve by a DEPLOY ability and still there at the start of round four are destroyed.
        if(aosArrive&&round===4)for(const u of available.filter(x=>x.waiting==="reserves"&&x.arrival&&x.arrival.deploy&&!x.arrival.keeps)){
          u.waiting=null;u.excluded="Destroyed: still in reserve at the start of battle round four (core rule 24.1)";lost.push(u);
        }
        if(aosCommands)for(const k of sides)cp[k]=4+(vp[k]<vp[other(k)]?1:0)+(aux[k]<aux[other(k)]?1:0);}
      active=starting?leadOf(round):other(leadOf(round));
      turn++;events=[];awards=[];moves=[];ledger=[];
      if(spellsOn)expire();
      for(const u of lost){describe("destroyed",u,u.excluded+".",{reserve:true});checks.add(u.id+" "+u.name+" · "+u.excluded+".");}
      for(const m of markers)m.previous=m.owner;
      for(const k of sides){
        witnessed[k]={kills:0,previousLosses:losses[k],startedObjectiveKill:0,startedCentralKill:0,objectiveKill:0,rescue:0};
        if(tacticsOn)heroesAtStart[k]=live(k).filter(u=>!u.manifestation&&kws(u).has("HERO")).map(u=>u.id);
        for(const u of live(k)){
          u.startedOn=markers.some(m=>cost(u,m)<=3);
          u.startedCentre=markers.some(m=>m.kind==="centre"&&cost(u,m)<=3);
          u.hold=u.charged=u.moved=u.noCharge=u.rapid=false;
          if(tacticsOn)u.engagedStart=engaged(u).length>0;
          // A hold starts when the group takes its movement decision and
          // lasts for the rest of this round, including any later reaction.
          if(starting)u.orderedHold=false;
        }
      }
      if(active==="own"&&order.id&&order.round===round&&!live(active).some(u=>u.id===order.id))
        describe("missed",{id:order.id},"The ordered group was already destroyed.",{order:"blocked"});
      if(!aos){commandPhase();command=position();}
      score(active,"command");
      if(aos)for(const k of [active,other(active)])rally(k);
      if(aos){castSpells();magicalIntervention();}
      disembark("tactical");if(aos)bridgeTeleports();move();if(aos){manifestationMoves();manifestationHops();manifestationHeals("movement");redeploy();}disembark("rapid");arrivals();if(!aos){overwatch();rapidIngress();smokescreen();explosives();}shoot();if(aos)coveringFire();charges();if(aos)counterCharge();
      if(!aos)react();
      fight();
      if(aos){powerThrough();manifestationCombatPulses();manifestationHeals("end");}
      captureNow();
      if(aos)battleTactics(active);
      score(active,"own-end");score(other(active),"opponent-end");
      if(turn===10)for(const k of sides)score(k,"battle-end");
      losses={own:witnessed.enemy.kills,enemy:witnessed.own.kills};
      return record();
    }
    // layout: the casualty order at that point in the battle (a unit keeps its listed order until Precision changes it)
    function models(id,wounds,layout){
      const g=layout==null?listed.get(id):layouts[layout],left=g&&E.alive(g,wounds);
      return left?g.allocation.slice(g.models-left.models).map(s=>({name:s.name||g.members[s.index].unit.name,oc:s.oc})):[];
    }
    return {board,terrain,seed,first,priority:aos?{1:first,2:leadOf(2),3:leadOf(3),4:leadOf(4),5:leadOf(5)}:null,frames,next,deck:o.deck,models};
  }
  const api={draw,create,capture,travel};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundGame=api;
})(typeof globalThis!=="undefined"?globalThis:this);
