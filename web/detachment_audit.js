/* A rules snapshot is the only authority. This module matches roster recipients
 * and a small grammar of effects. A condition that cannot be resolved never
 * supplies a combat modifier. No changes to the captured roster or rules. */
(function(root){
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const AR=root.WHArmyRules||(node?require("./army_rules.js"):null);
  const key=s=>String(s??"").toLowerCase().replace(/[’‘]/g,"'").replace(/[–‑]/g,"-").replace(/\s+/g," ").trim();
  const tidy=s=>String(s||"").replace(/\s+/g," ").trim();
  const array=x=>Array.isArray(x)?x:[];
  function cost(value,unit){
    const m=key(value).match(/^(\d+)\s*(cp|dp|pts?|points?)?$/);
    if(!m||m[2]&&(m[2].startsWith("p")?"pts":m[2])!==unit)return null;
    return Number.isSafeInteger(+m[1])?+m[1]:null;
  }
  const unique=xs=>[...new Set(xs)];
  const split=x=>(Array.isArray(x)?x:String(x||"").split(/\s+\+\s+/)).map(tidy).filter(Boolean);
  const has=(list,s)=>list.some(x=>key(x)===key(s));
  const family=(u,f)=>[...array(u.keywords),...array(u.faction_keywords),u.name,f].map(key).filter(Boolean);
  // Match a conjunction of complete keywords, or alternatives explicitly
  // separated by a slash or "or". BOYZ does not match STORMBOYZ.
  function satisfies(kw,pattern){
    return key(pattern).split(/\s*\/\s*|\s+or\s+/).some(part=>{
      let rest=" "+part.replace(/['’]s$/,"").replace(/\s+and\s+/g," ")+" ";
      for(const k of [...kw].sort((a,b)=>b.length-a.length)){
        rest=rest.replace(" "+k+" "," ");
        if(k.endsWith("s"))rest=rest.replace(" "+k.slice(0,-1)+" "," ");
      }
      return !!part&&!rest.trim();
    });
  }
  function groupsOf(match,faction,aos,survivingLeaders){
    const found=array(match?.found);
    const gs=aos?found.map(e=>({members:[e],name:e.unit.name})):
      (root.WHRulesInPlay||(node&&require("./rules_in_play.js"))).groups({found});
    return gs.map((g,i)=>{
      const index=gs.slice(0,i+1).filter(x=>x.name===g.name).length;
      const name=g.name+(gs.filter(x=>x.name===g.name).length>1?" #"+index:"");
      const members=g.members.map(e=>{
        const f=e.ally||e.unit.faction||faction;
        return {e,kw:family(e.unit,f),home:!e.ally&&(!faction||key(f)===key(faction))};
      });
      const body=members.find(m=>m.e.role==="bodyguard"),leaders=body||survivingLeaders?members.filter(m=>m!==body&&["support","leader"].includes(key(m.e.role))):[];
      return {id:"G"+(i+1),name,members,leaders,kw:unique(members.flatMap(m=>m.kw)),
        home:members.every(m=>m.home),incomplete:members.some(m=>!array(m.e.unit.keywords).length)};
    });
  }
  const gate=(value,label)=>({value,label});
  const state=(c,k,expected,label)=>gate(c[k]==null?null:c[k]===expected,label);
  const attack=(c,mode)=>state(c,"mode",mode,mode+" attacks");
  const skip=reason=>({unknown:reason,effect:"Review full rule"});
  // Only explicit groups of target keywords from a closed vocabulary are
  // safe for a "non-" check. A misspelling must not match every target.
  function targetGate(c,targets,negative){
    const kinds=targets.split(/\s*\/\s*/);
    const normal=x=>key(x).replace(/s$/,"");
    const label=(negative?"exclude targets with ":"target has ")+kinds.join(" or ");
    if(kinds.some(k=>!/^(character|monster|vehicle|titanic|walker|psyker|beast|infantry|mounted|fly)$/.test(normal(k))))
      return gate(null,"verify "+label);
    const tags=array(c.targetKeywords).map(normal).filter(Boolean);
    const hit=kinds.some(k=>tags.includes(normal(k)));
    return gate(tags.length?hit!==negative:null,label);
  }
  const movementFlags={"remained stationary":"stationary","made a charge move":"charged","charged":"charged","advanced":"advanced","fell back":"fellBack"};
  function condition(c,trigger){
    if(!trigger)return [];
    if(trigger==="is riled up")return [state(c,"riled",true,"Riled Up")];
    if(trigger==="is within half range")return [state(c,"halfRange",true,"within half range")];
    const flag=movementFlags[trigger.replace(/ this turn$/,"")];
    return flag?[state(c,flag,true,trigger)]:[gate(null,"check "+trigger)];
  }
  function simplePassive(t,c){
    const keywords=t.match(/^friendly ([\w' /-]+?) units?'?(?: \(excluding ([\w' /-]+?) units?\))? (melee|ranged) attacks have \[?(sustained hits 1|lethal hits|devastating wounds)(?::\s*(non-)?([a-z /]+))?\]?(?: if (?:they|that unit) ((?:remained stationary|made a charge move|charged|advanced|fell back) this turn|is riled up))?\.?$/);
    const roll=t.match(/^each time a model in a friendly ([\w' /-]+?) unit(?: \(excluding ([\w' /-]+?) units?\))? makes a (melee|ranged) attack(?: that targets an? ([\w /-]+?) unit)?, (?:you can )?(?:(?:add 1|\+1) to (?:the )?|re-?roll (?:a |the |that )?)(hit|wound) rolls?( of 1)?(?: if (?:it|that unit|the target) ((?:remained stationary|made a charge move|charged|advanced|fell back) this turn|is riled up|is within half range))?\.?$/);
    const m=keywords||roll;
    if(!m||/\b(if|while|unless|not|excluding|only|against|within|enemy|other|below|without|non-)\b/.test(m[1]))return;
    const gates=[attack(c,m[3]),...condition(c,m[7])];
    let mods,effect;
    if(keywords){
      const target=m[6]?.trim();
      if(target)gates.push(targetGate(c,target,!!m[5]));
      effect=m[4];
      mods={"sustained hits 1":{sustained:1},"lethal hits":{lethal:true},"devastating wounds":{dev:true}}[effect];
    }else{
      if(m[4])gates.push(targetGate(c,m[4].replace(/^enemy /,""),false));
      const reroll=/\bre-?roll /.test(t);
      if(reroll!==!!m[6])return;
      if(m[7]&&(/if the target/.test(t)!==(m[7]==="is within half range")))return;
      effect=reroll?"Re-roll "+m[5]+" rolls of 1":"+1 to "+m[5];
      mods=reroll?{[m[5]==="hit"?"rerollHits":"rerollWounds"]:"ones"}:{[m[5]]:1};
    }
    return {recipient:m[1],exclude:m[2],effect,gates,mods};
  }
  function passive(det,a,c){
    const t=key(a.text), d=key(det);
    // Only recognised parts of the snapshot can grant automatic modifiers.
    const hasCharge=state(c,"charged",true,"charged this turn");
    const melee=attack(c,"melee");
    const result=[];
    if(d==="awakened dynasty"&&/^while a necrons character model is leading this unit,? (?:each time a model in (?:this|that) unit makes an attack,? )?(?:add 1|\+1) to (?:the )?hit rolls?\.?$/.test(t)){
      result.push({effect:"+1 to hit",recipient:"Led by a Necrons Character",
        match:g=>g.leaders.some(m=>satisfies(m.kw,"necrons character")),mods:{hit:1}});
    }else if(d==="green tide"){
      for(const clause of t.split(/\.\s*/).filter(Boolean)){
        if(/^friendly boyz units?'? melee attacks have \[?sustained hits 1\]?$/.test(clause))
          result.push({effect:"Sustained Hits 1",recipient:"Boyz",gates:[melee],mods:{sustained:1}});
        else if(/^if a friendly orks infantry unit made a charge move this turn,? (?:that|the) unit's melee attacks have \[?lethal hits:\s*non-monster\s*\/\s*vehicle\]?$/.test(clause))
          result.push({effect:"Lethal Hits",recipient:"Orks Infantry",gates:[melee,hasCharge,targetGate(c,"monster/vehicle",true)],mods:{lethal:true}});
        else {result.length=0;break;}
      }
    }else if(d==="bully boyz"&&/^friendly (?:nobz|meganobz)(?: units?)?(?:\s*\/\s*| and | or )(?:nobz|meganobz) units?'? melee attacks have \[?sustained hits 1\]?\.?$/.test(t)&&
      /\bmeganobz\b/.test(t)&&/\bnobz\b/.test(t)){
      result.push({effect:"Sustained Hits 1",recipient:"Nobz/Meganobz",gates:[melee],mods:{sustained:1}});
    }else if(d==="canoptek court"&&/\bcryptek\b/.test(t)&&/\bcanoptek\b/.test(t)&&
        /^(?:friendly |each time a model in a friendly )(?:cryptek|canoptek)(?: units?)?(?:\s*\/\s*| or | and )(?:cryptek|canoptek) units?(?: makes an attack,)? (?:you can )?re-?roll (?:a |the |that )?hit rolls? of 1\.\s*(?:if (?:that|this) unit is )?wholly within (?:the|your) power matrix,? (?:you can )?(?:instead )?re-?roll (?:the |that )?hit rolls?(?: instead)?\.?$/.test(t)){
      const recipient="Cryptek/Canoptek";
      result.push({effect:"Re-roll hit rolls of 1",recipient,mods:{rerollHits:"ones"}});
      result.push({effect:"Re-roll failed hits instead",recipient,gates:[state(c,"matrix",true,"wholly within the Power Matrix")],mods:{rerollHits:"all"}});
    }else if(d==="brute bosses"&&/\bwarboss\b/.test(t)&&/destroyed/.test(t)&&/fight/.test(t)){
      result.push({effect:"Fight on death",recipient:"Warboss",model:true,
        gates:[gate(null,"check the slain Warboss, fight timing and required roll")]});
    }else if(d==="runt swarm"&&/\bgretchin\b/.test(t)){
      if(/^(?:friendly )?gretchin(?: units)? (?:gain|have) (?:the )?battleline\b/.test(t))
        result.push({recipient:"Gretchin",effect:"Battleline"});
      if(/action/.test(t)&&/advanced?/.test(t)&&/(fell back|fall back|falling back)/.test(t))
        result.push({recipient:"Gretchin",effect:"Action after advancing or falling back",
          gates:[gate(c.advanced===true||c.fellBack===true?true:c.advanced===false&&c.fellBack===false?false:null,"advanced or fell back"),gate(null,"check remaining action restrictions")]});
    }else if(d==="hand of the dynasty"&&/\bimmortals\b/.test(t)&&/advanced?/.test(t)&&/shoot|assault/.test(t)){
      result.push({recipient:"Immortals",effect:"Shooting access after advancing",gates:[state(c,"advanced",true,"advanced"),gate(null,"verify eligible weapons and action restrictions")]});
    }
    if(result.length)return result;
    // A closed grammar for straightforward passive grants. More complex
    // conditionals remain visible but do not become automatic bonuses.
    const simple=simplePassive(t,c);
    if(simple)return [simple];
    return [skip(t?"Recipient or trigger outside the supported wording":"No ability text supplied")];
  }

  const turnOf=t=>/\bopponents?\b/.test(key(t))?"opponent":/\byour\b/.test(key(t))?"your":null;
  function phaseGate(win,actual,turn){
    // In "Your Shooting phase or the Fight phase" only Shooting is turn-specific.
    const windows=win.split(/\s+or\s+|\s*\/\s*/).map(s=>
      s.match(/^(?:(your|(?:your )?opponent's|the|either player's) )?(command|movement|shooting|charge|fight)(?: phase)?\.?$/));
    if(windows.some(x=>!x))return gate(null,"check the exact timing within the phase");
    if(!actual)return gate(null,win);
    const matches=windows.filter(x=>x[2]===actual);
    if(matches.some(x=>!turnOf(x[1])))return gate(true,win);
    if(matches.length&&!turn)return gate(null,"check whose turn · "+win);
    return gate(matches.some(x=>turnOf(x[1])===turn),win);
  }
  function stratagem(a,c){
    const text=key(a.text),target=key(a.target)||text.match(/\btarget:\s*([^.]*)/)?.[1]||"";
    const cp=cost(a.cp??a.cost,"cp"),when=key(a.when)||text.match(/\bwhen:\s*([^.]+)/)?.[1]||"";
    const phase=tidy(a.phase)||when,budget=cost(c.cp,"cp");
    const actual=key(c.phase).replace(/ phase$/,""),turn=turnOf(c.turn);
    const gates=[gate(cp!=null&&budget!=null?budget>=cp:null,cp!=null?cp+" CP required":"unknown CP cost")];
    // A phase field alone can omit a timing restriction in the WHEN clause.
    for(const win of unique([key(phase),when].filter(Boolean)))gates.push(phaseGate(win,actual,turn));
    const required=turnOf(a.turn);
    if(required)
      gates.push(gate(turn?turn===required:null,required==="your"?"your turn":"opponent’s turn"));
    if(a.turn&&!turnOf(a.turn)&&!/\b(either|any|both)\b/.test(key(a.turn)))
      gates.push(gate(null,"check whose turn"));
    const common={gates,cp,phase,kind:"stratagem"};
    // Strip whole determiners *after* parsing the noun. Optional prefixes
    // inside the regex can backtrack and mistake "One" for a keyword, or
    // consume the initial A in a keyword such as AIRCRAFT.
    const m=target.match(/^([\w /'-]+?) (unit|model)s?\b(?:\s*\(excluding ([^)]+)\))?(.*)$/);
    const recipient=(m?.[1]||"").replace(/^(?:(?:one of your|one|a|an|your|that|this|the|each|any|other|friendly)(?:\s+|$))+/,"").trim();
    if(!recipient||/\benemy\b/.test(target)||/\b(up to|or more|two|three|selected|if|within|below|while|not|excluding|battle-shocked|non-)\b/.test(recipient))
      return {...common,...skip("Recipient needs a manual check")};
    const exclude=m[3]?.replace(/\b(?:units?|models?)\b/g,"").trim();
    const base={...common,recipient,exclude,model:m[2]==="model",effect:"Check stratagem"};
    if(m[4]?.replace(/[.\s]/g,""))
      gates.push(gate(null,"additional target restrictions"));
    const effect=text.split(/\beffect:\s*/);
    if(key(a.name)==="armed to da teef"&&key(a.detachment)==="bully boyz"&&m[2]==="unit"&&
      /^(meganobz\/nobz|nobz\/meganobz)$/.test(recipient.replace(/\s*\/\s*| or /g,"/"))&&
      effect.length<=2&&!/\b(restrictions?|unless|only if)\b/.test(text)&&
      /^(?:until the end of the phase, )?(?:you can )?re-?roll (?:a |the |that )?hit rolls? of 1\.\s*if your unit is riled up,? (?:you can )?re-?roll (?:the |that )?hit rolls?(?: instead)?\.?$/.test(effect.at(-1))){
      gates.push(gate(actual?actual==="fight":null,"Fight phase"));
      gates.push(attack(c,"melee"));
      return {...base,effect:c.riled===true?"Re-roll failed hits":"Re-roll hit rolls of 1"+(c.riled==null?" · check Riled Up for full re-rolls":""),
        mods:{rerollHits:c.riled===true?"all":"ones"}};
    }
    gates.push(gate(null,"check exact trigger, timing and effect"));
    return base;
  }
  function enhancement(a,entry,valid,c){
    const text=key(a.text),m=text.match(/^([\w /'-]+?) (unit|model)s? only\b/);
    const gates=[];
    const scope=m?m[1]:"";
    const specific=m&&key(entry.unit.name)===scope;
    if(m&&m[2]==="model"&&!specific&&has(entry.unit.keywords||[],"Epic Hero"))
      valid="Epic Hero cannot carry this enhancement";
    if(m&&!satisfies(family(entry.unit,entry.unit.faction||a.faction),scope)){
      if(!array(entry.unit.keywords).length)gates.push(gate(null,"check missing bearer keywords"));
      else valid="Bearer needs "+scope;
    }
    if(m?.[2]==="model"&&!specific&&!has(entry.unit.keywords||[],"Character")){
      if(array(entry.unit.keywords).length)valid="Check non-Character bearer";
      else gates.push(gate(null,"check Character keyword"));
    }
    if(!m)gates.push(gate(null,"verify bearer restriction"));
    if(!a.detachment)gates.push(gate(null,"check detachment restriction"));
    if(a.unverified)gates.push(gate(null,"check supplemental wording"));
    let effect=m?"Enhancement on "+entry.unit.name:"Check enhancement";
    if(/while the bearer is leading a unit/.test(text))
      gates.push(gate(null,"requires an attached leader"));
    if(/stealth/.test(text))effect="Stealth · check defensive profile";
    if(/rapid fire|half range/.test(text)){
      effect="Short-range benefit · verify weapon and model eligibility";
      gates.push(attack(c,"ranged"),state(c,"halfRange",true,"within half range"));
    }
    if(/scouts? \d/.test(text))effect=text.match(/scouts? \d+(?:″|")?/)[0];
    if(/while the bearer is embarked|while this model is embarked/.test(text)){
      effect="Transport benefit · confirm the carrying vehicle";
      gates.push(state(c,"embarked",true,"bearer embarked"),gate(null,"check transport restrictions"));
    }
    if(/(?:not embarked|unembarked)/.test(text))gates.push(state(c,"embarked",false,"unembarked"));
    if(/(?:if|while) (?:the bearer's unit|this unit) (?:is|was) riled up/.test(text))
      gates.push(state(c,"riled",true,"Riled Up"));
    if(/\b(once per|once in|first time|after|unless|when|before|start of|end of|battle-shocked|excluding)\b/.test(text))
      gates.push(gate(null,"verify timing and remaining conditions"));
    return {kind:"enhancement",effect,gates,entry,invalid:valid,recipient:scope||entry.unit.name};
  }
  function makeRow(rule,spec,all){
    const {kind="ability",effect,recipient,gates=[],exclude,entry}=spec;
    const row={det:rule.det,name:rule.name,kind,effect,phase:spec.phase||rule.phase||"",cp:spec.cp??null,
      numerical:!!spec.mods||kind==="formation"&&!spec.unknown,
      reason:spec.unknown||spec.invalid||[spec.model?"Models":"Units",recipient,exclude?"excluding "+exclude:""].filter(Boolean).join(" "),
      conditions:gates.map(x=>x.label),available:[],blocked:[],conditional:[],unresolved:[],details:[]};
    for(const g of all){
      let status="available",reason=row.reason;
      const members=spec.model?g.members.filter(m=>satisfies(m.kw,recipient)):g.members;
      const matches=entry?g.members.some(m=>m.e===entry):spec.match?spec.match(g):
        spec.model?!!members.length:recipient&&satisfies(g.kw,recipient);
      if(spec.unknown){status="unresolved";}
      else if(!g.home){status="unresolved";reason="Allied group · verify faction permissions";}
      else if(!matches){
        status=g.incomplete&&!entry?"unresolved":"blocked";
        reason=entry?"Different bearer":g.incomplete?"Missing keywords":"Requires "+recipient;
      }else if(spec.invalid){status="blocked";}
      else if(exclude&&exclude.split(/,|\band\b|\bor\b|\//).some(k=>satisfies(g.kw,k))){
        status="blocked";reason="Excludes "+exclude;
      }else if(exclude&&g.incomplete){
        status="unresolved";reason="Missing keywords for exclusion";
      }else{
        const checks=gates.map(x=>x.label==="requires an attached leader"?gate(g.leaders.some(m=>m.e===entry),x.label):x);
        const failed=checks.filter(x=>x.value===false),unknown=checks.filter(x=>x.value==null);
        if(failed.length){status="blocked";reason=failed.map(x=>x.label).join(" · ");}
        else if(unknown.length){status="conditional";reason=unknown.map(x=>x.label).join(" · ");}
        else if(spec.model)reason="Model only · "+members.map(m=>m.e.unit.name).join(", ");
      }
      row[status].push(g.name);
      row.details.push({id:g.id,name:g.name,status,reason,mods:status==="available"?{...spec.mods}:{}});
    }
    return row;
  }
  function combine(mods,changes){
    for(const [k,v] of Object.entries(changes)){
      if(k==="rerollHits"||k==="rerollWounds")mods[k]=mods[k]==="all"?"all":v;
      else mods[k]=v;
    }
  }
  function assessBudget(out,c){
    const selected=array(c.selected),paid=out.rows.filter(r=>r.kind==="stratagem"&&has(selected,r.name));
    const issues=[];
    if(selected.length){
      if(unique(selected.map(key)).length!==selected.length)issues.push("Repeated stratagem selection");
      if(!out.groups.some(g=>g.id===c.groupId))issues.push("Choose one group for the selected stratagems");
      for(const name of unique(selected)){
        const choices=paid.filter(r=>key(r.name)===key(name));
        if(choices.length!==1)issues.push(name+" · missing or ambiguous stratagem");
        else if(!choices[0].details.some(d=>d.id===c.groupId&&d.status==="available"))issues.push(name+" · recipient, timing or resources unconfirmed");
      }
    }
    const spend=paid.some(r=>r.cp==null)||paid.length!==selected.length?null:paid.reduce((sum,r)=>sum+r.cp,0);
    const budget=cost(c.cp,"cp");
    if(spend!=null&&budget!=null&&spend>budget)issues.push("Selected stratagems exceed the budget by "+(spend-budget)+" CP");
    out.issues.push(...issues);
    out.cpSpent=spend;
    out.cpRemaining=budget!=null&&spend!=null?budget-spend:null;
    for (const row of out.rows)for(const [i,d] of row.details.entries()){
      if(row.kind==="stratagem"&&(issues.length||!paid.includes(row)||c.groupId!==d.id))continue;
      if(!Object.keys(d.mods).length)continue;
      const group=out.groups[i];
      combine(group.mods,d.mods);
      group.applied.push(row.det+" · "+row.name+" · "+row.effect);
    }
  }

  function audit({game,rules={},match={},faction,names,context={},dpLimit,enhLimit,survivingLeaders=false}={}){
    const aos=game==="aos",c=context||{};
    rules=rules||{};match=match||{};faction=faction||rules.faction||match.faction;
    const selections=split(names??match.dets),chosen=Array.from(new Map(selections.map(x=>[key(x),x])).values()),all=groupsOf(match,faction,aos,!aos&&survivingLeaders);
    // A missing option uses the default format. An explicit null signals
    // that the selected target or rules bundle has no supported allowance.
    const base=AR && AR.SIZES[AR.sizeFor(AR.DEFAULT,rules)];
    const out={names:chosen,dp:aos||!chosen.length?null:0,dpLimit:aos?null:dpLimit===undefined?base?.dp??null:cost(dpLimit,"dp"),
      enhCost:aos?null:0,enhLimit:aos?null:enhLimit===undefined?base?.enh??null:cost(enhLimit),
      issues:[],unknown:[],groups:all.map(g=>({id:g.id,name:g.name,members:g.members.map(m=>m.e.unit.name),mods:{},ledMods:{},unledMods:{},soloMods:{},applied:[]})),rows:[]};
    const push=(det,rule,spec)=>{
      const row=makeRow({...rule,det},spec,all);
      if(spec.unknown)out.unknown.push(det+" · "+rule.name+" · "+spec.unknown);
      out.rows.push(row);
    };
    if(game!=="40k"&&!aos||rules.game&&rules.game!==game||faction&&rules.faction&&key(faction)!==key(rules.faction)){
      out.dp=out.enhCost=null;
      out.issues.push("Rules snapshot and roster do not match");
      assessBudget(out,{});
      return out;
    }
    if(!chosen.length)out.unknown.push("No selection to check");
    if(selections.length!==chosen.length)out.issues.push("Repeated "+(aos?"formation":"detachment")+" · checked each selection once");
    if(!all.length||match.missed?.length)out.unknown.push("Only matched units can be audited");
    if(aos){
      const A=root.WHAoS||(node&&require("./aos_play.js"));
      if(chosen.length>1)out.issues.push("Check the battle formation selection");
      for(const det of chosen){
        const F=A?.formationEffects(rules,det);
        for(const x of F?.effects||[]){
          const gates=[];
          if(x.charged)gates.push(state(c,"charged",true,"charged this turn"));
          if(x.melee!=null)gates.push(attack(c,x.melee?"melee":"ranged"));
          if(x.companionOnly)gates.push(gate(null,"Companion weapons only"));
          // The AoS calculator applies these per weapon, never again per unit.
          const tag=s=>key(s).replace(/s$/,"");
          push(det,{name:x.rule},{kind:"formation",effect:x.label,recipient:x.kw,gates,
            match:g=>array(g.members[0].e.unit.keywords).some(k=>tag(k)===tag(x.kw))});
        }
        for(const name of F?.unquantified||[])push(det,{name},{...skip("Formation timing or ability needs a manual check"),kind:"formation"});
        if(!F?.text.length)out.unknown.push(det+" · no formation text");
      }
      assessBudget(out,{});
      return out;
    }
    const supplemental=new Set();
    const moves=["advanced","fellBack","stationary"].filter(k=>c[k]===true);
    const conflict=moves.length>1?"Select only one Movement phase outcome":null;
    if(conflict)out.issues.push(conflict);
    for(const det of chosen){
      const ds=array(rules.detachments).filter(d=>key(d.name)===key(det));
      const d=ds.length===1?ds[0]:null;
      if(!d||cost(d.dp,"dp")==null){out.dp=null;out.unknown.push(det+" · missing or ambiguous detachment cost");}
      else if(out.dp!=null)out.dp+=cost(d.dp,"dp");
      if(!d?.abilities?.length)out.unknown.push(det+" · no ability text available");
      if(!d)continue;
      if(d.source){
        supplemental.add(key(det));
        out.unknown.push(det+" · supplemental summary, verify current wording");
      }
      const add=(a,spec)=>{
        // Never turn a supplemental summary into a numerical grant.
        if(d.source||conflict&&spec.mods)spec={...spec,mods:d.source?null:spec.mods,
          gates:[...(spec.gates||[]),gate(null,d.source?"check supplemental wording":conflict)]};
        push(det,a,spec);
      };
      for(const a of array(d.abilities))for(const spec of passive(det,a,c))add(a,spec);
      for(const a of array(rules.stratagems)){
        const owner=a.detachment||tidy(a.type).replace(/\s+[–-]\s+.*$/,"").replace(/ Stratagem$/i,"");
        if(key(owner)===key(det))add(a,stratagem({...a,detachment:owner},c));
      }
    }
    if(out.dpLimit==null||out.enhLimit==null)out.unknown.push("Format unavailable. Check DP and enhancement limits with your event pack.");
    if(out.dp!=null&&out.dpLimit!=null&&out.dp>out.dpLimit)out.issues.push(out.dp+" DP exceeds the "+out.dpLimit+" DP limit");
    const enh=array(match.found).filter(e=>e.enh);
    const choices=[];
    for(const entry of enh){
      const candidates=array(rules.enhancements).filter(x=>key(x.name)===key(entry.enh));
      const a=AR?AR.enhRule(rules,entry.enh):candidates.length===1?candidates[0]:null;
      choices.push({name:entry.enh,rule:a});
      if(!a||cost(a.cost,"pts")==null){out.enhCost=null;out.unknown.push(entry.enh+" · check enhancement cost");}
      else if(out.enhCost!=null)out.enhCost+=cost(a.cost,"pts");
      if(!a){
        push("Unknown",{name:entry.enh},{kind:"enhancement",...skip("No unique catalog enhancement")});
        continue;
      }
      const upgrade=AR?AR.isUpgrade(a):/^[^.]*unit only\b/i.test(a.text);
      let error;
      if(a.detachment&&!has(chosen,a.detachment))error="Requires "+a.detachment;
      else if(enh.filter(e=>key(e.enh)===key(entry.enh)).length>1&&!upgrade)error="Repeated character enhancement";
      const spec=enhancement({...a,faction,unverified:supplemental.has(key(a.detachment))},entry,error,c);
      if(spec.invalid)out.issues.push(entry.unit.name+" · "+entry.enh+" · "+spec.invalid);
      if(!spec.recipient||!a.text)out.unknown.push(entry.enh+" · check bearer");
      push(a.detachment||"Army",a,spec);
    }
    const use=AR?.enhUse(choices,null);
    if(use)out.issues.push(...use.issues);
    const used=use?.choices??new Set(choices.map(x=>key(x.name))).size;
    if(out.enhLimit!=null&&used>out.enhLimit)out.issues.push("More than "+out.enhLimit+" enhancements");
    assessBudget(out,c);
    // Under 19.04 an original leader keeps leading after the last
    // bodyguard dies, but the bodyguard's keywords are lost. On a multi-character
    // survivor line only a grant shared by every possible survivor is safe.
    for(const [i,g] of all.entries()){
      const group=out.groups[i];
      if(!g.leaders.length||survivingLeaders){group.unledMods={...group.mods};group.soloMods={...group.mods};continue;}
      const alone=m=>{
        const leading=g.leaders.includes(m);
        const solo={...m.e,role:leading?m.e.role:null,group:null};
        return audit({game,rules,match:{found:[solo]},faction,names:chosen,survivingLeaders:leading,
          context:{...c,groupId:c.groupId===g.id?"G1":"",selected:c.groupId===g.id?c.selected:[]},dpLimit,enhLimit}).groups[0].mods;
      };
      const independent=alone(g.members.find(m=>m.e.role==="bodyguard"));
      const survivors=g.leaders.map(alone);
      group.unledMods=independent;
      for(const [k,v] of Object.entries(group.mods))if(v!==independent[k])group.ledMods[k]=v;
      for(const [k,v] of Object.entries(survivors[0]))if(survivors.every(x=>x[k]===v))group.soloMods[k]=v;
    }
    return out;
  }
  function diff(before,after){
    const effects=x=>new Set(array(x.rows).flatMap(r=>r.details.filter(d=>["available","conditional"].includes(d.status)).map(d=>
      [r.det,r.name,r.effect,d.name,d.status].join(" · "))));
    const a=effects(before),b=effects(after);
    return {lost:[...a].filter(x=>!b.has(x)),gained:[...b].filter(x=>!a.has(x))};
  }
  // The separately dated Reminders index is a second opinion about timing
  // and possible recipients. It cannot activate a buff or approve a spend.
  const phases={cmd:"Command",mov:"Movement",sht:"Shooting",chg:"Charge",fgt:"Fight",end:"End of turn"};
  function timingCheck(report,faction,catalog,c={}){
    const cards=catalog?.strats?.[faction];
    if(!cards)return null;
    const rows=report.rows.filter(r=>r.kind==="stratagem");
    const entries=[];
    for(const r of rows){
      const card=cards[key(r.det)+"|"+key(r.name)];
      if(!card?.win)continue;
      const names=array(card.units).map(u=>typeof u==="number"?catalog.units?.[faction]?.[u]:u);
      const valid=names.length&&names.every(x=>typeof x==="string"&&x.trim());
      const recipients=valid?report.groups.filter(g=>g.members.some(m=>has(names,m))).map(g=>g.name):null;
      const turns={your:"your turn",opp:"opponent’s turn",either:"either turn"};
      const windows=Object.entries(card.win).filter(([phase,[turn]])=>phases[phase]&&turns[turn]);
      if(!windows.length)continue;
      const matches=windows.filter(([phase,[turn,step]])=>
        (!c.phase||key(phases[phase])===key(c.phase).replace(/ phase$/,""))&&
        (!turnOf(c.turn)||turn==="either"||turn===(turnOf(c.turn)==="your"?"your":"opp"))&&
        (!c.step||step===c.step));
      const label=([phase,[turn,step]])=>phases[phase]+" · "+turns[turn]+" · "+step;
      entries.push({name:r.name,det:r.det,recipients,windows:windows.map(label),matches:matches.map(label)});
    }
    return {entries,total:rows.length,revision:catalog.revision||null};
  }
  const api={audit,diff,timingCheck};
  if(node)module.exports=api;else root.WHDetachmentAudit=api;
})(typeof globalThis==="undefined"?this:globalThis);
