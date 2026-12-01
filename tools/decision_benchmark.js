#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path");
const L=require("./decision_benchmark_lib.js");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const write=(p,v)=>fs.writeFileSync(p,JSON.stringify(v,null,2)+"\n",{flag:"wx"});
const raw=(p,v)=>fs.writeFileSync(p,v,{flag:"wx"});
const opt=(a,key)=>{const i=a.indexOf("--"+key);if(i<0||!a[i+1]||a[i+1].startsWith("--"))throw Error("Required --"+key);return a[i+1];};
const safe=x=>{L.assert(L.safeId(x),"Invalid identifier");return x;};
const ensureId=(run,id)=>path.join(run,safe(id)+".json");
function loadRun(dir){
 const m=read(path.join(dir,"manifest.private.json")),packets=L.validatePackets(read(path.join(dir,"packets.private.json")));
 L.assert(m.version===L.VERSION&&L.hash(packets)===m.packet_set_sha256,"Manifest/packet set mismatch");
 L.assert(L.hash(L.engineFingerprint())===L.hash(m.engine_files),"Engine changed since freeze; use the pinned checkout");
 return {m,packets};
}
function taskFor(m,id){const task=m.tasks.find(t=>t.task_id===id);L.assert(task,"Unknown task");return task;}
function loadLocks(dir,m){
 const locks={};for(const task of m.tasks){
   const file=ensureId(path.join(dir,"locked"),task.task_id);
   if(!fs.existsSync(file))continue;
   const r=read(file),{lock_sha256,...body}=r;
   L.assert(L.hash(body)===lock_sha256&&r.task_id===task.task_id&&r.prompt_sha256===task.prompt_sha256&&r.case_id===task.case_id&&r.variant===task.variant,"Locked response mismatch");
   (locks[task.case_id]??={})[task.variant]=r;
 }
 return locks;
}
function anonymize(m,p,records){
 const pair=records[p.id];
 L.assert(pair?.raw&&pair?.grounded,"Both responses must be locked first");
 L.assert(pair.raw.valid&&pair.grounded.valid,"Malformed/nonconforming response is recorded as invalid; no paired grade");
 const order=[...L.VARIANTS].sort((a,b)=>L.hash([m.seed,p.id,a,"grade"]).localeCompare(L.hash([m.seed,p.id,b,"grade"])));
 const mapping={R1:order[0],R2:order[1]};
 return {mapping,anonymous:Object.fromEntries(Object.entries(mapping).map(([id,v])=>[id,pair[v].response]))};
}
function loadGrades(dir,m,packets,locks){
 const out={};for(const p of packets){
   const file=ensureId(path.join(dir,"grades"),p.id);
   if(!fs.existsSync(file))continue;
   const g=read(file),{grade_sha256,...body}=g;
   L.assert(L.hash(body)===grade_sha256&&g.case_id===p.id,"Grade digest mismatch");
   const {mapping}=anonymize(m,p,locks);
   const r=locks[p.id];
   L.assert(g.response_hashes.raw===r.raw.lock_sha256&&g.response_hashes.grounded===r.grounded.lock_sha256,"Grade response hash mismatch");
   out[p.id]={kind:g.kind,[mapping.R1]:L.validateGrade(g.grades.R1),[mapping.R2]:L.validateGrade(g.grades.R2)};
 }
 return out;
}
function main(argv){
 const [cmd,...a]=argv;
 if(cmd==="prepare"){
   const packets=L.validatePackets(read(opt(a,"packets"))),dir=opt(a,"out"),seed=Number(opt(a,"seed"));
   L.assert(Number.isSafeInteger(seed)&&seed>=0,"Seed must be a nonnegative integer");
   const verification=packets[0].cohort==="holdout"?L.verifyHoldout(packets,read(opt(a,"registry")),read(path.join(__dirname,"../data/decision_points/excluded_games.json")),opt(a,"rules-dir")):null;
   fs.mkdirSync(dir);for(const sub of ["prompts","locked","grades"])fs.mkdirSync(path.join(dir,sub));
   write(path.join(dir,"packets.private.json"),packets);
   const tasks=[];
   for(const p of packets)for(const variant of L.VARIANTS){
     const id=L.hash([seed,p.id,variant,"task"]).slice(0,20),prompt=L.prompt(p,variant);
     raw(path.join(dir,"prompts",id+".txt"),prompt);
     tasks.push({task_id:id,case_id:p.id,variant,prompt_sha256:L.hash(prompt)});
   }
   tasks.sort((a,b)=>a.task_id.localeCompare(b.task_id));
   write(path.join(dir,"manifest.private.json"),{version:L.VERSION,seed,packet_set_sha256:L.hash(packets),engine_files:L.engineFingerprint(),holdout_verification:verification,tasks});
   console.log(JSON.stringify({cohort:packets[0].cohort,cases:packets.length,games:new Set(packets.map(p=>p.game_id)).size,prompts:tasks.length,dir}));
   return;
 }
 if(cmd==="replay"){
   console.log(JSON.stringify(L.replay(read(opt(a,"observations"))),null,2));return;
 }
 const dir=opt(a,"run"),{m,packets}=loadRun(dir),locks=loadLocks(dir,m);
 if(cmd==="lock"){
   const id=safe(opt(a,"task")),task=taskFor(m,id),p=packets.find(p=>p.id===task.case_id);
   const model=opt(a,"model"),session=opt(a,"session"),settings=opt(a,"settings");
   L.assert(!Object.values(locks).some(pair=>Object.values(pair).some(r=>r.session===session)),"Session label already used; use a fresh session per task");
   const original=fs.readFileSync(path.join(dir,"prompts",id+".txt"),"utf8");
   L.assert(L.hash(original)===task.prompt_sha256&&original===L.prompt(p,task.variant),"Prompt differs from frozen task");
   const response_text=fs.readFileSync(opt(a,"response"),"utf8");
   let response=null,errors=[];try{response=JSON.parse(response_text);errors=L.responseErrors(response,p);}catch(e){errors=["Response is not valid JSON"];}
   const record={task_id:id,case_id:p.id,variant:task.variant,prompt_sha256:task.prompt_sha256,model,settings,session,
     valid:errors.length===0,errors,response,response_text,locked_at:new Date().toISOString()};
   write(ensureId(path.join(dir,"locked"),id),{...record,lock_sha256:L.hash(record)});
   console.log(JSON.stringify({task:id,valid:record.valid,errors}));return;
 }
 if(cmd==="grade-prompt"){
   const id=safe(opt(a,"case")),p=packets.find(p=>p.id===id);L.assert(p,"Unknown case");
   const {anonymous}=anonymize(m,p,locks);
   raw(opt(a,"out"),L.gradePrompt(p,anonymous));return;
 }
 if(cmd==="record-grade"){
   const id=safe(opt(a,"case")),p=packets.find(p=>p.id===id);L.assert(p,"Unknown case");
   const {anonymous}=anonymize(m,p,locks),grade=read(opt(a,"grade"));
   L.assert(Object.keys(grade).sort().join(",")==="R1,R2","Grade must have exactly R1 and R2");
   L.validateGrade(grade.R1);L.validateGrade(grade.R2);
   const kind=opt(a,"kind"),grader=opt(a,"grader"),session=opt(a,"session");
   L.assert(["human","ai"].includes(kind),"Grader kind must be human or ai");
   L.assert(!Object.values(locks).some(pair=>Object.values(pair).some(r=>r.session===session)),"Grading session must differ from all forecast sessions");
   const body={case_id:id,kind,grader,session,grade_prompt_sha256:L.hash(L.gradePrompt(p,anonymous)),response_hashes:{raw:locks[id].raw.lock_sha256,grounded:locks[id].grounded.lock_sha256},grades:grade,graded_at:new Date().toISOString()};
   write(ensureId(path.join(dir,"grades"),id),{...body,grade_sha256:L.hash(body)});return;
 }
 if(cmd==="summarize"){
   console.log(JSON.stringify(L.summarize(packets,locks,loadGrades(dir,m,packets,locks),m.seed),null,2));return;
 }
 throw Error("Commands: prepare, lock, grade-prompt, record-grade, summarize, replay");
}
if(require.main===module){try{main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={main};
