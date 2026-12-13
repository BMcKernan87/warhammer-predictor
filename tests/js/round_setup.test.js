// Compare deployment output against board.js in all 18 layouts.
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const setup=require("../../web/round_setup.js");
const paths=require("../../web/field_paths.js");
const read=n=>fs.readFileSync(require.resolve("../../web/"+n+".js"),"utf8");
const defs=new Function(read("board")+";return {bdGeo,bdIn,DEPLOY40K,DEPLOYAOS}")();
const board=(game="40k",name="Tipping Point",side="A")=>setup.board(game,name,side,defs);
const group=(id,side="own",points=80,move=6,oc=2)=>({id,side,points,move,oc,name:"Group "+id,models:1,melee:true,ranged:false});
const roster=["own","enemy"].flatMap(side=>Array.from({length:12},(_,i)=>group(side+i,side,100+i*10,4+i)));
const dist=([x,y],[u,v])=>Math.hypot(x-u,y-v);
const rectGap=([x,y],l,t,w,h)=>Math.hypot(Math.max(l-x,x-l-w,0),Math.max(t-y,y-t-h,0));
const layoutCases=[["40k",defs.DEPLOY40K],["aos",defs.DEPLOYAOS]];
test("markers and territories follow the printed cards and the viewer's army",()=>{
  for(const [game,cards] of layoutCases){
    assert.deepEqual(setup.layouts(game,defs),Object.keys(cards));
    for(const [name,card] of Object.entries(cards))for(const side of ["A","B"]){
      const b=board(game,name,side),g=defs.bdGeo(name);
      assert.deepEqual([b.width,b.height,b.er],[g.W,g.H,g.er]);
      assert.deepEqual(b.zones.own,side==="A"?card.A:card.D);
      assert.deepEqual(b.zones.enemy,side==="A"?card.D:card.A);
      assert.deepEqual(b.markers.map(m=>m.pos),card.obj.map(([n,x,y])=>[x,y]));
      assert.equal(new Set(b.markers.map(m=>m.id)).size,card.obj.length);
      const middle=b.markers.filter(m=>m.kind==="centre");
      assert.equal(middle.length,1);
      const centre=[g.W/2,g.H/2];
      assert.equal(dist(middle[0].pos,centre),Math.min(...b.markers.map(m=>dist(m.pos,centre))));
      if(game==="40k"){
        for(const key of ["own","enemy"]){
          const h=b.markers.find(m=>m.kind===key+"Home");
          assert.equal(h.territory,key);
          assert.equal(h.name,(side==="A")===(key==="own")?"Attacker home":"Defender home");
        }
      }else{
        assert.deepEqual(b.markers.map(m=>m.token),card.obj.map(x=>x[3]));
        assert.ok(b.markers.every(m=>["expansion","centre"].includes(m.kind)));
      }
    }
  }
});
test("sample obstacles and deterministic point groups fit all boards",()=>{
  const original=JSON.stringify(roster);
  for(const [game,cards] of layoutCases)for(const name of Object.keys(cards)){
    const b=board(game,name),terrain=setup.preset(b);
    assert.equal(terrain.length,6);
    for(const {x,y,w,h} of terrain){
      assert.ok(x>0&&y>0&&x+w<b.width&&y+h<b.height);
      assert.ok(b.markers.every(m=>rectGap(m.pos,x,y,w,h)>=4));
      assert.ok(terrain.some(r=>r.x===b.width-x-w&&r.y===b.height-y-h&&r.w===w&&r.h===h));
    }
    const p=paths.prepare({...b,terrain,clearance:.5});
    let calls=0;
    const result=setup.deploy(b,roster,{...p,route:(a,b)=>{calls++;return p.route(a,b);}});
    assert.ok(calls<=roster.length*8);
    assert.deepEqual(result,setup.deploy(b,roster,p));
    assert.deepEqual(result.map(x=>x.id),roster.map(u=>u.id));
    for(const [i,x] of result.entries()){
      const side=roster[i].side;
      assert.ok(defs.bdIn(b.zones[side],...x.pos),name);
      assert.ok(p.valid(x.pos));
      assert.ok(p.route(x.pos,b.markers.find(m=>m.id===x.goal).pos));
      assert.ok(x.reason.includes(x.goal));
      assert.ok(result.slice(0,i).every(y=>dist(x.pos,y.pos)>=2));
      if(game==="aos"){
        const forbidden=b.zones[side==="own"?"enemy":"own"].blocks;
        assert.ok(forbidden.every(([c,r])=>rectGap(x.pos,c*15,r*11,15,11)>9),name);
      }
    }
  }
  assert.equal(JSON.stringify(roster),original);
});
test("economical home cover, mobile pressure, unchanged opposition after a list edit",()=>{
  const b=board(),p=paths.prepare({...b,terrain:setup.preset(b)});
  const units=[group("A1","own",10,4,0),group("A2","own",180,14),group("A3","own",50),group("B1","enemy"),group("B2","enemy")];
  const before=setup.deploy(b,units,p),after=setup.deploy(b,units.slice(1),p);
  const role=x=>b.markers.find(m=>m.id===x.goal).kind;
  assert.equal(role(before[2]),"ownHome");
  assert.equal(role(before[1]),"expansion");
  assert.equal(role(before[3]),"enemyHome");
  assert.deepEqual(before.slice(-2),after.slice(-2));
  assert.notEqual(role(setup.deploy(b,[units[2]],p)[0]),"ownHome");
});
test("reject mixed systems, blocked deployments and duplicate group identities",()=>{
  assert.deepEqual(setup.layouts("other",defs),[]);
  assert.throws(()=>board("aos","Tipping Point"),/card/);
  assert.throws(()=>board("40k","Into the Fire"),/card/);
  assert.throws(()=>board("40k","__proto__"),/card/);
  assert.throws(()=>board("40k","Tipping Point","D"),/Army/);
  const b=board(),p=paths.prepare({...b,terrain:[{x:0,y:0,w:b.width,h:22}]});
  assert.throws(()=>setup.deploy(b,roster,p),/deployment/);
  assert.throws(()=>setup.deploy(b,[roster[0],roster[0]],p),/distinct/);
  assert.throws(()=>setup.deploy(b,[group("A1")],{valid:()=>true,route:()=>null}),/deployment/);
});
test("classic browser scripts use board.js and do not switch the active game",()=>{
  const env=vm.createContext({GAME:"aos"});
  for(const module of ["board","round_setup"])vm.runInContext(read(module),env);
  const api=env.WHRoundSetup;
  assert.equal(api.layouts("40k").length,6);
  const b=api.board("40k","Search and Destroy","B");
  const p=paths.prepare({...b,terrain:api.preset(b)});
  const placed=api.deploy(b,roster,p);
  assert.ok(placed.every(x=>dist(x.pos,[22,30])>=9));
  assert.ok(placed.slice(0,12).every(x=>x.pos[0]>22&&x.pos[1]>30));
  assert.equal(env.GAME,"aos");
});
test("ordinary 40K reserves use current ownership and the correct opponent zone on either side",()=>{
  const T=require("../../web/tactics.js");
  for(const name of setup.layouts("40k",defs))for(const orientation of ["A","B"])for(const side of ["own","enemy"]){
    const b=board("40k",name,orientation),p=paths.prepare({...b,terrain:setup.preset(b),clearance:.25});
    const reserve={...group("waiting",side),waiting:"reserves",pos:null};
    const other=side==="own"?"enemy":"own";
    const live=[{...group("friend",side),pos:[6,12]},{...group("screen",other),pos:[38,24]}];
    const goal=b.markers.find(m=>m.kind==="centre");
    for(const m of b.markers)m.owner=m===goal?"neutral":side;
    const old=JSON.stringify([reserve,live,b]);
    const entry=setup.ingress(b,reserve,live,p,2);
    assert.equal(entry.goal,goal.id);
    assert.match(entry.reason,/whole unit/);
    assert.ok(p.valid(entry.pos)&&p.route(entry.pos,goal.pos));
    const [x,y]=entry.pos;
    assert.ok(dist(entry.pos,live[0].pos)>=2);
    const result=T.reserves({method:"ingress",onReserve:true,embarked:false,phase:"own-movement",round:2,
      enemyDistance:dist(entry.pos,live[1].pos),edgeDistance:Math.min(x,y,b.width-x,b.height-y),
      inEnemyDeployment:defs.bdIn(b.zones[other],x,y),placementLegal:true});
    assert.equal(result.status,"eligible");
    assert.equal(JSON.stringify([reserve,live,b]),old);
  }
});
test("arrival checks reject wrong rounds, blocked routes, passengers and uncertain permissions",()=>{
  const b=board(),reserve={...group("waiting"),waiting:"reserves"},p=paths.prepare({...b,terrain:[]});
  for(const round of [1,4,5,2.5])assert.equal(setup.ingress(b,reserve,[],p,round),null);
  for(const u of [group("deployed"),{...reserve,waiting:"embarked"},{...reserve,embarked:true},
    {...reserve,models:0},{...reserve,pos:[5,10]}])assert.equal(setup.ingress(b,u,[],p,2),null);
  assert.equal(setup.ingress(board("aos","Into the Fire"),reserve,[],p,2),null);
  assert.equal(setup.ingress(b,reserve,[],{valid:()=>false,route:p.route},2),null);
  assert.equal(setup.ingress(b,reserve,[],{...p,route:()=>null},2),null);
  assert.equal(setup.ingress(b,reserve,[],p,2,{tactics:{reserves:()=>({status:"conditional"})}}),null);
  const first=setup.ingress(b,reserve,[],p,2);
  const next=setup.ingress(b,{...reserve,id:"second"},[{...reserve,pos:first.pos}],p,2);
  assert.ok(dist(first.pos,next.pos)>=2);
});
test("screen boundaries are strict and enemy territory opens only in round three",()=>{
  const b=board(),reserve={...group("waiting"),deploy:{kind:"reserves"}};
  // Only one candidate in the six-inch strip. The centre remains reachable.
  const spot=y=>({valid:([x0,y0])=>x0===6&&y0===y||x0===22&&y0===30,
    route:(a,c)=>({points:[a,c],distance:dist(a,c)})});
  const arrive=(live,y,round)=>setup.ingress(b,reserve,live,spot(y),round);
  assert.equal(arrive([],52,2),null);
  assert.deepEqual(arrive([],52,3).pos,[6,52]);
  const screen=x=>[{...group("foe","enemy"),pos:[x,24]}];
  assert.equal(arrive(screen(14),24,2),null);
  assert.deepEqual(arrive(screen(14.01),24,2).pos,[6,24]);
  assert.equal(arrive([{...group("ally"),pos:[7.99,24]}],24,2),null);
  assert.deepEqual(arrive([{...group("ally"),pos:[8,24]}],24,2).pos,[6,24]);
});
test("the page uses its own reserve checker without a Node dependency",()=>{
  const env=vm.createContext({});
  for(const file of ["board","tactics","field_paths","round_setup"])vm.runInContext(read(file),env);
  const api=env.WHRoundSetup,b=api.board("40k","Dawn of War","B");
  const p=env.WHFieldPaths.prepare({...b,terrain:api.preset(b)});
  assert.ok(api.ingress(b,{...group("reserve"),waiting:"reserves"},[],p,2));
});
