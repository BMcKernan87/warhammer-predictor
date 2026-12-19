/* Age of Sigmar (4th edition, General's Handbook 2026-27) core commands: our own one-line summaries of the
 * ten commands in the Advanced Rules "Commands 2026-27" section of Wahapedia's AoS core rules page (read with
 * Bryan's OK, 2026-12-17), and exact odds for the parts that are dice:
 *   Rally            - 6 dice, 4+ = 1 rally point; points heal 1 each, or Health points return a slain model;
 *   Redeploy         - each model moves up to D6";
 *   At the Double    - Move + 6" instead of Move + D6;
 *   Counter-charge   - a charge (2D6, end within 1/2") in the enemy charge phase, 2 CP;
 *   Forward to Victory - re-roll the charge roll;
 *   Power Through    - D3 mortal damage on a lower-Health enemy the charging unit is in combat with, then a move;
 *   Magical Intervention - cast or chant in the enemy hero phase at -1 (odds from aos_magic.js);
 *   Covering Fire, All-out Attack, All-out Defence - attack modifiers (the attack calculator does the maths).
 * Command points: 4 per battle round, +1 for the underdog, +1 for the player with fewer auxiliary units,
 * reset at the end of the round. One command per unit per phase; each command once per army per phase.
 * Nothing here decides whether a move is legal on the table (positions, visibility, terrain): the page says so.
 */
(function(root){
  "use strict";
  const VERSION="aos-commands.v1";
  const near=(file,name)=>{if(root[name])return root[name];try{return typeof module!=="undefined"&&module.exports&&typeof require==="function"?require(file):undefined;}catch(e){return undefined;}};
  const MAGIC=()=>near("./aos_magic.js","WHMagic");
  const ESC=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const pct=v=>v==null||!Number.isFinite(v)?"?":(Math.round(v*1000)/10)+"%";
  const r3=v=>Math.round(v*1000)/1000;
  const num=x=>{const v=Number(String(x??"").replace(/[^\d.-]/g,""));return String(x??"").trim()!==""&&Number.isFinite(v)?v:null;};

  // [name, CP, timing, effect]. Order follows the core rules page (hero, movement, shooting, charge, attack, defence, end of turn).
  const COMMANDS=[
    ["Rally",1,"Any hero phase","a friendly unit not in combat makes 6 rally rolls; each 4+ is a rally point; spend 1 point to Heal (1), or points equal to the unit's Health to return a slain model"],
    ["Magical Intervention",1,"Enemy hero phase","a friendly WIZARD or PRIEST casts, chants or banishes as if it were your hero phase, at -1 to the casting or chanting roll"],
    ["Redeploy",1,"Enemy movement phase","a friendly unit not in combat moves each model up to D6\", not through or ending in enemy combat range (a RUN ability, so that unit cannot Counter-charge in the same turn)"],
    ["At the Double",1,"Reaction: you declared a RUN","no run roll: the unit moves its Move + 6\""],
    ["Covering Fire",1,"Enemy shooting phase","a friendly unit not in combat that did not run shoots the closest enemy unit it can target, at -1 to hit"],
    ["Counter-charge",2,"Enemy charge phase","a friendly unit not in combat charges as if it were your charge phase"],
    ["Forward to Victory",1,"Reaction: you declared a CHARGE","re-roll the charge roll"],
    ["All-out Attack",1,"Reaction: you declared an ATTACK","+1 to hit for that attack (Companion weapons too); the unit is -1 to save for the rest of the turn"],
    ["All-out Defence",1,"Reaction: opponent declared an ATTACK","+1 to save for the targeted unit until that attack is resolved"],
    ["Power Through",1,"End of any turn","a friendly unit that charged this turn inflicts D3 mortal damage on an enemy unit in combat with it that has a lower Health characteristic, then moves up to its Move, through and ending in combat range of the units it was fighting only"]];
  const CP={base:4,underdog:1,auxiliary:1};
  const RULES_OF_USE="Each player gains 4 CP at the start of each battle round (the underdog, the player with fewer VP, gains 1 more; the player with fewer auxiliary units gains 1 more), and unspent CP are lost at the end of the round. Each unit can use 1 command per phase; each command once per army per phase.";

  function cpBudget({underdog=false,fewerAuxiliary=false}={}){return CP.base+(underdog?CP.underdog:0)+(fewerAuxiliary?CP.auxiliary:0);}

  // n dice each succeeding with p: exact binomial pmf
  function binom(n,p){const out=[];let c=1;for(let k=0;k<=n;k++){out.push(c*Math.pow(p,k)*Math.pow(1-p,n-k));c=c*(n-k)/(k+1);}return out;}
  const SUM=(dice,sides)=>{let pmf=[1];for(let i=0;i<dice;i++){const n=new Array(pmf.length+sides).fill(0);pmf.forEach((p,s)=>{for(let f=1;f<=sides;f++)n[s+f]+=p/sides;});pmf=n;}return pmf;};

  /* Rally: 6 dice, 4+ is a point. health = the unit's Health characteristic; damage = damage points now
   * allocated to it (healable); slain = models already slain. Points are spent to return models first
   * (each needs `health` points) only when that returns more Health than healing; the page reports both. */
  function rally({health,damage=0,slain=0,mod=0}={}){
    const H=num(health);if(!(H>=1))return null;
    const p=Math.min(1,Math.max(0,(3+num(mod||0))/6)); // 4+ on a D6; a +1 makes it 3+
    const pts=binom(6,p),mean=pts.reduce((t,q,k)=>t+q*k,0);
    const atLeast=k=>pts.reduce((t,q,i)=>t+(i>=k?q:0),0);
    const dmg=Math.max(0,num(damage)||0),dead=Math.max(0,num(slain)||0);
    const healAll=dmg>0?atLeast(dmg):null, oneModel=dead>0?atLeast(H):null, twoModels=dead>1?atLeast(2*H):null;
    // expected Health restored with the best split: whole models first while points last, then heal
    let restored=0;for(let k=0;k<=6;k++){const m=Math.min(dead,Math.floor(k/H)),left=k-m*H;restored+=pts[k]*(m*H+Math.min(left,dmg));}
    return {p,mean:r3(mean),pmf:pts.map(r3),healAll:healAll==null?null:r3(healAll),oneModel:oneModel==null?null:r3(oneModel),twoModels:twoModels==null?null:r3(twoModels),restored:r3(restored),health:H,damage:dmg,slain:dead};
  }
  // Redeploy: each model moves up to D6": chance to cover `distance` inches
  function redeploy(distance){const d=num(distance);if(d==null||!(d>=0))return null;const need=Math.ceil(d-1e-9);return need<=0?1:need>6?0:r3((7-need)/6);}
  // Run (Move + D6) against At the Double (Move + 6")
  function run(move,distance){const m=num(move),d=num(distance);if(m==null||d==null||!(m>=0)||!(d>=0))return null;
    const need=Math.ceil(d-m-1e-9),plain=need<=1?1:need>6?0:(7-need)/6;return {run:r3(plain),atTheDouble:d<=m+6?1:0};}
  // charge: `dice` D6 + mod, ending within 1/2" of the target (the same rule as WHAoS.tactics.chargeChance)
  function charge(distance,dice=2,mod=0){const d=num(distance);if(d==null||!(d>=0)||!Number.isInteger(dice)||dice<1||dice>4)return null;
    const need=Math.ceil(d-0.5-mod-1e-9);if(need<=dice)return 1;const pmf=SUM(dice,6);return pmf.reduce((t,p,s)=>t+(s>=need?p:0),0);}
  function forwardToVictory(distance,dice=2,mod=0){const p=charge(distance,dice,mod);return p==null?null:{once:r3(p),reroll:r3(1-(1-p)*(1-p))};}
  /* Power Through: eligibility and D3 mortal damage after a ward (if any). Returns {eligible, why, mean, kill}
   * kill = chance the D3 (after ward) reaches `remaining` health points left on the target, if given. */
  function powerThrough({charged=true,ownHealth,targetHealth,ward=null,remaining=null}={}){
    const oh=num(ownHealth),th=num(targetHealth);
    if(!charged)return {eligible:false,why:"the unit did not charge this turn"};
    if(oh==null||th==null)return {eligible:null,why:"enter both Health characteristics"};
    if(!(th<oh))return {eligible:false,why:`the target's Health (${th}) is not lower than this unit's (${oh})`};
    const w=num(ward),pass=w&&w>=2&&w<=6?(w-1)/6:1; // each damage point is stopped on the ward roll
    // distribution of damage after ward: D3 points, each kept with probability `pass`
    const dist=new Array(4).fill(0);for(let d=1;d<=3;d++){const b=binom(d,pass);b.forEach((q,k)=>dist[k]+=q/3);}
    const mean=dist.reduce((t,q,k)=>t+q*k,0),rem=num(remaining);
    return {eligible:true,mean:r3(mean),dist:dist.map(r3),kill:rem!=null&&rem>0?r3(dist.reduce((t,q,k)=>t+(k>=rem?q:0),0)):null,ward:w||null};
  }
  // Magical Intervention: the casting or chanting check at -1 (aos_magic.js does the dice)
  function magicalIntervention({kind="spell",cv,unbind="",rp=0}={}){const M=MAGIC();if(!M||!M.checkText)return null;return M.checkText({kind,cv,mod:-1,unbind,rp,turns:1});}

  // one sentence for the Rule checks panel
  function checkText(kind,o={}){
    switch(kind){
      case "rally":{const R=rally(o);if(!R)return "Enter the unit's Health characteristic.";
        const bits=[`Rally (1 CP): ${R.mean} rally points on average (6 dice, ${o.mod>0?"3+":"4+"} each).`];
        if(R.damage)bits.push(`Chance to heal all ${R.damage} damage: ${pct(R.healAll)}.`);
        if(R.slain)bits.push(`Chance to return at least 1 slain model (${R.health} points): ${pct(R.oneModel)}${R.slain>1?`; 2 models: ${pct(R.twoModels)}`:""}.`);
        if(R.damage||R.slain)bits.push(`Expected Health restored, spending points on whole models first: ${R.restored}.`);
        else bits.push("Enter the damage on the unit or models slain to see what the points buy.");
        return bits.join(" ");}
      case "redeploy":{const p=redeploy(o.distance);return p==null?"Enter the distance to move.":`Redeploy (1 CP): chance a model can move ${o.distance}" (D6"): ${pct(p)}. It cannot pass through or end within 3" of an enemy unit.`;}
      case "run":{const R=run(o.move,o.distance);return R==null?"Enter Move and the distance.":`Run (Move ${o.move}" + D6): ${pct(R.run)} to cover ${o.distance}". At the Double (1 CP, Move + 6"): ${R.atTheDouble?"always":"never"}.`;}
      case "counter":{const p=charge(o.distance,o.dice||2,o.mod||0);return p==null?"Enter the distance to the target.":`Counter-charge (2 CP) at ${o.distance}": ${pct(p)}. The same unit cannot also use Forward to Victory to re-roll it: each unit can use 1 command per phase.`;}
      case "ftv":{const R=forwardToVictory(o.distance,o.dice||2,o.mod||0);return R==null?"Enter the distance to the target.":`Charge at ${o.distance}": ${pct(R.once)}; re-rolling a failed roll with Forward to Victory (1 CP): ${pct(R.reroll)}. Decide after seeing the first roll, so the CP is spent only on a failure.`;}
      case "power":{const R=powerThrough(o);if(!R.eligible)return "Power Through can't be used: "+R.why+".";
        return `Power Through (1 CP): ${R.mean} mortal damage on average${R.ward?` after a ${R.ward}+ ward`:""}${R.kill!=null?`; chance to finish ${o.remaining} remaining Health: ${pct(R.kill)}`:""}. Then the unit can move up to its Move, ending in combat only with units it was already fighting.`;}
      case "magic":{const t=magicalIntervention(o);return t?"Magical Intervention (1 CP), at −1: "+t:"Enter the casting or chanting value.";}
      default:return "";
    }
  }

  /* Which commands each army can use well, from the unit facts of aos_play.js (unitFacts). Lines for Rules in
   * play and Pip. Uses only keywords and characteristics; positions and timing are the players' judgement. */
  function armyLines(UA,UB,names={A:"Army A",B:"Army B"}){
    const L=[`Core commands (General's Handbook 2026-27): ${COMMANDS.map(([n,cp,t,e])=>`${n} (${cp} CP, ${t}): ${e}`).join("; ")}.`,RULES_OF_USE];
    const side=(U,O,n)=>{
      const casters=U.filter(u=>u.caster).map(u=>u.name);
      const multi=U.filter(u=>!u.static&&(u.models||1)>1&&u.health!=null).map(u=>u.name+" (Health "+u.health+": "+u.health+" rally point"+(u.health>1?"s":"")+" per model)");
            const pt=U.filter(u=>!u.static&&u.move!=null&&u.health!=null&&u.weapons&&u.weapons.some(w=>w.melee)&&O.some(o=>!o.static&&o.health!=null&&o.health<u.health)).map(u=>u.name+" (Health "+u.health+")");
      const out=[];
      out.push(`${n}: Power Through needs a unit that charged and a target with lower Health; candidates ${pt.length?pt.slice(0,6).join("; ")+(pt.length>6?" and "+(pt.length-6)+" more":""):"none"}.`);
      out.push(`${n}: Rally returns models to ${multi.length?multi.slice(0,5).join("; ")+(multi.length>5?" and "+(multi.length-5)+" more":""):"no multi-model units"} (6 dice at 4+: 3 points on average; 4 or more points ${pct(binom(6,.5).slice(4).reduce((a,b)=>a+b,0))} of the time).`);
      out.push(`${n}: Magical Intervention ${casters.length?"possible with "+casters.slice(0,5).join(", ")+(casters.length>5?" and more":""):"not available (no WIZARD or PRIEST)"}.`);
      return out;
    };
    L.push(...side(UA,UB,names.A),...side(UB,UA,names.B));
    return L;
  }

  /* M3 (2026-12-19). Who may use a command, from the rules summary above: not in combat for Rally, Redeploy,
   * Counter-charge and Covering Fire; no RUN ability earlier this turn (a run or Redeploy) for Counter-charge and
   * Covering Fire; Power Through needs a charge this turn. Returns the reason it can't be used, or "". */
  function ineligible(kind,{inCombat=false,ran=false,charged=true}={}){
    const name=KIND_NAME[kind]||kind;
    if(["rally","redeploy","counter","cover"].includes(kind)&&inCombat)return `${name} needs a unit that is not in combat.`;
    if(["counter","cover"].includes(kind)&&ran)return `${name} can't be used by a unit that used a RUN ability (a run or Redeploy) this turn.`;
    if(kind==="power"&&!charged)return "Power Through needs a unit that charged this turn.";
    return "";
  }
  // When each command is used: whose turn and which phase. "any" = either turn; phases lists the choices.
  const WHEN={"Rally":{turn:"any",phases:["hero"]},"Magical Intervention":{turn:"theirs",phases:["hero"]},"Redeploy":{turn:"theirs",phases:["movement"]},
    "At the Double":{turn:"any",phases:["movement"]},"Covering Fire":{turn:"theirs",phases:["shooting"]},"Counter-charge":{turn:"theirs",phases:["charge"]},
    "Forward to Victory":{turn:"any",phases:["charge"]},"All-out Attack":{turn:"any",phases:["shooting","combat"]},"All-out Defence":{turn:"any",phases:["shooting","combat"]},
    "Power Through":{turn:"any",phases:["end of turn"]}};
  const RUNS=new Set(["Redeploy","At the Double"]),NO_RUN=new Set(["Counter-charge","Covering Fire"]);
  /* A round's command plan: rows {cmd, turn:"yours"|"theirs", phase, unit}. Checks the CP budget, each command once per
   * army per phase, 1 command per unit per phase, the right turn and phase, and no Counter-charge or Covering Fire
   * by a unit that used a RUN ability earlier in the same turn. Returns {total, left, issues}. */
  function planRound(rows,budget){
    const issues=[],seen=new Map(),unitSeen=new Map();
    let total=0;
    const order=["hero","movement","shooting","charge","combat","end of turn"];
    const valid=(rows||[]).filter(r=>r&&COMMANDS.some(c=>c[0]===r.cmd));
    valid.forEach((r,i)=>{
      const c=COMMANDS.find(x=>x[0]===r.cmd),w=WHEN[r.cmd],turn=r.turn==="theirs"?"theirs":"yours",phase=w.phases.includes(r.phase)?r.phase:w.phases[0];
      const unit=String(r.unit||"").trim(),label=`${r.cmd} (${turn==="yours"?"your":"their"} ${phase})`;
      total+=c[1];
      if(w.turn!=="any"&&w.turn!==turn)issues.push(`${r.cmd} is used in the opponent's turn, not yours.`);
      const key=turn+"|"+phase+"|"+r.cmd;
      if(seen.has(key))issues.push(`${label}: each command can be used once per army per phase.`);seen.set(key,i);
      if(unit){
        const uk=turn+"|"+phase+"|"+unit.toLowerCase();
        if(unitSeen.has(uk))issues.push(`${unit}: 1 command per unit per phase (${unitSeen.get(uk)} and ${r.cmd}).`);else unitSeen.set(uk,r.cmd);
        if(NO_RUN.has(r.cmd)&&valid.some((x,j)=>j!==i&&RUNS.has(x.cmd)&&String(x.unit||"").trim().toLowerCase()===unit.toLowerCase()&&(x.turn==="theirs"?"theirs":"yours")===turn&&order.indexOf(WHEN[x.cmd].phases[0])<order.indexOf(phase)))
          issues.push(`${unit}: ${r.cmd} after ${valid.find(x=>RUNS.has(x.cmd)&&String(x.unit||"").trim().toLowerCase()===unit.toLowerCase()).cmd} in the same turn is not allowed (a RUN ability).`);
      }
    });
    if(total>budget)issues.push(`The plan costs ${total} CP; you have ${budget} this round.`);
    return {total,left:budget-total,issues};
  }
  // Rule checks panel (browser): a command picker and its inputs
  function panelHtml(esc=ESC){
    const opt=(v,t)=>`<option value="${v}">${esc(t)}</option>`;
    const field=(id,label,attrs="")=>`<label>${esc(label)}<input id="${id}" type="number" inputmode="decimal" ${attrs}></label>`;
    return `<h3>Command checks</h3><p class="src">${esc(RULES_OF_USE)}</p>
<div class="grid2"><label>Command<select id="tpc-kind">${opt("rally","Rally")+opt("redeploy","Redeploy")+opt("run","At the Double (against a run)")+opt("counter","Counter-charge")+opt("ftv","Forward to Victory")+opt("power","Power Through")+opt("magic","Magical Intervention")}</select></label>
<label>Command points this round<select id="tpc-cp">${opt("0","4 (no bonus)")+opt("u","5 (underdog)")+opt("a","5 (fewer auxiliary units)")+opt("ua","6 (both)")}</select></label></div>
<div class="grid2" id="tpc-inputs">
${field("tpc-health","Health characteristic (Rally: this unit; Power Through: this unit)","min=1 max=30")}
${field("tpc-damage","Damage points on the unit (Rally)","min=0 max=60")}
${field("tpc-slain","Models slain (Rally)","min=0 max=60")}
${field("tpc-move","Move (At the Double)","min=0 max=20")}
${field("tpc-dist","Distance in inches","min=0 max=48 step=0.5")}
${field("tpc-thealth","Target's Health (Power Through)","min=1 max=30")}
${field("tpc-rem","Target's remaining Health (Power Through, optional)","min=0 max=60")}
${field("tpc-ward","Target's ward, e.g. 6 for 6+ (optional)","min=2 max=6")}
${field("tpc-cv","Casting or chanting value (Magical Intervention)","min=1 max=12")}
</div>
<fieldset><legend>This unit</legend><label><input type="checkbox" id="tpc-incombat"> is in combat</label> <label><input type="checkbox" id="tpc-ran"> used a RUN ability this turn (ran or Redeployed)</label> <label><input type="checkbox" id="tpc-charged" checked> charged this turn (Power Through)</label></fieldset>
<p id="tpc-out" aria-live="polite" class="src">Pick a command and enter its numbers.</p>
<details id="tpc-plan"><summary>Plan this round's CP</summary><p class="src">List the commands you mean to use this battle round. Pip checks the CP, each command once per army per phase, 1 command per unit per phase, whose turn it is, and RUN abilities before Counter-charge or Covering Fire.</p>
<div id="tpc-rows"></div><div class="tools"><button type="button" class="lnk" id="tpc-addrow">Add a command</button></div><div id="tpc-planout" aria-live="polite"></div></details>
<details id="tpc-all"><summary>All ten core commands</summary><ul class="plan">${COMMANDS.map(([n,cp,t,e])=>`<li><b>${esc(n)}</b> · ${cp} CP · ${esc(t)}: ${esc(e)}.</li>`).join("")}</ul><p class="src">Our summary of the General's Handbook 2026-27 commands (Wahapedia AoS core rules page, read 2026-12-17). Covering Fire, All-out Attack and All-out Defence change attack rolls: use the attack calculator's buffs and debuffs.</p></details>`;
  }
  // The CP line under a check: only when the check produced odds, and never for a plain run (no command).
  const KIND_NAME={rally:"Rally",redeploy:"Redeploy",run:"At the Double",counter:"Counter-charge",ftv:"Forward to Victory",power:"Power Through",magic:"Magical Intervention",cover:"Covering Fire"};
  function costText(kind,o,budget){
    const c=COMMANDS.find(x=>x[0]===KIND_NAME[kind]);if(!c)return "";
    const ready={rally:()=>rally(o),redeploy:()=>redeploy(o.distance),run:()=>run(o.move,o.distance),counter:()=>charge(o.distance,o.dice||2,o.mod||0),
      ftv:()=>charge(o.distance,o.dice||2,o.mod||0),power:()=>powerThrough(o).eligible||null,magic:()=>num(o.cv)}[kind]();
    if(ready==null)return "";
    const what=kind==="run"?" At the Double costs":kind==="ftv"?" Forward to Victory costs":" This costs";
    return `${what} ${c[1]} of your ${budget} CP this round${c[1]>budget?", more than you have":""}.`;
  }
  function panelMount(el){
    if(!el)return;
    const q=id=>el.querySelector("#"+id),v=id=>q(id)?q(id).value:"";
    const draw=()=>{
      const k=v("tpc-kind"),cp=v("tpc-cp"),budget=cpBudget({underdog:/u/.test(cp),fewerAuxiliary:/a/.test(cp)});
      const o={health:v("tpc-health"),damage:v("tpc-damage"),slain:v("tpc-slain"),move:v("tpc-move"),distance:v("tpc-dist"),
        ownHealth:v("tpc-health"),targetHealth:v("tpc-thealth"),remaining:v("tpc-rem"),ward:v("tpc-ward"),cv:v("tpc-cv"),charged:true};
      const no=ineligible(k,{inCombat:q("tpc-incombat")?.checked,ran:q("tpc-ran")?.checked,charged:q("tpc-charged")?q("tpc-charged").checked:true});
      q("tpc-out").textContent=no?no+" Nothing to calculate.":checkText(k,{...o,charged:q("tpc-charged")?q("tpc-charged").checked:true})+costText(k,{...o,charged:q("tpc-charged")?q("tpc-charged").checked:true},budget);
      drawPlan(budget);
    };
    const ESCX=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    const rowHtml=(i,r={})=>{const w=WHEN[r.cmd]||WHEN["Rally"];return `<div class="grid2" data-tpc-row="${i}"><label>Command<select data-tpc-cmd>${COMMANDS.map(c=>`<option${c[0]===r.cmd?" selected":""}>${ESCX(c[0])}</option>`).join("")}</select></label>
      <label>Turn<select data-tpc-turn><option value="yours"${r.turn!=="theirs"?" selected":""}>Your turn</option><option value="theirs"${r.turn==="theirs"?" selected":""}>Their turn</option></select></label>
      <label>Phase<select data-tpc-phase>${w.phases.map(p=>`<option${p===r.phase?" selected":""}>${ESCX(p)}</option>`).join("")}</select></label>
      <label>Unit<input data-tpc-unit maxlength="60" value="${ESCX(r.unit||"")}"></label></div>`;};
    const rows=()=>[...el.querySelectorAll("[data-tpc-row]")].map(d=>({cmd:d.querySelector("[data-tpc-cmd]").value,turn:d.querySelector("[data-tpc-turn]").value,phase:d.querySelector("[data-tpc-phase]").value,unit:d.querySelector("[data-tpc-unit]").value}));
    function drawPlan(budget){
      const out=q("tpc-planout");if(!out)return;
      const rs=rows();if(!rs.length){out.textContent="";return;}
      const p=planRound(rs,budget);
      out.innerHTML=`<p>${p.total} of ${budget} CP planned${p.left>=0?", "+p.left+" left":""}.</p>${p.issues.length?`<ul class="plan">${p.issues.map(x=>`<li class="miss">${ESCX(x)}</li>`).join("")}</ul>`:'<p class="src">No conflicts found in this plan.</p>'}`;
    }
    el.addEventListener("click",e=>{if(e.target.id!=="tpc-addrow")return;const box=q("tpc-rows"),n=box.children.length;if(n>=10)return;box.insertAdjacentHTML("beforeend",rowHtml(n));draw();});
    el.addEventListener("change",e=>{const d=e.target.closest("[data-tpc-row]");if(d&&e.target.matches("[data-tpc-cmd]")){const r={...rows()[+d.dataset.tpcRow]};const w=WHEN[r.cmd];if(w.turn!=="any")r.turn=w.turn;r.phase=w.phases[0];d.outerHTML=rowHtml(+d.dataset.tpcRow,r);}});
    el.addEventListener("input",draw);el.addEventListener("change",draw);
  }

  const api={VERSION,COMMANDS,CP,RULES_OF_USE,WHEN,cpBudget,costText,ineligible,planRound,binom,rally,redeploy,run,charge,forwardToVictory,powerThrough,magicalIntervention,checkText,armyLines,panelHtml,panelMount};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHAoSCommands=api;
})(typeof window!=="undefined"?window:globalThis);
