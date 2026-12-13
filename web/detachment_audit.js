/* A rules snapshot is the only authority. This module matches roster recipients
 * and a small grammar of effects. A condition that cannot be resolved never
 * supplies a combat modifier. No changes to the captured roster or rules. */
(function(root){
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const key=s=>String(s??"").toLowerCase().replace(/[’‘]/g,"'").replace(/[–‑]/g,"-").replace(/\s+/g," ").trim();
  const tidy=s=>String(s||"").replace(/\s+/g," ").trim();
  const array=x=>Array.isArray(x)?x:[];
  const cost=x=>/^\d+(?:\s*(?:cp|dp|pts?|points?))?$/i.test(tidy(String(x??"")))?parseInt(x,10):null;
  const unique=xs=>[...new Set(xs)];
  const split=x=>unique((Array.isArray(x)?x:String(x||"").split(/\s+\+\s+/)).map(tidy).filter(Boolean));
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
  function groupsOf(match,faction,aos){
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
      const body=members.find(m=>m.e.role==="bodyguard"),leaders=body?members.filter(m=>m!==body&&["support","leader"].includes(key(m.e.role))):[];
      return {id:"G"+(i+1),name,members,leaders,kw:unique(members.flatMap(m=>m.kw)),
        home:members.every(m=>m.home),incomplete:members.some(m=>!array(m.e.unit.keywords).length)};
    });
  }
  const gate=(value,label)=>({value,label});
  const state=(c,k,expected,label)=>gate(c[k]==null?null:c[k]===expected,label);
  const attack=(c,mode)=>state(c,"mode",mode,mode+" attacks");
  const words=(x,n)=>new RegExp("\\b"+n+"\\b","i").test(x);
  const skip=reason=>({unknown:reason,effect:"Review full rule"});
  function passive(det,a,c){
    const t=key(a.text), d=key(det);
    // Only recognised parts of the snapshot can grant automatic modifiers.
    const hasCharge=state(c,"charged",true,"charged this turn");
    const melee=attack(c,"melee");
    const result=[];
    if(d==="awakened dynasty"&&/^while a necrons character model is leading this unit,? (?:each time a model in (?:this|that) unit makes an attack,? )?add 1 to (?:the )?hit rolls?\.?$/.test(t)){
      result.push({effect:"+1 to hit",recipient:"Led by a Necrons Character",
        match:g=>g.leaders.some(m=>satisfies(m.kw,"necrons character")),mods:{hit:1}});
    }else if(d==="green tide"){
      if(/(?:^|\.)\s*friendly boyz units?'? melee attacks have \[?sustained hits 1\]?(?:\.|$)/.test(t))
        result.push({effect:"Sustained Hits 1",recipient:"Boyz",gates:[melee],mods:{sustained:1}});
      if(/(?:^|\.)\s*if a friendly orks infantry unit made a charge move this turn,? (?:that|the) unit's melee attacks have \[?lethal hits:\s*non-monster\s*\/\s*vehicle\]?(?:\.|$)/.test(t)){
        const targets=array(c.targetKeywords).map(key).filter(Boolean);
        const allowed=targets.length?!targets.some(k=>/^(monster|vehicle)s?$/i.test(k)):null;
        result.push({effect:"Lethal Hits",recipient:"Orks Infantry",gates:[melee,hasCharge,gate(allowed,"target is neither Monster nor Vehicle")],mods:{lethal:true}});
      }
    }else if(d==="bully boyz"&&/^friendly (?:nobz|meganobz)(?: units?)?(?:\s*\/\s*| and | or )(?:nobz|meganobz) units?'? melee attacks have \[?sustained hits 1\]?\.?$/.test(t)&&
      /\bmeganobz\b/.test(t)&&/\bnobz\b/.test(t)){
      result.push({effect:"Sustained Hits 1",recipient:"Nobz/Meganobz",gates:[melee],mods:{sustained:1}});
    }else if(d==="canoptek court"&&/power matrix/.test(t)&&/\bcryptek\b/.test(t)&&/\bcanoptek\b/.test(t)&&
        /(?:cryptek|canoptek)(?: units?)?(?:\s*\/\s*| or | and )(?:cryptek|canoptek) units?\b/.test(t)&&
        !/\b(except|excluding|unless|against|only|stationary|ranged|melee|enemy (?:cryptek|canoptek))\b/.test(t)&&
        /re-?roll (?:a |the |that )?hit rolls? of 1/.test(t)&&/wholly within/.test(t)&&
        /re-?roll (?:(?:a|the|that) )?hit rolls?(?!s|\s+of\s+1)/.test(t)){
      const recipient="Cryptek/Canoptek";
      result.push({effect:"Re-roll hit rolls of 1",recipient,mods:{rerollHits:"ones"}});
      result.push({effect:"Re-roll failed hits instead",recipient,gates:[state(c,"matrix",true,"wholly within the Power Matrix")],mods:{rerollHits:"all"}});
    }else if(d==="brute bosses"&&/\bwarboss\b/.test(t)&&/destroyed/.test(t)&&/fight/.test(t)){
      result.push({effect:"Fight on death",recipient:"Warboss",model:true,
        gates:[gate(null,"check the slain Warboss, fight timing and required roll")]});
    }else if(d==="runt swarm"&&/\bgretchin\b/.test(t)){
      if(words(t,"battleline"))result.push({recipient:"Gretchin",effect:"Battleline"});
      if(/action/.test(t)&&/advanced?/.test(t)&&/(fell back|fall back|falling back)/.test(t))
        result.push({recipient:"Gretchin",effect:"Action after advancing or falling back",
          gates:[gate(c.advanced===true||c.fellBack===true?true:c.advanced===false&&c.fellBack===false?false:null,"advanced or fell back"),gate(null,"check remaining action restrictions")]});
    }else if(d==="hand of the dynasty"&&/\bimmortals\b/.test(t)&&/advanced?/.test(t)&&/shoot|assault/.test(t)){
      result.push({recipient:"Immortals",effect:"Shooting access after advancing",gates:[state(c,"advanced",true,"advanced"),gate(null,"verify eligible weapons and action restrictions")]});
    }
    if(result.length)return result;
    // A closed grammar for straightforward passive grants. More complex
    // conditionals remain visible but do not become automatic bonuses.
    const m=t.match(/^friendly ([\w' /-]+?) units?'?(?: \(excluding ([\w' /-]+?) units?\))? (melee|ranged) attacks have \[?(sustained hits 1|lethal hits|devastating wounds)\]?(?: if (?:they|that unit) (remained stationary|made a charge move|advanced|fell back) this turn)?\.?$/);
    if(m&&!/\b(if|while|unless|not|excluding|only|against|within)\b/.test(m[1])){
      const mods={"sustained hits 1":{sustained:1},"lethal hits":{lethal:true},"devastating wounds":{dev:true}}[m[4]];
      const gates=[attack(c,m[3])];
      const flag={"remained stationary":"stationary","made a charge move":"charged",advanced:"advanced","fell back":"fellBack"}[m[5]];
      if(flag)gates.push(state(c,flag,true,m[5]+" this turn"));
      return [{recipient:m[1],exclude:m[2],effect:m[4],gates,mods}];
    }
    return [skip(t?"Recipient or trigger outside the supported wording":"No ability text supplied")];
  }

  function stratagem(a,c){
    const text=key(a.text),target=key(a.target)||text.match(/\btarget:\s*([^.]*)/)?.[1]||"";
    const cp=cost(a.cp??a.cost),phase=tidy(a.phase)||tidy(a.when)||text.match(/\bwhen:\s*([^.]+)/)?.[1]||"";
    const windows=key(phase).match(/\b(command|movement|shooting|charge|fight)\b/g)||[];
    const actual=key(c.phase).replace(/ phase$/,"");
    const gates=[gate(windows.length&&actual?windows.includes(actual):null,phase||"check phase"),
      gate(cp!=null&&cost(c.cp)!=null?cost(c.cp)>=cp:null,cp!=null?cp+" CP required":"unknown CP cost")];
    if(a.turn&&/your|opponent/i.test(a.turn)){
      const turn=key(a.turn);
      gates.push(gate(c.turn?key(c.turn)===turn:null,a.turn));
    }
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
    if(key(a.name)==="armed to da teef"&&key(a.detachment)==="bully boyz"&&
      /^(meganobz\/nobz|nobz\/meganobz)$/.test(recipient)&&
      /re-?roll (?:a |the |that )?hit rolls? of 1/.test(text)&&
      /if your unit is riled up,? (?:you can )?re-?roll (?:the |that )?hit rolls?/.test(text)){
      if(!windows.length&&c.phase)gates[0]=gate(actual==="fight","Fight phase");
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
    if(m&&!satisfies(family(entry.unit,entry.unit.faction||a.faction),scope))
      valid="Bearer needs "+scope;
    if(!m)gates.push(gate(null,"verify bearer restriction"));
    if(!a.detachment)gates.push(gate(null,"check detachment restriction"));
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
    if(/\b(once per|once in|first time|after|unless|when|before|start of|end of|battle-shocked|excluding)\b/.test(text))
      gates.push(gate(null,"verify timing and remaining conditions"));
    return {kind:"enhancement",effect,gates,entry,invalid:valid,recipient:scope||entry.unit.name};
  }
  function makeRow(rule,spec,all){
    const {kind="ability",effect,recipient,gates=[],exclude,entry}=spec;
    const row={det:rule.det,name:rule.name,kind,effect,phase:spec.phase||rule.phase||"",cp:spec.cp??null,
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
      if(k==="rerollHits")mods[k]=mods[k]==="all"?"all":v;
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
    const budget=cost(c.cp);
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

  function audit({game,rules={},match={},faction,names,context={},dpLimit,enhLimit}={}){
    const aos=game==="aos",c=context||{};
    rules=rules||{};match=match||{};faction=faction||rules.faction||match.faction;
    const chosen=split(names??match.dets),all=groupsOf(match,faction,aos);
    const out={names:chosen,dp:aos||!chosen.length?null:0,dpLimit:aos?null:cost(dpLimit)??3,
      enhCost:aos?null:0,enhLimit:aos?null:cost(enhLimit)??4,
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
          push(det,{name:x.rule},{kind:"formation",effect:x.label,recipient:x.kw,gates});
        }
        for(const name of F?.unquantified||[])push(det,{name},{...skip("Formation timing or ability needs a manual check"),kind:"formation"});
        if(!F?.text.length)out.unknown.push(det+" · no formation text");
      }
      assessBudget(out,{});
      return out;
    }
    for(const det of chosen){
      const ds=array(rules.detachments).filter(d=>key(d.name)===key(det));
      const d=ds.length===1?ds[0]:null;
      if(!d||cost(d.dp)==null){out.dp=null;out.unknown.push(det+" · missing or ambiguous detachment cost");}
      else if(out.dp!=null)out.dp+=cost(d.dp);
      if(!d?.abilities?.length)out.unknown.push(det+" · no ability text available");
      if(!d)continue;
      for(const a of array(d.abilities))for(const spec of passive(det,a,c))push(det,a,spec);
      for(const a of array(rules.stratagems).filter(x=>key(x.detachment)===key(det)))push(det,a,stratagem(a,c));
    }
    if(out.dp!=null&&out.dp>out.dpLimit)out.issues.push(out.dp+" DP exceeds the "+out.dpLimit+" DP limit");
    const enh=array(match.found).filter(e=>e.enh);
    if(enh.length>out.enhLimit)out.issues.push("More than "+out.enhLimit+" enhancements");
    for(const entry of enh){
      const candidates=array(rules.enhancements).filter(x=>key(x.name)===key(entry.enh));
      const a=candidates.length===1?candidates[0]:null;
      if(!a||cost(a.cost)==null){out.enhCost=null;out.unknown.push(entry.enh+" · check enhancement cost");}
      else if(out.enhCost!=null)out.enhCost+=cost(a.cost);
      if(!a){
        push("Unknown",{name:entry.enh},{kind:"enhancement",...skip("No unique catalog enhancement")});
        continue;
      }
      let error;
      if(a.detachment&&!has(chosen,a.detachment))error="Requires "+a.detachment;
      else if(enh.filter(e=>key(e.enh)===key(entry.enh)).length>1&&!/^[^.]*unit only\b/i.test(a.text))error="Repeated character enhancement";
      const spec=enhancement({...a,faction},entry,error,c);
      if(spec.invalid)out.issues.push(entry.unit.name+" · "+entry.enh+" · "+spec.invalid);
      if(!spec.recipient||!a.text)out.unknown.push(entry.enh+" · check bearer");
      push(a.detachment||"Army",a,spec);
    }
    assessBudget(out,c);
    // Re-resolve grants after an attachment breaks. On a multi-character
    // survivor line only a grant shared by every possible survivor is safe.
    for(const [i,g] of all.entries()){
      const group=out.groups[i];
      if(!g.leaders.length){group.unledMods={...group.mods};group.soloMods={...group.mods};continue;}
      const alone=m=>{
        const solo={...m.e,role:null,group:null};
        return audit({game,rules,match:{found:[solo]},faction,names:chosen,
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
  const api={audit,diff};
  if(node)module.exports=api;else root.WHDetachmentAudit=api;
})(typeof globalThis==="undefined"?this:globalThis);
