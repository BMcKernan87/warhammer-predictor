/* Ranked move candidates: for each side and each decision window (deployment, reserves,
 * rounds 1, 2, 3 and 4-5), the moves the page can name from facts it already computes
 * (Army breakdown, Rules in play), each with the factors behind its place in the list.
 *
 * What this is: a menu of plausible, rules-respecting options with the evidence for each,
 * ordered by a transparent points heuristic (every factor and its weight is shown). Pip then
 * ranks them with probabilities and reasons in its answer, and the page checks Pip's ranking.
 * What it is not: a game engine. Positions, line of sight, terrain, dice outcomes and the
 * opponent's earlier choices are not simulated, and the page order is not validated against
 * real games (see docs/DATA.md "Ranked move suggestions").
 *
 * Works for 40K (army_breakdown.js + rules_in_play.js facts) and Age of Sigmar
 * (WHAoS.ab / WHAoS.rip facts). In Node pass the facts in; nothing here reads the DOM.
 */
(function(root){
  "use strict";
  const VERSION="move-candidates.v1";
  const SHARE=0.25;            // a "kill" here: one activation removes 25%+ of the target's wounds on average (same threshold as Army breakdown)
  const MAX_PER_WINDOW=5;
  const WINDOWS=[
    {key:"deploy",round:0,label:"Deployment"},
    {key:"reserves",round:0,label:"Reserves"},
    {key:"r1",round:1,label:"Round 1"},
    {key:"r2",round:2,label:"Round 2"},
    {key:"r3",round:3,label:"Round 3"},
    {key:"late",round:4,label:"Rounds 4-5"}];
  // The weights of the page order. They are a stated heuristic, not fitted to games.
  const W={
    enemyReach:1.5,       // per enemy kill piece (25%+ off one of your units) that can reach your deployment zone in round 1
    reachCap:6,           // most points the round-1 reach factor can add
    goingSecond:2,        // you take the first hit
    forwardUnit:2,        // per Scouts/Infiltrators unit
    vp:1,                 // per primary VP the opening-tempo table allows in that round (upper bound)
    objective:2,          // per objective in range on arrival from reserves
    killShare:5,          // x share of the target's wounds removed in one activation (capped at 1)
    targetKey:6,          // x the target's share of its army's damage output
    chargeP:4,            // x chance of the charge that delivers it
    precisionP:6,         // x chance to kill the character in one activation
    secondaryPiece:1.5,   // per spare piece for a secondary card the list can work
    holder:0.25,          // per point of Objective Control (40K) / Control (AoS) on the holding units
    holderCap:5,          // most points any Control factor can add
    durable:0.1,          // per effective wound the holding units soak
    needsEnemy:1,         // taken off a round-2 or round-3 option that works only if its target comes forward
    spellShare:5,         // AoS: x share of the target's wounds a spell's mortal damage removes, times its chance to go off
    spellRead:2,          // AoS: x chance to go off, for a spell or prayer whose effect the attack calculator reads
    summon:2,             // AoS: x chance to go off, for a manifestation summoned
    base:1};
  const r1=v=>Math.round(v*10)/10;
  const pct=v=>v==null?"?":Math.round(v*100)+"%";
  const other=s=>s==="A"?"B":"A";
  const uniq=a=>[...new Set(a)];

  // ---------------------------------------------------------------- geometry (40K)
  // Shortest distance between the two deployment zones on a 40K card: the closest pair of
  // points always includes a vertex of one polygon, so vertex-to-zone distances suffice.
  function deployGap(lay,deps){
    const D=deps&&deps.deployments,R=deps&&deps.rip;
    if(!D||!R||!R.zoneDist||!lay)return null;
    const key=Object.keys(D).find(n=>String(lay).toLowerCase().includes(n.toLowerCase()));
    if(!key)return null;
    const c=D[key];
    let m=Infinity;
    for(const [z1,z2] of [[c.A,c.D],[c.D,c.A]])for(const [x,y] of z1.poly)m=Math.min(m,R.zoneDist(z2,x,y));
    return Number.isFinite(m)?Math.round(m*10)/10:null;
  }

  // ---------------------------------------------------------------- normalised model
  /* One shape for both games:
   * side: {units:[{id,ref,name,points,move,shoot,charge50,turn1Charge,deepStrike,forward,reserve,character,holder,actionDoer,screen,control,absorbed,keyShare,melee}],
   *        kills:[{attacker,attackerId,target,targetId,share,targetKey,targetHolder}], precision:[{attacker,weapon,character,p}],
   *        tempo:{first:{R1,R2},second:{R1,R2}}|null, reserveRows:[{unit,id,objectives,charge}], strategic:{objectives}|null, fit:[{card,status,pieces}]} */
  function model40k(AB,RIP,setup,deps={}){
    if(!AB||!AB.A||!AB.B||!AB.units)return null;
    const gap=deps.gap!=null?deps.gap:deployGap(setup&&setup.lay,deps);
    const out={game:"40k",gap,firstTurn:["A","B"].includes(setup&&setup.ft)?setup.ft:null};
    for(const s of ["A","B"]){
      const X=AB[s],O=AB[other(s)],U=AB.units[s]||[];
      const thr=Object.fromEntries(((X.threats&&X.threats.rows)||[]).map(r=>[r.id,r]));
      const tags=Object.fromEntries(((X.roles&&X.roles.units)||[]).map(r=>[r.id,r.tags||{}]));
      const eff=Object.fromEntries((X.efficiency||[]).map(e=>[e.id,e]));
      const key=Object.fromEntries((X.keyPieces||[]).filter(k=>k.part==="whole unit").map(k=>[k.id,k.share]));
      const oKey=Object.fromEntries((O.keyPieces||[]).filter(k=>k.part==="whole unit").map(k=>[k.id,k.share]));
      const oTags=Object.fromEntries(((O.roles&&O.roles.units)||[]).map(r=>[r.id,r.tags||{}]));
      const units=U.map(u=>{const t=thr[u.id]||{},g=tags[u.id]||{};
        return {id:u.id,ref:(u.refs||[]).map(r=>s+":U"+r).join("+")||null,name:u.name,points:u.points??null,move:u.move??t.move??null,
          shoot:t.shoot??null,charge50:t.charge50??null,turn1Charge:null,deepStrike:!!u.deepStrike,forward:!!(u.scouts||u.infiltrators),reserve:false,
          // Infiltrators start, and Scouts move before round 1, up to just over 8" from the enemy zone
          head:gap==null?0:u.infiltrators?Math.max(0,gap-8.01):u.scoutsMove?Math.max(0,Math.min(u.scoutsMove,gap-8.01)):0,
          character:!!(u.character&&u.lone),holder:!!g.holder,actionDoer:!!g.actionDoer,screen:!!g.screen,control:u.oc??null,
          absorbed:eff[u.id]?.absorbed??null,keyShare:key[u.id]??null,melee:t.charge50!=null};});
      const kills=[];
      for(const o of X.output||[])for(const v of o.vs||[])if(v.share!=null&&v.share>=SHARE)
        kills.push({attacker:o.name,attackerId:o.id,target:v.name,targetId:v.target,share:Math.min(1,v.share),targetKey:oKey[v.target]??0,targetHolder:!!(oTags[v.target]||{}).holder});
      const precision=((RIP&&RIP.precision&&RIP.precision.rows)||[]).filter(r=>r.attacker===s&&r.status==="exact"&&r.pCharacterDies>=SHARE)
        .map(r=>({attacker:r.attackerUnit,weapon:r.weapon,character:r.character,p:r.pCharacterDies}));
      let tempo=null;
      const T=RIP&&RIP.tempo;
      if(T&&T.status==="computed"){
        const br=ft=>T.branches[ft]&&T.branches[ft][s]?{R1:T.branches[ft][s].R1,R2:T.branches[ft][s].R2,mission:T.branches[ft][s].mission}:null;
        tempo={first:br(s),second:br(other(s))};
      }
      const res=X.reserves||(RIP&&RIP.reserves&&RIP.reserves[s])||null;
      const reserveRows=((res&&res.rows)||[]).filter(r=>(r.methods||[]).includes("deep-strike")).map(r=>({unit:r.unit,id:(units.find(x=>x.name===r.unit)||{}).id||null,objectives:r.objectives||[],charge:r.charge?r.charge.base:null}));
      const strategic=res&&res.strategic&&res.strategic.round2?{objectives:res.strategic.round2.objectives||[]}:null;
      const fit=((X.fit&&X.fit.rows)||[]).filter(r=>r.status==="spare"||r.status==="just enough").map(r=>({card:r.card,status:r.status,pieces:r.pieceNames||[]}));
      out[s]={units,kills,precision,tempo,reserveRows,strategic,fit};
    }
    return out;
  }
  function modelAoS(AB,RIP,setup){
    if(!AB||!AB.A||!AB.B)return null;
    const out={game:"aos",gap:AB.gap??null,firstTurn:["A","B"].includes(setup&&setup.ft)?setup.ft:null};
    for(const s of ["A","B"]){
      const X=AB[s],O=AB[other(s)],o=other(s);
      const share=Object.fromEntries((X.output||[]).map(x=>[x.id,x.outputShare??null]));
      const oShare=Object.fromEntries((O.output||[]).map(x=>[x.id,x.outputShare??null]));
      const oHold=new Set((O.units||[]).filter(u=>(u.tags||[]).includes("holder")||(u.control||0)>=10).map(u=>u.id));
      const reserveNames=new Set(((RIP&&RIP[s]&&RIP[s].reserve)||[]).map(x=>String(x).replace(/\s*\(.*$/,"")));
      const units=(X.units||[]).map(u=>{const t=u.threat||{};
        return {id:u.id,ref:s+":U"+String(u.id).replace(/^[AB]/,""),name:u.name,points:u.points??null,move:t.move??null,shoot:t.shoot??null,charge50:t.charge50??null,
          turn1Charge:u.turn1&&u.turn1.charge!=null?u.turn1.charge:null,deepStrike:false,forward:false,reserve:reserveNames.has(u.name)||!!(u.traits&&u.traits.reserve&&u.traits.reserve.length),
          character:!!u.hero,holder:(u.tags||[]).includes("holder")||(u.control||0)>=10,actionDoer:false,screen:(u.tags||[]).includes("screen"),control:u.control??null,
          absorbed:u.absorbs?Math.max(0,...Object.values(u.absorbs).map(a=>a&&a.value||0)):null,keyShare:share[u.id]??null,melee:t.charge50!=null};});
      const kills=[];
      for(const x of X.output||[])for(const v of x.vs||[])if(v.share!=null&&v.share>=SHARE){
        const t=(AB.units[o]||[]).find(y=>y.id===v.target);
        kills.push({attacker:x.name,attackerId:x.id,target:t?t.name:v.target,targetId:v.target,share:Math.min(1,v.share),targetKey:oShare[v.target]??0,targetHolder:oHold.has(v.target)});
      }
      out[s]={units,kills,precision:[],tempo:null,reserveRows:units.filter(u=>u.reserve).map(u=>({unit:u.name,id:u.id,objectives:null,charge:null})),strategic:null,fit:[],
        magic:magicRows(RIP,s,AB)};
    }
    return out;
  }
  /* AoS spells and prayers from Rules in play (aos_magic.js WHMagic.compute): the chance each goes off (a spell
   * against the enemy's unbind when it has a WIZARD, a prayer chanted this turn with no banked points), and what
   * the page reads of its effect: mortal damage on the best enemy target, modifiers the attack calculator applies,
   * or a manifestation summoned. Spells whose effect the page cannot read are left out. */
  function magicRows(RIP,s,AB){
    const G=RIP&&RIP.magic&&RIP.magic[s];if(!G||!Array.isArray(G.spells))return [];
    const o=other(s),hp={};
    for(const u of (RIP.units&&RIP.units[o])||[])hp[u.name]=(u.models||1)*(u.health||0)||null;
    for(const u of (AB&&AB[o]&&AB[o].units)||[])if(hp[u.name]==null&&u.wounds)hp[u.name]=u.wounds;
    const seen=new Set();
    return G.spells.filter(sp=>{const k=sp.kind+"|"+sp.name;if(!sp.odds||!(sp.casters||[]).length||seen.has(k))return false;seen.add(k);return true;}).map(sp=>{
      const p=sp.kind==="prayer"?sp.odds.thisTurn:(sp.vsUnbind!=null?sp.vsUnbind:sp.odds.cast);
      const m=sp.mortal&&sp.mortal.v>0?{target:sp.mortal.unit,v:sp.mortal.v,share:hp[sp.mortal.unit]?Math.min(1,sp.mortal.v/hp[sp.mortal.unit]):null}:null;
      return {name:sp.name,kind:sp.kind,cv:sp.cv??null,p:p??null,unbind:sp.kind==="spell"&&sp.vsUnbind!=null,casters:sp.casters.slice(0,3),
        range:sp.target&&sp.target.range!=null?sp.target.range:null,side:sp.target?sp.target.side||null:null,mortal:m,read:(sp.inCalc||[]).slice(0,2),summon:!!sp.summon};
    }).filter(x=>x.p!=null&&(x.mortal||x.read.length||x.summon));
  }

  // ---------------------------------------------------------------- candidates
  function cand(side,win,o){
    const factors=(o.factors||[]).filter(f=>f&&Number.isFinite(f.pts)&&Math.abs(f.pts)>=0.05).map(({cap,...f})=>({...f,pts:r1(cap?Math.min(W.holderCap,f.pts):f.pts)}));
    const score=r1(factors.reduce((t,f)=>t+f.pts,0));
    return {side,window:win.key,round:win.round,kind:o.kind,label:o.label,units:o.units||[],refs:o.refs||[],target:o.target||null,objectives:o.objectives||null,
      score,factors,reason:o.reason,tag:o.tag||"Maths"};
  }
  const reachesZone=(u,gap)=>gap!=null&&((u.shoot!=null&&u.shoot+(u.head||0)>=gap)||(u.charge50!=null&&u.charge50+(u.head||0)>=gap));
  /* Can u attack target by this round, both starting at the near edges of their zones on open ground? before: normal moves u
   * has already made. "yes" on its own moves, "meets" only if the target comes forward too, "no" even then, null when a
   * number is missing. shootOnly leaves charges out. */
  function inReach(M,u,target,before,shootOnly=false){
    const far=Math.max(u.shoot??-1,shootOnly?-1:u.charge50??-1);
    if(M.gap==null||u.move==null||far<0||u.reserve||u.deepStrike)return null;
    const own=far+(u.head||0)+before*u.move;
    return own>=M.gap?"yes":target&&target.move==null?null:own+(before+1)*((target&&target.move)||0)>=M.gap?"meets":"no";
  }
  const meets=(r,name)=>r==="meets"?{label:`only if ${name} comes forward`,pts:-W.needsEnemy}:null;
  const meetsText=(r,u,name,M)=>r==="meets"?` ${u.name} can't cross the ${M.gap}" gap alone by then, so this needs ${name} to come forward.`:"";
  const refsOf=(M,s,names)=>names.map(n=>(M[s].units.find(u=>u.name===n)||{}).ref).filter(Boolean);
  const fmtVP=r=>r?(r.lo===r.hi?String(r.lo):r.lo+"-"+r.hi):"?";
  // which tempo branch applies: the known first turn, else the better of the two (stated)
  function tempoFor(M,s){
    const T=M[s].tempo;if(!T)return null;
    if(M.firstTurn)return {b:M.firstTurn===s?T.first:T.second,note:M.firstTurn===s?"going first":"going second"};
    const a=T.first,b=T.second;if(!a||!b)return a?{b:a,note:"going first"}:b?{b,note:"going second"}:null;
    return (b.R1.hi>a.R1.hi)?{b,note:"if going second (first turn not entered)"}:{b:a,note:"if going first (first turn not entered)"};
  }
  function bestKillsBy(M,s,filter=()=>true){
    // one row per attacker: its most valuable target
    const by=new Map();
    for(const k of M[s].kills.filter(filter)){
      const v=k.share*W.killShare+k.targetKey*W.targetKey;
      const cur=by.get(k.attackerId);if(!cur||v>cur.v)by.set(k.attackerId,{k,v});
    }
    return [...by.values()].sort((a,b)=>b.v-a.v).map(x=>x.k);
  }

  function windowCandidates(M,s,win){
    const me=M[s],them=M[other(s)],o=other(s),L=[];
    const second=M.firstTurn?M.firstTurn!==s:null;
    // enemy units that reach your zone in round 1 AND can take 25%+ off one of your units
    const killers=new Set(them.kills.map(k=>k.attackerId));
    const enemyReach=M.gap!=null?them.units.filter(u=>killers.has(u.id)&&reachesZone(u,M.gap)):[];
    const reachPts=f=>Math.min(W.reachCap,enemyReach.length*W.enemyReach*f);
    const reachTxt=enemyReach.slice(0,4).map(u=>u.name).join(", ");
    const holders=me.units.filter(u=>u.holder).sort((a,b)=>(b.control||0)-(a.control||0));
    if(win.key==="deploy"){
      L.push(cand(s,win,{kind:"hold-back",label:"Deploy back, out of the enemy's round-1 reach",units:me.units.filter(u=>(u.keyShare||0)>=0.15).map(u=>u.name).slice(0,3),
        factors:[{label:`${enemyReach.length} enemy kill piece${enemyReach.length===1?"":"s"} can reach your deployment zone in round 1`,pts:reachPts(1)},
          second?{label:"you go second",pts:W.goingSecond}:null,{label:"base",pts:W.base}],
        reason:M.gap==null?"Keeps the key pieces safe; the gap between the zones is not known here, so round-1 reach is not counted."
          :enemyReach.length?`${reachTxt}${enemyReach.length>4?" and others":""} can reach your zone in round 1 (move plus range, or move plus a 50% charge, against a ${M.gap}" gap).`
          :`No enemy kill piece reaches your zone in round 1 on move plus range or a 50% charge (${M.gap}" gap), so hiding costs tempo for little safety.`}));
      const fwd=me.units.filter(u=>u.forward);
      if(fwd.length)L.push(cand(s,win,{kind:"forward",label:"Push forward with Scouts and Infiltrators",units:fwd.map(u=>u.name),refs:fwd.map(u=>u.ref).filter(Boolean),
        factors:[{label:`${fwd.length} unit${fwd.length>1?"s":""} with Scouts or Infiltrators`,pts:fwd.length*W.forwardUnit},second?{label:"you go second: forward units take the first hit",pts:-W.goingSecond}:null],
        reason:`${fwd.map(u=>u.name).join(", ")} can set up forward before the game starts, to take ground or screen.`,tag:"Rule"}));
      const tp=tempoFor(M,s);
      if(tp&&tp.b){
        L.push(cand(s,win,{kind:"objectives",label:"Deploy to contest objectives early",units:holders.slice(0,3).map(u=>u.name),refs:holders.slice(0,3).map(u=>u.ref).filter(Boolean),
          factors:[{label:`round-1 primary up to ${tp.b.R1.hi} VP (${tp.note})`,pts:tp.b.R1.hi*W.vp},{label:`round-2 primary up to ${tp.b.R2.hi} VP`,pts:tp.b.R2.hi*W.vp*0.5}],
          reason:`Opening tempo: ${tp.b.mission}, round 1 ${fmtVP(tp.b.R1)} VP and round 2 ${fmtVP(tp.b.R2)} VP from objectives ${tp.note}.`}));
      }else if(holders.length){
        L.push(cand(s,win,{kind:"objectives",label:"Deploy the holders where they reach objectives first",units:holders.slice(0,3).map(u=>u.name),refs:holders.slice(0,3).map(u=>u.ref).filter(Boolean),
          factors:[{label:"Control on the best three holders",pts:holders.slice(0,3).reduce((t,u)=>t+(u.control||0),0)*W.holder,cap:true}],
          reason:`${holders.slice(0,3).map(u=>u.name+(u.control!=null?" ("+u.control+")":"")).join(", ")} carry the most objective control.`}));
      }
      const bait=me.units.filter(u=>u.screen).slice(0,2);
      if(bait.length&&enemyReach.length)L.push(cand(s,win,{kind:"screen",label:"Screen the front so round-1 threats hit cheap units",units:bait.map(u=>u.name),refs:bait.map(u=>u.ref).filter(Boolean),
        factors:[{label:"enemy round-1 reach",pts:reachPts(0.6)},{label:`${bait.length} screening unit${bait.length>1?"s":""}`,pts:bait.length}],
        reason:`${bait.map(u=>u.name).join(", ")} can take the first charge or shots from ${reachTxt}.`}));
    }
    if(win.key==="reserves"){
      const ds=me.reserveRows;
      L.push(cand(s,win,{kind:"all-on-table",label:"Keep everything on the table",
        factors:[{label:ds.length?"all damage available in round 1":"no unit with Deep Strike or a reserve rule",pts:ds.length?W.base:3},
          me.strategic&&!me.strategic.objectives.length?{label:"strategic reserves reach no objective in round 2",pts:2}:null],
        reason:ds.length?"Every unit can act in round 1; reserves trade that for a safe, flexible arrival from round 2.":"Nothing in this list has Deep Strike or a reserve rule of its own"+(M.game==="40k"?"; strategic reserves are the only off-table option.":".")}));
      for(const r of ds){
        const u=me.units.find(x=>x.id===r.id)||me.units.find(x=>x.name===r.unit)||{};
        const k=bestKillsBy(M,s,x=>x.attackerId===u.id)[0];
        L.push(cand(s,win,{kind:"deep-strike",label:(M.game==="40k"?"Deep Strike ":"Hold in reserve: ")+r.unit,units:[r.unit],refs:u.ref?[u.ref]:[],target:k?k.target:null,objectives:r.objectives,
          factors:[r.objectives?{label:`${r.objectives.length} objective${r.objectives.length===1?"":"s"} in range on arrival`,pts:r.objectives.length*W.objective}:null,
            r.charge!=null&&u.melee?{label:`first charge on arrival ${pct(r.charge)}`,pts:r.charge*W.chargeP}:null,
            k?{label:`${k.target}: ${pct(k.share)} of its wounds per activation`,pts:k.share*W.killShare*0.6}:null],
          reason:(M.game==="40k"?`Arrives from round 2, more than 8" from enemies`:`Its reserve rule: ${r.unit} sets up later in the battle (read the warscroll for when and where)`)
            +(r.objectives&&r.objectives.length?`; in range of ${r.objectives.join(", ")}`:"")+(k?`; best target ${k.target} (${pct(k.share)} per activation)`:"")+".",tag:"Rule"}));
      }
      if(me.strategic&&me.strategic.objectives.length){
        const pick=me.units.filter(u=>!u.deepStrike&&(u.actionDoer||u.holder)&&(u.move||0)>=8).slice(0,2);
        if(pick.length)L.push(cand(s,win,{kind:"strategic-reserves",label:"Strategic reserves: "+pick.map(u=>u.name).join(", "),units:pick.map(u=>u.name),refs:pick.map(u=>u.ref).filter(Boolean),objectives:me.strategic.objectives,
          factors:[{label:`round-2 arrival in range of ${me.strategic.objectives.length} objective${me.strategic.objectives.length>1?"s":""}`,pts:me.strategic.objectives.length*W.objective*0.75}],
          reason:`Fast scoring units held back arrive from round 2 within 6" of a table edge, in range of ${me.strategic.objectives.join(", ")}.`,tag:"Rule"}));
      }
    }
    if(win.key==="r1"){
      const tp=tempoFor(M,s);
      if(tp&&tp.b)L.push(cand(s,win,{kind:"objectives",label:"Take the objectives in reach and score",units:holders.slice(0,3).map(u=>u.name),refs:holders.slice(0,3).map(u=>u.ref).filter(Boolean),
        factors:[{label:`round-1 primary up to ${tp.b.R1.hi} VP (${tp.note})`,pts:tp.b.R1.hi*W.vp},{label:"base",pts:W.base}],
        reason:`${tp.b.mission}: round 1 ${fmtVP(tp.b.R1)} VP from objectives ${tp.note}.`+(tp.b.R1.events&&tp.b.R1.events.length?` Also scores on: ${uniq(tp.b.R1.events).join("; ")}.`:"")}));
      else if(holders.length)L.push(cand(s,win,{kind:"objectives",label:"Move up and hold objectives with the holders",units:holders.slice(0,3).map(u=>u.name),refs:holders.slice(0,3).map(u=>u.ref).filter(Boolean),
        factors:[{label:"Control on the best three holders",pts:holders.slice(0,3).reduce((t,u)=>t+(u.control||0),0)*W.holder,cap:true},{label:"base",pts:W.base}],
        reason:`${holders.slice(0,3).map(u=>u.name).join(", ")} carry the most objective control.`}));
      const strikers=bestKillsBy(M,s,k=>{const u=me.units.find(x=>x.id===k.attackerId);return u&&(M.gap==null?false:reachesZone(u,M.gap)||(u.turn1Charge||0)>=0.3);}).slice(0,3);
      for(const k of strikers){
        const u=me.units.find(x=>x.id===k.attackerId);
        L.push(cand(s,win,{kind:"strike",label:`Round-1 strike: ${k.attacker} into ${k.target}`,units:[k.attacker],refs:u&&u.ref?[u.ref]:[],target:k.target,
          factors:[{label:`${pct(k.share)} of ${k.target}'s wounds per activation`,pts:k.share*W.killShare},k.targetKey>=0.05?{label:`${k.target} carries ${pct(k.targetKey)} of its army's damage`,pts:k.targetKey*W.targetKey}:null,
            u&&u.turn1Charge!=null?{label:`round-1 charge ${pct(u.turn1Charge)}`,pts:u.turn1Charge*W.chargeP}:null,second===false?{label:"you go first: the enemy has not moved yet",pts:-1}:null],
          reason:`${k.attacker} reaches the enemy zone in round 1${u&&u.turn1Charge!=null?` (charge ${pct(u.turn1Charge)})`:""} and removes ${pct(k.share)} of ${k.target} per activation on average, if ${k.target} is deployed in reach.`}));
      }
      L.push(cand(s,win,{kind:"hold-back",label:"Hold back, screen and let the enemy come",units:me.units.filter(u=>u.screen).map(u=>u.name).slice(0,2),
        factors:[{label:`${enemyReach.length} enemy kill piece${enemyReach.length===1?"":"s"} threaten your zone in round 1`,pts:reachPts(0.7)},second===false?{label:"you go first: holding gives the opponent the first real strike",pts:-1}:null,{label:"base",pts:W.base*0.5}],
        reason:enemyReach.length?`Denies ${reachTxt} an easy round-1 target and sets up the counter-punch.`:M.gap==null?"Keeps your units safe while the enemy commits; round-1 reach is not counted because the deployment card is not given.":"Cheap if the enemy cannot reach you yet, but gives up early tempo."}));
    }
    if(M.game==="aos"&&(win.key==="r1"||win.key==="r2"))for(const c of magicCands(M,s,win))L.push(c);
    if(win.key==="r2"||win.key==="r3"){
      const usedTarget=new Set();
      const before=win.key==="r2"?1:2,reach=k=>inReach(M,me.units.find(x=>x.id===k.attackerId)||{},them.units.find(x=>x.id===k.targetId),before);
      const kills=bestKillsBy(M,s,k=>reach(k)!=="no");
      for(const k of kills.slice(0,win.key==="r2"?3:4)){
        if(usedTarget.has(k.target)&&win.key==="r2")continue;usedTarget.add(k.target);
        const u=me.units.find(x=>x.id===k.attackerId)||{},rc=reach(k);
        L.push(cand(s,win,{kind:"trade",label:`${k.attacker} kills ${k.target}`,units:[k.attacker],refs:u.ref?[u.ref]:[],target:k.target,
          factors:[{label:`${pct(k.share)} of its wounds per activation`,pts:k.share*W.killShare},k.targetKey>=0.05?{label:`${k.target} carries ${pct(k.targetKey)} of its army's damage`,pts:k.targetKey*W.targetKey}:null,
            k.targetHolder&&win.key==="r3"?{label:`${k.target} holds objectives`,pts:2}:null,meets(rc,k.target)],
          reason:`${k.attacker} removes ${pct(k.share)} of ${k.target} in one activation on average`+(k.targetKey>=0.05?`; ${k.target} is ${pct(k.targetKey)} of the enemy's damage.`:".")+meetsText(rc,u,k.target,M)}));
      }
      if(win.key==="r2"){
        const snipe=p=>inReach(M,me.units.find(x=>x.name===p.attacker)||{},null,1);
        for(const p of me.precision.filter(p=>snipe(p)!=="no"||M.gap==null).sort((a,b)=>b.p-a.p).slice(0,2))L.push(cand(s,win,{kind:"precision",label:`Snipe ${p.character} with ${p.attacker}`,units:[p.attacker],refs:refsOf(M,s,[p.attacker]),target:p.character,
          factors:[{label:`${pct(p.p)} to kill it in one activation (Precision)`,pts:p.p*W.precisionP},{label:"removes a CHARACTER (Assassination, leader buffs)",pts:2}],
          reason:`${p.attacker}'s ${p.weapon} picks ${p.character} out of its bodyguard: ${pct(p.p)} to kill it in one activation.`,tag:"Maths"}));
        const tp=tempoFor(M,s);
        if(tp&&tp.b)L.push(cand(s,win,{kind:"objectives",label:"Hold and expand on objectives for primary",units:holders.slice(0,3).map(u=>u.name),refs:holders.slice(0,3).map(u=>u.ref).filter(Boolean),
          factors:[{label:`round-2 primary up to ${tp.b.R2.hi} VP (${tp.note})`,pts:tp.b.R2.hi*W.vp*0.6}],
          reason:`${tp.b.mission}: round 2 ${fmtVP(tp.b.R2)} VP from objectives ${tp.note}.`}));
        for(const r of me.reserveRows.slice(0,2)){
          const u=me.units.find(x=>x.name===r.unit)||{};
          L.push(cand(s,win,{kind:"arrive",label:`Bring in ${r.unit} from reserves`,units:[r.unit],refs:u.ref?[u.ref]:[],objectives:r.objectives,
            factors:[r.objectives?{label:`${r.objectives.length} objective${r.objectives.length===1?"":"s"} in range on arrival`,pts:r.objectives.length*W.objective}:null,r.charge!=null&&u.melee?{label:`charge on arrival ${pct(r.charge)}`,pts:r.charge*W.chargeP}:null,{label:"base",pts:W.base}],
            reason:M.game==="40k"?`Round 2 is the first legal arrival.${r.objectives&&r.objectives.length?` Lands in range of ${r.objectives.join(", ")}.`:""}`:`Its reserve rule sets it up later in the battle; check the warscroll for the timing.`,tag:"Rule"}));
        }
      }
      if(win.key==="r3")for(const f of me.fit.slice().sort((a,b)=>(b.status==="spare")-(a.status==="spare")).slice(0,2))L.push(cand(s,win,{kind:"secondary",label:`Work ${f.card} with ${f.pieces.slice(0,2).join(", ")||"its pieces"}`,units:f.pieces,refs:refsOf(M,s,f.pieces),
        factors:[{label:`the list has ${f.status==="spare"?"spare":"just enough"} pieces for it`,pts:(f.status==="spare"?2:1)*W.secondaryPiece}],
        reason:`Secondary fit from Army breakdown: ${f.card} is ${f.status} for this list${f.pieces.length?` (${f.pieces.join(", ")})`:""}. Board-dependent; not a forecast that it scores.`,tag:"Mission"}));
    }
    if(win.key==="late"){
      const dur=holders.slice().sort((a,b)=>(b.absorbed||0)-(a.absorbed||0)).slice(0,3);
      if(dur.length)L.push(cand(s,win,{kind:"protect-lead",label:"Protect the lead: sit durable holders on objectives",units:dur.map(u=>u.name),refs:dur.map(u=>u.ref).filter(Boolean),
        factors:[{label:"effective wounds on the three toughest holders",pts:dur.reduce((t,u)=>t+(u.absorbed||0),0)*W.durable},{label:"base",pts:W.base}],
        reason:`${dur.map(u=>u.name).join(", ")} soak the most damage of the units that hold objectives. Use when ahead.`}));
      const oc=me.units.reduce((t,u)=>t+(u.control||0),0);
      L.push(cand(s,win,{kind:"all-in",label:"All-in on primary: every unit onto objectives",units:holders.map(u=>u.name).slice(0,4),
        factors:[{label:`total ${M.game==="aos"?"Control":"OC"} ${oc}`,pts:oc*W.holder*0.4,cap:true},{label:"base",pts:W.base}],
        reason:"Use when behind or level: bodies on objectives outscore trades in the last two rounds."}));
      const hk=bestKillsBy(M,s,k=>k.targetHolder).slice(0,2);
      for(const k of hk){const u=me.units.find(x=>x.id===k.attackerId)||{};
        L.push(cand(s,win,{kind:"deny",label:`Deny: ${k.attacker} clears ${k.target} off its objective`,units:[k.attacker],refs:u.ref?[u.ref]:[],target:k.target,
          factors:[{label:`${pct(k.share)} of its wounds per activation`,pts:k.share*W.killShare},{label:`${k.target} holds objectives`,pts:2}],
          reason:`${k.target} is one of the enemy's objective holders; ${k.attacker} removes ${pct(k.share)} of it per activation.`}));}
      const top=me.units.filter(u=>(u.keyShare||0)>=0.2).sort((a,b)=>b.keyShare-a.keyShare)[0];
      const threats=top?them.kills.filter(k=>k.targetId===top.id):[];
      if(top&&threats.length)L.push(cand(s,win,{kind:"preserve",label:`Keep ${top.name} alive: hide it from ${uniq(threats.map(k=>k.attacker)).slice(0,2).join(" and ")}`,units:[top.name],refs:top.ref?[top.ref]:[],
        factors:[{label:`${top.name} carries ${pct(top.keyShare)} of your damage`,pts:top.keyShare*W.targetKey},{label:`${threats.length} enemy unit${threats.length>1?"s":""} can take 25%+ of it`,pts:threats.length}],
        reason:`${top.name} is your biggest damage piece; ${uniq(threats.map(k=>k.attacker)).join(", ")} can each remove a quarter or more of it per activation.`}));
    }
    return L.sort((a,b)=>b.score-a.score).slice(0,MAX_PER_WINDOW).map((c,i)=>({...c,rank:i+1,id:`${s}-${win.key}-${i+1}`}));
  }

  /* facts: {game, ab, rip}; returns {version, game, gap, windows:[{key,round,label,A:[...],B:[...]}], scope} */
  function compute(setup,facts,deps={}){
    const game=facts&&facts.game==="aos"?"aos":"40k";
    const M=game==="aos"?modelAoS(facts.ab,facts.rip,setup):model40k(facts.ab,facts.rip,setup,deps);
    if(!M)return null;
    const windows=WINDOWS.map(w=>({...w,A:windowCandidates(M,"A",w),B:windowCandidates(M,"B",w)}));
    return {version:VERSION,game,gap:M.gap,firstTurn:M.firstTurn,windows,weights:{...W},
      scope:"Options the page can name from Army breakdown and Rules in play: kills that remove 25%+ of a unit's wounds in one activation, round-1 reach across the gap between the deployment zones, "
        +(game==="40k"?"opening-tempo VP, Deep Strike and strategic-reserve arrivals, Precision kill chances, secondary fit":"turn-1 charge odds, reserve rules, Control, spells and prayers whose effect the page reads (chance to go off, mortal damage or calculator modifiers, summons)")
        +". Page order is a stated points heuristic (each factor shown), not a prediction and not validated against real games. Reach is measured between the near edges of the deployment zones over open ground: an attack or spell that could not reach its target even if the target came forward is left out. Positions, terrain, line of sight, earlier dice and the opponent's choices are not simulated."};
  }

  /* AoS spells and prayers happen in the hero phase, before that turn's move. From the near edges of the zones: in round 1 the
   * caster hasn't moved, in round 2 it has moved once. The enemy may have moved too, unless you have the first turn of round 1.
   * Only spells aimed at an enemy unit with a printed range are measured; null otherwise. */
  function magicReach(M,s,win,x,targetName){
    if(M.gap==null||x.range==null||x.side==="friendly"||x.summon&&!x.mortal)return null;
    const me=M[s].units.filter(u=>x.casters.includes(u.name)&&u.move!=null),foe=M[other(s)].units.filter(u=>u.move!=null&&(!targetName||u.name===targetName));
    const r2=win.key==="r2",own=r2?Math.max(0,...me.map(u=>u.move)):0;
    if(r2&&!me.length)return null;
    const left=Math.max(0,M.gap-own),who=targetName||"an enemy unit",from=`${M.gap}" between the zones${r2?`, ${own}" of it covered by the caster's round-1 move`:""}`;
    if(x.range>=left)return {reach:"yes",who,text:` Range ${x.range}": in reach (${from}).`};
    const still=!r2&&M.firstTurn===s;
    if(!still&&!foe.length)return null;
    const theirs=still?0:(r2?2:1)*Math.max(...foe.map(u=>u.move));
    if(x.range+theirs<left)return {reach:"no",who};
    return {reach:"meets",who,text:` Range ${x.range}": works only if ${who} comes forward (${from}).`};
  }
  // AoS hero phase: the two spells or prayers with the most points, each with its chance to go off
  function magicCands(M,s,win){
    const me=M[s],out=[];
    const ref=n=>(me.units.find(u=>u.name===n)||{}).ref;
    for(const x of me.magic||[]){
      if(x.summon&&!x.mortal&&win.key!=="r1")continue; // a manifestation stays on the table once summoned
      const at=x.mortal?x.mortal.target:null,spot=magicReach(M,s,win,x,at);
      if(spot&&spot.reach==="no")continue;
      const odds=`${x.kind==="prayer"?"answered this turn":"goes off"} ${pct(x.p)}${x.unbind?" against the enemy unbind":""}${x.cv!=null?" ("+(x.kind==="prayer"?"chanting":"casting")+" value "+x.cv+")":""}`;
      const verb=x.kind==="prayer"?"Chant":x.summon?"Summon":"Cast";
      let o;
      if(x.mortal){
        o={kind:"spell",label:`${verb} ${x.name} at ${x.mortal.target}`,target:x.mortal.target,
          factors:[x.mortal.share!=null?{label:`${odds}, then ${r1(x.mortal.v)} mortal damage expected (${pct(x.mortal.share)} of ${x.mortal.target})`,pts:x.p*x.mortal.share*W.spellShare}
            :{label:`${odds}, then ${r1(x.mortal.v)} mortal damage expected (wounds of ${x.mortal.target} unknown: counted against 10)`,pts:x.p*Math.min(1,x.mortal.v/10)*W.spellShare}],
          reason:`${x.casters.join(" or ")} ${x.kind==="prayer"?"chants":"casts"} ${x.name}: ${pct(x.p)} to ${x.kind==="prayer"?"be answered":"go off"}, then about ${r1(x.mortal.v)} mortal damage on ${x.mortal.target}, its best target.${spot?spot.text:" Check its range on the table."} Check that the caster can see it.`};
      }else if(x.read.length&&!x.summon){
        o={kind:"spell",label:`${verb} ${x.name} before the key fight`,
          factors:[{label:`${odds}; the attack calculator reads its effect: ${x.read.join("; ")}`,pts:x.p*W.spellRead}],
          reason:`${x.casters.join(" or ")} ${x.kind==="prayer"?"chants":"casts"} ${x.name} (${x.read.join("; ")}). Tick it in Tactics → Attack calc to see what it changes.${spot?spot.text:""}`};
      }else{
        o={kind:"summon",label:/^summon\b/i.test(x.name)?x.name:`Summon ${x.name}`,
          factors:[{label:`${odds}: a manifestation on the table`,pts:x.p*W.summon}],
          reason:`${x.casters.join(" or ")} casts ${x.name}: ${pct(x.p)} to go off. The enemy can banish it later.`};
      }
      if(spot&&spot.reach==="meets")o.factors.push({label:`only if ${spot.who} comes within ${x.range}"`,pts:-W.needsEnemy});
      out.push(cand(s,win,{...o,units:x.casters.slice(0,1),refs:[ref(x.casters[0])].filter(Boolean),tag:"Rule"}));
    }
    return out.sort((a,b)=>b.score-a.score).slice(0,2);
  }

  // ---------------------------------------------------------------- Pip prompt block
  function factsBlock(F,names={A:"Army A",B:"Army B"}){
    if(!F)return "";
    const L=[`MOVE CANDIDATES (computed by the page from the facts above; ${F.version}). Tag [Maths]/[Rule]/[Mission] as shown. ${F.scope}${F.gap!=null?` Gap between the deployment zones: ${F.gap}".`:""} Each line: id, option, page points and the factors behind them. Use these ids in "Ranked moves" when an option matches; you may add moves the page did not list.`];
    for(const w of F.windows){
      for(const s of ["A","B"]){
        if(!w[s].length)continue;
        L.push(`${w.label}, ${names[s]}${names[s]==="Army "+s?"":" (Army "+s+")"}:`);
        for(const c of w[s])L.push(`- ${c.id} ${c.label}${c.refs.length?" ["+c.refs.join(", ")+"]":""}: ${c.score} pts (${c.factors.map(f=>f.label+" "+(f.pts>0?"+":"")+f.pts).join("; ")}). ${c.reason} [${c.tag}]`);
      }
    }
    return L.join("\n");
  }

  // ---------------------------------------------------------------- Pip's ranked moves: shape and checks
  const ROUND_LABEL=r=>r===0?"Deployment":"Round "+r;
  function normalise(raw){
    const out=[];
    for(const d of Array.isArray(raw)?raw:[]){
      if(!d||typeof d!=="object")continue;
      const round=Math.max(0,Math.min(5,parseInt(d.round)||0)),side=d.side==="B"?"B":d.side==="A"?"A":null;
      if(!side)continue;
      const options=(Array.isArray(d.options)?d.options:[]).filter(o=>o&&typeof o.move==="string"&&o.move.trim()).slice(0,4).map(o=>({
        move:o.move.trim(),units:Array.isArray(o.units)?o.units.map(String):[],p:typeof o.p==="number"&&Number.isFinite(o.p)?o.p:null,
        why:typeof o.why==="string"?o.why:"",recommended:o.recommended===true,candidate:typeof o.candidate==="string"&&o.candidate.trim()?o.candidate.trim():null}));
      if(!options.length)continue;
      out.push({round,side,decision:typeof d.decision==="string"&&d.decision.trim()?d.decision.trim():ROUND_LABEL(round),options});
    }
    return out.sort((a,b)=>a.round-b.round||a.side.localeCompare(b.side));
  }
  /* Checks Pip's ranked moves against the page's facts. Flags; never edits Pip's numbers.
   * ctx: {sizes:{A,B} roster lengths, candidates: compute() result, game} */
  function check(decisions,ctx={}){
    const flags=[],ids=new Set();
    if(ctx.candidates)for(const w of ctx.candidates.windows)for(const s of ["A","B"])for(const c of w[s])ids.add(c.id);
    const where=d=>`${ROUND_LABEL(d.round)}, Army ${d.side}${d.decision&&d.decision!==ROUND_LABEL(d.round)?" ("+d.decision+")":""}`;
    for(const d of decisions){
      const ps=d.options.map(o=>o.p);
      if(ps.some(p=>p==null||p<0||p>1))flags.push({kind:"probability",where:where(d),text:"An option has no chance between 0 and 100%."});
      const sum=ps.reduce((t,p)=>t+(p||0),0);
      if(sum>1.05)flags.push({kind:"probability",where:where(d),text:`Chances add up to ${Math.round(sum*100)}%; they should leave room for other moves (at most 100%).`});
      for(let i=1;i<ps.length;i++)if(ps[i]!=null&&ps[i-1]!=null&&ps[i]>ps[i-1]+1e-9){flags.push({kind:"order",where:where(d),text:"Options are not listed from likeliest to least likely."});break;}
      if(d.options.filter(o=>o.recommended).length>1)flags.push({kind:"recommended",where:where(d),text:"More than one option is marked as Pip's pick."});
      for(const o of d.options){
        const refs=[...o.units,...(o.move.match(/\b[AB]:U\d+\b/g)||[])];
        for(const r of uniq(refs)){const m=/^([AB]):U(\d+)$/.exec(r);if(!m)continue;const n=ctx.sizes&&ctx.sizes[m[1]];
          if(n!=null&&(+m[2]<1||+m[2]>n))flags.push({kind:"unit",where:where(d),text:`${r} is not a unit in Army ${m[1]}'s list (${n} entries).`});
          if(m[1]!==d.side&&!new RegExp("\\b(kill|charge|shoot|attack|into|target|snipe|screen|block|deny|clear|hunt)","i").test(o.move))
            flags.push({kind:"unit",where:where(d),text:`${r} belongs to the other army but the move doesn't say it is a target.`});}
        if(o.candidate&&ids.size&&!ids.has(o.candidate))flags.push({kind:"candidate",where:where(d),text:`Candidate id ${o.candidate} is not one the page listed.`});
        if(ctx.game!=="aos"&&d.round===1&&/\b(deep strike|deep-strike|from (strategic )?reserves?|arriv)/i.test(o.move)&&!/\b(scout|infiltrat|pre-?battle|round[- ]one rule|exception)\b/i.test(o.move+" "+o.why))
          flags.push({kind:"reserves",where:where(d),text:`“${o.move}”: Deep Strike and strategic reserves arrive from round 2 under the base rules; name the exception if one applies.`});
      }
    }
    // coverage: every side should have a ranked decision for deployment and rounds 1-5
    for(const s of ["A","B"])for(let r=0;r<=5;r++)if(!decisions.some(d=>d.side===s&&d.round===r))flags.push({kind:"missing",where:`${ROUND_LABEL(r)}, Army ${s}`,text:"No ranked options for this round."});
    return flags;
  }

  // ---------------------------------------------------------------- scoring against real games (evaluation)
  /* grades: [{moves:[{match:"rank1"|"rank2"|"rank3"|"rank4"|"first"|"listed"|"no", p?:number}]}]
   * Legacy grades ("first"/"listed") count first as rank 1 and listed as outside the top 1 with rank unknown.
   * Returns top-k coverage and, where the grader recorded Pip's chance for the real choice, its mean and Brier score of the top pick. */
  function coverage(grades){
    let n=0,top=[0,0,0,0],listedUnknown=0,pN=0,pSum=0,brier=0,bN=0;
    for(const g of grades||[])for(const m of (g&&g.moves)||[]){
      const v=String(m.match||"").toLowerCase();if(!v)continue;n++;
      const k=v==="first"?1:/^rank([1-4])$/.test(v)?+v.slice(4):null;
      if(k!=null)for(let i=k-1;i<4;i++)top[i]++;
      else if(v==="listed")listedUnknown++;
      if(typeof m.p==="number"&&Number.isFinite(m.p)){pN++;pSum+=m.p;}
      if(typeof m.p1==="number"&&Number.isFinite(m.p1)){bN++;brier+=(m.p1-(k===1?1:0))**2;}
    }
    const f=x=>n?x/n:null;
    return {n,top1:f(top[0]),top2:f(top[1]),top3:f(top[2]),top4:f(top[3]),listedRankUnknown:listedUnknown,
      meanChanceOfRealChoice:pN?pSum/pN:null,nWithChance:pN,brierTop1:bN?brier/bN:null,nBrier:bN};
  }

  // ---------------------------------------------------------------- page
  const ESC=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  function html(F,names={A:"Army A",B:"Army B"},esc=ESC){
    if(!F)return "";
    const col=(s,list)=>`<div class="mc-col ${s.toLowerCase()}"><h5>${esc(names[s])}</h5>${list.length?`<ol class="mc-list">${list.map(c=>`<li><b>${esc(c.label)}</b> <span class="mc-pts" title="page points">${c.score}</span>
      <div class="src">${esc(c.reason)} <span class="gtag t-${c.tag.toLowerCase()}">${esc(c.tag)}</span></div>
      <details class="mc-why"><summary>Why this place</summary><ul>${c.factors.map(f=>`<li>${esc(f.label)}: ${f.pts>0?"+":""}${f.pts}</li>`).join("")}</ul></details></li>`).join("")}</ol>`:`<p class="src">No option the page can name here.</p>`}</div>`;
    return `<div class="mc"><p class="src">${esc(F.scope)}${F.gap!=null?` Gap between the deployment zones: ${F.gap}".`:""} Pip ranks these with chances after you press Analyse.</p>`+
      F.windows.map(w=>`<h4>${esc(w.label)}</h4><div class="mc-grid">${col("A",w.A)}${col("B",w.B)}</div>`).join("")+`</div>`;
  }
  // Pip's ranked moves, one round at a time (round: 0-5)
  function rankedHtml(decisions,round,names={A:"Army A",B:"Army B"},esc=ESC){
    const ds=decisions.filter(d=>d.round===round);
    if(!ds.length)return `<p class="src">Pip gave no ranked options for ${esc(ROUND_LABEL(round).toLowerCase())}.</p>`;
    const side=s=>{const list=ds.filter(d=>d.side===s);
      return `<div class="mc-col ${s.toLowerCase()}"><h5>${esc(names[s])}</h5>${list.map(d=>`<p class="mc-dec">${esc(d.decision)}</p><ol class="rk-list">${d.options.map(o=>`<li${o.recommended?' class="rk-pick"':""}>
        <div class="rk-head"><b>${esc(o.move)}</b>${o.recommended?' <span class="chip">Pip\'s pick</span>':""}</div>
        <div class="rk-bar" role="img" aria-label="${o.p!=null?Math.round(o.p*100)+"% chance":"no chance given"}"><span style="width:${o.p!=null?Math.max(2,Math.min(100,o.p*100)):0}%"></span><i>${o.p!=null?Math.round(o.p*100)+"%":"–"}</i></div>
        <div class="src">${esc(o.why)}${o.candidate?` <span class="mc-id">page option ${esc(o.candidate)}</span>`:""}</div></li>`).join("")}</ol>`).join("")||'<p class="src">No ranked options.</p>'}</div>`;};
    return `<div class="mc-grid">${side("A")}${side("B")}</div>`;
  }
  function flagsHtml(flags,esc=ESC){
    if(!flags||!flags.length)return `<p class="src">Ranked-moves check: chances, unit references and reserve timing are consistent with the page's facts.</p>`;
    return `<div class="warn"><b>Ranked-moves check: ${flags.length} thing${flags.length>1?"s":""} to treat with care</b><ul class="plan">${flags.slice(0,12).map(f=>`<li>${esc(f.where)}: ${esc(f.text)}</li>`).join("")}${flags.length>12?`<li>and ${flags.length-12} more</li>`:""}</ul></div>`;
  }

  const api={VERSION,WINDOWS,WEIGHTS:W,SHARE,deployGap,model40k,modelAoS,compute,factsBlock,normalise,check,coverage,html,rankedHtml,flagsHtml};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHMoves=api;
})(typeof globalThis!=="undefined"?globalThis:this);
