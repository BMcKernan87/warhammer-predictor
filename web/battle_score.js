// Score a single post-exchange snapshot at each side's own scoring check.
// This module receives effective control in range, never an army-wide OC sum.
// All objectives other than the disputed one are held fixed across branches.
(function(root){
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const mission=()=>root.WHMission||(node&&require("./mission_planner.js"));
  const tactics=()=>root.WHAoS?.tactics||(node&&require("./aos_play.js").tactics);
  const sides=["own","enemy"];
  const count=n=>Number.isInteger(n)&&n>=0;
  const labels={own:"Your",enemy:"Enemy"};
  const phases={command:"Command phase","own-end":"turn end"};
  // Same objective counts as board.js. Browser builds prefer the loaded map.
  const mapCounts={"Into the Fire":5,"Bloodstained Coasts":6,"Avalanche of Ash":6,"Caverns of Slaughter":5,
    "What's Yours Is Ours":5,"Hidden Under Ash-Clouds":5,"Warped Ruins":6,"Curse of the Gnaw":4,
    "Seize the Embers":5,"Treacherous Ground":6,"Escape from the Coast":6,"Power of the Realms":5};
  function controller(c,notes){
    if(!count(c.ownOC)||!count(c.enemyOC)){
      notes.push("Both sides need known nonnegative control in range.");
      return "unknown";
    }
    if(c.ownOC!==c.enemyOC)return c.ownOC>c.enemyOC?"own":"enemy";
    if(c.game==="40k"){
      if(sides.includes(c.secured)){
        notes.push("Equal control. The supplied secured marker stays with its holder.");
        return c.secured;
      }
      notes.push("Equal control. An unsecured marker is neutral.");
      return "neutral";
    }
    if(![...sides,"neutral"].includes(c.prior)){
      notes.push("Equal control. Specify the previous holder or neutral.");
      return "unknown";
    }
    notes.push("Equal control. This exercise keeps the previous AoS controller, including an empty marker.");
    return c.prior;
  }

  // Never place unnamed objectives in a particular territory or infer when
  // they changed hands. Some primaries need observations outside this test.
  function facts(c,side,control,centres){
    const held=control===side,homeKey=side==="own"?"home":"enemyHome";
    const home=Number(c.marker===homeKey?held:c[side+"Home"]);
    const enemyHome=Number(c.marker===(side==="own"?"enemyHome":"home")&&held);
    const elsewhere=c[side+"Other"];
    const credit=k=>Number(c.marker===k&&held);
    const central=credit("centre"),expansion=credit("expansion");
    const nonHomes=elsewhere+central+expansion,nonHome=nonHomes+enemyHome;
    // Only report an exact type count when the remaining slots force it.
    const centresLeft=centres-Number(c.marker==="centre"), expansionsLeft=2-Number(c.marker==="expansion");
    const least=Math.max(0,elsewhere-expansionsLeft),most=Math.min(centresLeft,elsewhere);
    return {own:home+nonHome,home,enemyHome,nonHome,nonHomes,
      central:least===most?central+least:null,
      expansion:least===most?expansion+elsewhere-least:null,
      enemyTerritory:nonHomes===0?enemyHome:null,newNonHome:nonHome===0?0:null};
  }
  function primary(c,side,f,out){
    const m=mission(), name=c[side+"Mission"], round=c.round;
    const note=s=>out.notes.push(labels[side]+" primary · "+s);
    if(!m||!m.rules.includes(name)||!c.deck?.primaries?.[name]){
      note("Choose a supported primary.");return;
    }
    // Round 5 Command scoring is already moved to own-end by WHMission.
    const window=m.clauses(name,round,"command").length?"command":"own-end";
    out[side+"Window"]=window;
    const priorTotal=c[side+"Prior"],priorRound=c[side+"Round"];
    const score=m.evaluate({mission:name,round,window,facts:f,priorTotal,priorRound});
    if(score.status==="invalid"){note(score.error);return;}
    note(name+" · "+phases[window]+".");
    if(score.capacity==null)note("Enter previous primary VP for the game and this round.");
    if(score.missing.length)note("Check "+score.missing.map(x=>m.fields[x]).join(", ")+".");
    for(const condition of score.unsupported)note(condition);
    out[side]=score.awarded;
    out[side+"Lower"]=score.lowerBound;
    out[side+"Upper"]=score.awarded??score.capacity;
    if(score.capacity!=null&&score.knownRaw>score.capacity)
      note("Remaining allowance limits the award to "+score.capacity+" VP.");
  }
  function battleplan(c,side,f,out,plan){
    const t=tactics(), scoring=c.deck?.battleplans?.[plan]?.scoring;
    const note=s=>out.notes.push(labels[side]+" turn · "+s);
    if(!t||!Array.isArray(scoring)||!scoring.length){
      note("Choose a supported battleplan.");return;
    }
    out[side+"Window"]="own-end";
    // Strip a round qualifier only when it unambiguously applies. Retain
    // unsupported effects for the common calculator to mark unresolved.
    const applicable=scoring.flatMap(x=>{
      const when=/^(Round 1|From round 2): (.+)$/i.exec(x.what);
      if(!when)return [x];
      return (/^Round 1$/i.test(when[1])===(c.round===1))?[{...x,what:when[2]}]:[];
    });
    const score=t.scoreTurn(applicable,{mine:f.own,theirs:f.opp,tactics:c[side+"Tactics"]});
    if(!score.unresolved.length)out[side]=score.vp;
    out[side+"Lower"]=score.vp;
    out[side+"Upper"]=score.maxVP;
    for(const condition of score.unresolved)note(condition);
  }
  function evaluate(c={}){
    const out={control:"unknown",own:null,enemy:null,ownLower:null,ownUpper:null,enemyLower:null,enemyUpper:null,notes:[]};
    const stop=message=>{out.notes.push(message);return out;};
    if(!["40k","aos"].includes(c?.game))return stop("Choose a game system.");
    out.control=controller(c,out.notes);
    if(out.control==="unknown")return out;
    if(!count(c.round)||c.round<1||c.round>5)return stop("Enter a round from 1 to 5.");
    if(!["home","enemyHome","centre","expansion"].includes(c.marker))return stop("Select the disputed marker.");
    if(c.marker!=="home"&&typeof c.ownHome!=="boolean"||c.marker!=="enemyHome"&&typeof c.enemyHome!=="boolean"||
        !count(c.ownOther)||!count(c.enemyOther))return stop("Supply both sides’ control elsewhere, excluding the disputed marker.");
    const aos=c.game==="aos",centres=c.centres===undefined?1:c.centres,plan=c.ownMission||c.enemyMission;
    if(aos){
      if(c.ownMission&&c.enemyMission&&c.ownMission!==c.enemyMission)return stop("Both sides must use the same AoS battleplan.");
      const limit=(typeof DEPLOYAOS!=="undefined"&&DEPLOYAOS[plan]?.obj?.length)||mapCounts[plan];
      const total=1+c.ownOther+c.enemyOther+Number(c.marker!=="home"&&c.ownHome)+Number(c.marker!=="enemyHome"&&c.enemyHome);
      if(limit&&total>limit)return stop("The disputed marker and controlled objectives exceed this map’s "+limit+" markers.");
      out.notes.push("AoS turn-end checks assume the stated tactic completions are eligible. Verify twists and priority separately.");
    }else{
      if(![1,2].includes(centres))return stop("Choose one or two central objectives.");
      const available=centres+2-Number(["centre","expansion"].includes(c.marker));
      if(c.ownOther+c.enemyOther>available)return stop("At most "+available+" other non-home markers remain on this layout.");
    }
    out.notes.push((c.first==="own"?"You first. ":c.first==="enemy"?"Opponent first. ":"Order open. ")+
      "Each side scores separately on this unchanged board in round "+c.round+".");
    const own=facts(c,"own",out.control,centres), enemy=facts(c,"enemy",out.control,centres);
    own.opp=enemy.own;enemy.opp=own.own;
    if(aos){
      battleplan(c,"own",own,out,plan);battleplan(c,"enemy",enemy,out,plan);
    }else{
      primary(c,"own",own,out);primary(c,"enemy",enemy,out);
    }
    return out;
  }
  const api={evaluate};
  if(node)module.exports=api;else root.WHBattleScore=api;
})(typeof globalThis!=="undefined"?globalThis:this);
