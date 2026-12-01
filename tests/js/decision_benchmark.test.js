const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const L=require("../../tools/decision_benchmark_lib.js"),CLI=require("../../tools/decision_benchmark.js");
const read=p=>JSON.parse(fs.readFileSync(path.join(__dirname,"../../",p),"utf8"));
const packets=L.validatePackets(read("data/decision_points/development_packets.json"));
const labels=read("data/decision_points/development_labels.json"),replays=read("data/decision_points/development_replays.json");
assert.equal(packets.length,8);assert.equal(new Set(packets.map(p=>p.game_id)).size,3);
for(const p of packets){
 const l=labels.find(l=>l.case_id===p.id);assert.ok(l);assert.ok(l.after.every(x=>x.at>p.cutoff));assert.ok(l.actual_choice===null||p.options.some(o=>o.id===l.actual_choice));
 const raw=L.prompt(p,"raw"),grounded=L.prompt(p,"grounded");
 assert.ok(grounded.startsWith(raw+"\n\nDETERMINISTIC CONDITIONAL CHECKS\n"));
 assert.ok(raw.includes("SHARED CURRENT-RULE SUMMARIES"));
 for(const prompt of [raw,grounded]){
   assert.ok(!prompt.includes(p.source.url));assert.ok(!prompt.includes(p.game_id));assert.ok(!prompt.includes('"actual_choice"'));assert.ok(!prompt.includes('"cutoff"'));
 }
}
const replay=L.replay(replays);
assert.deepEqual([replay.n,replay.matched,replay.mismatched,replay.unresolved],[4,3,0,1]);
assert.deepEqual(replay.results.map(r=>r.calculated),[4,6,3,null]);
const p=packets[0];
assert.throws(()=>L.validatePacket({...p,winner:"A"}),/unexpected field/);
assert.throws(()=>L.validatePacket({...p,observations:[{id:"O1",at:"23:59:59",detail:"Future"}]}),/post-cutoff/);
assert.throws(()=>L.validatePacket({...p,cohort:"holdout"}),/verified/);
assert.throws(()=>L.validatePackets([p,p]),/Duplicate/);
const clone=x=>JSON.parse(JSON.stringify(x));
const fakeResponse=p=>({recommendation:"conditional",recognized:false,assessments:p.options.map(o=>({id:o.id,access:"Conditional on stated access.",execution:"Conditional.",mission:"Check the supplied scoring facts.",counterplay:"Compare reply.",resources:"Preserve scoring resources.",risk:"Unknown geometry.",evidence:[p.observations[0].id],mechanical_checks:o.checks.map((c,index)=>({index,...L.expectedCheck(c)}))})),uncertainty:[p.unknowns[0]],next_observation:"Measure access.",abort_trigger:"Abort if access is unavailable."});
const r=fakeResponse(p);assert.deepEqual(L.responseErrors(r,p),[]);assert.equal(L.mechanicalAccuracy(r,p).correct,2);
const missing=clone(r);missing.assessments[0].mechanical_checks=[];assert.ok(L.responseErrors(missing,p).length);
const uncertain=packets[1],overclaim=fakeResponse(uncertain);
overclaim.assessments[0].mechanical_checks[0].awarded_vp=5;
assert.equal(L.mechanicalAccuracy(overclaim,uncertain).unsupported_claims,1);
assert.equal(L.sourceKey("https://youtu.be/abcd?t=12"),L.sourceKey("https://www.youtube.com/watch?v=abcd"));
const root=fs.mkdtempSync(path.join(os.tmpdir(),"wh-decision-"));
try{
 const input=path.join(root,"input.json"),run=path.join(root,"run"),response=path.join(root,"response.json"),gradePrompt=path.join(root,"grade.txt"),gradePath=path.join(root,"grade.json");
 fs.writeFileSync(input,JSON.stringify([p]));
 CLI.main(["prepare","--packets",input,"--out",run,"--seed","77"]);
 const manifest=JSON.parse(fs.readFileSync(path.join(run,"manifest.private.json"),"utf8"));
 assert.equal(manifest.tasks.length,2);assert.throws(()=>CLI.main(["prepare","--packets",input,"--out",run,"--seed","77"]));
 fs.writeFileSync(response,JSON.stringify(r));
 const lock=(task,session)=>CLI.main(["lock","--run",run,"--task",task.task_id,"--response",response,"--model","test-fixture-not-real","--settings","fixture","--session",session]);
 lock(manifest.tasks[0],"s1");assert.throws(()=>lock(manifest.tasks[1],"s1"),/already used/);
 lock(manifest.tasks[1],"s2");assert.throws(()=>lock(manifest.tasks[1],"s3"),/EEXIST/);
 CLI.main(["grade-prompt","--run",run,"--case",p.id,"--out",gradePrompt]);
 const prompt=fs.readFileSync(gradePrompt,"utf8");assert.ok(prompt.includes("ANONYMOUS RESPONSES"));assert.ok(!prompt.includes(p.game_id));
 const g={legality:"unresolved",critical_errors:[],scores:Object.fromEntries(L.DIMENSIONS.map(k=>[k,3])),evidence:"Synthetic test only."};
 fs.writeFileSync(gradePath,JSON.stringify({R1:g,R2:g}));
 const record=()=>CLI.main(["record-grade","--run",run,"--case",p.id,"--grade",gradePath,"--kind","ai","--grader","fixture","--session","g1"]);
 record();assert.throws(record,/EEXIST/);
 CLI.main(["summarize","--run",run]);
 const tamper=path.join(run,"locked",manifest.tasks[0].task_id+".json"),locked=JSON.parse(fs.readFileSync(tamper,"utf8"));locked.model="changed";fs.writeFileSync(tamper,JSON.stringify(locked));
 assert.throws(()=>CLI.main(["summarize","--run",run]),/Locked response mismatch/);
 const context=["Base rules checked for this synthetic example."],references=["https://example.invalid/rules"];
 const snapshot={edition:"40k-11e",as_of:"2026-11-30",context,references,engine_compatible:true};
 const serialized=JSON.stringify(snapshot),sha=L.hash(serialized);
 fs.writeFileSync(path.join(root,sha+".json"),serialized);
 const hold={...p,id:"NEW-1",game_id:"NEW-GAME",cohort:"holdout",game_date:"2026-12-01",source:{...p.source,url:"https://youtu.be/new-video"},rules:{edition:"40k-11e",as_of:"2026-11-30",verification:"verified",snapshot_sha256:sha,notes:"Synthetic fixture, not actual official rules",references,context}};
 const registry=[{game_id:"HO-005",source:p.source.url}];
 assert.equal(L.verifyHoldout([hold],registry,registry,root).snapshots[0],sha);
 assert.throws(()=>L.verifyHoldout([{...hold,source:{...hold.source,url:"https://youtu.be/KQRtvkRR10o?t=100"}}],registry,registry,root),/Previously used/);
 assert.throws(()=>L.verifyHoldout([hold],[],registry,root),/Missing known/);
 // Test the release gate with synthetic scores only; this is not a model evaluation.
 const hs=Array.from({length:40},(_,i)=>({...hold,id:"CASE-"+i,game_id:"GAME-"+Math.floor(i/2),source:{...hold.source,url:"https://youtu.be/test-"+Math.floor(i/2)}}));
 const rec={},gr={};for(const x of hs){const resp=fakeResponse(x);rec[x.id]={raw:{valid:true,model:"fixture",settings:"same",response:resp},grounded:{valid:true,model:"fixture",settings:"same",response:resp}};gr[x.id]={kind:"human",raw:{legality:"pass",critical_errors:[],scores:Object.fromEntries(L.DIMENSIONS.map(k=>[k,3]))},grounded:{legality:"pass",critical_errors:[],scores:Object.fromEntries(L.DIMENSIONS.map(k=>[k,4]))}};}
 const result=L.summarize(hs,rec,gr);assert.equal(result.release_gate_passed,true);assert.deepEqual(result.usefulness_delta_cluster_95ci,[1,1]);
 gr[hs[0].id].grounded.critical_errors=["Illegal recommendation"];gr[hs[0].id].grounded.legality="fail";assert.equal(L.summarize(hs,rec,gr).release_gate_passed,false);
 const empty=L.summarize(packets,{},{});assert.equal(empty.paired_human_adjudicable,0);assert.equal(empty.release_gate_passed,false);assert.equal(empty.deltas.usefulness.delta,null);
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log("Eight pre-decision cases, four retrospective scoring replays, leakage guards, paired locks and synthetic release-gate tests passed.");
