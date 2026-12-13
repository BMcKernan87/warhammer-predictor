"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs");
const {JSDOM}=require("jsdom");
const {render}=require("../../web/round_map.js");
const read=name=>fs.readFileSync(require.resolve("../../web/"+name+".js"),"utf8");
const catalog=new Function(read("board")+";return {bdGeo,bdDef,DEPLOY40K,DEPLOYAOS}")();
const army={id:"A1",name:"Scouts",pos:[11,14],side:"own",models:3,oc:4};
const frame={width:44,height:60,side:"A",units:[army],focus:"A1",
  markers:[{id:"C",name:"Centre",pos:[22,30],owner:"own",ownOC:4,enemyOC:2}],
  terrain:[{x:9,y:9,w:4,h:2}],moves:[{id:"A1",points:[[11,6],[13,9],[13,11],[11,14]]}]};
const parse=o=>JSDOM.fragment(render(o));
const token="[data-round-unit]";

test("deployment shapes and objective coordinates are read from the frame for all layouts",()=>{
  for(const name of Object.keys({...catalog.DEPLOY40K,...catalog.DEPLOYAOS})){
    const {W,H}=catalog.bdGeo(name),{A,D,obj}=catalog.bdDef(name);
    const el=parse({width:W,height:H,side:"B",zones:{own:D,enemy:A},
      markers:obj.map(([name,x,y],id)=>({name,id,pos:[x,y],owner:"neutral"}))});
    assert.equal(el.querySelectorAll("[data-zone] rect").length,(A.blocks?.length||0)+(D.blocks?.length||0));
    if(D.poly)assert.equal(el.querySelector("[data-zone=own] polygon").getAttribute("points"),D.poly.map(p=>p.join(",")).join(" "));
    assert.equal(el.querySelectorAll('circle[r="9"]').length,name==="Search and Destroy"?1:0);
    assert.deepEqual([...el.querySelectorAll("[data-objective]")].map(e=>e.getAttribute("transform")),
      obj.map(([,x,y])=>"translate("+x+" "+y+")"));
    assert.match(el.textContent,/You · B/);
    assert.match(el.textContent,/Opponent · A/);
  }
});

test("movement turns and solid terrain retain exact coordinates, including a slain mover",()=>{
  const el=parse({...frame,units:[{...army,models:0},{...army,id:"B2",pos:null}]});
  assert.equal(el.querySelector(token),null);
  assert.equal(el.querySelector("[data-route] polyline").getAttribute("points"),"11,6 13,9 13,11 11,14");
  assert.equal(el.querySelector("[data-ruin]").getAttribute("transform"),"translate(9 9)");
  assert.equal(el.querySelector("[data-ruin] rect").getAttribute("width"),"4");
  assert.match(el.querySelector("[data-objective] title").textContent,/Held by A.*control 4.*control 2/);
  const swapped=parse({...frame,side:"B",units:[{...army,id:"B2"}]});
  assert.match(swapped.querySelector("[data-objective] title").textContent,/Held by B/);
  assert.match(swapped.querySelector("[data-objective] text").textContent,/B/);
  assert.equal(swapped.querySelector("[data-route]"),null);
  const numbered=parse({...frame,markers:[{...frame.markers[0],id:"M4",owner:"enemy"}]});
  assert.equal(numbered.querySelector("[data-objective] text").textContent,"4B");
  assert.match(numbered.querySelector("[data-objective] title").textContent,/M4 Centre · Held by B/);
});

test("stacked labels stay distinct in the centre and at the edge without moving the actual groups",()=>{
  for(const pos of [[22,30],[0,0]]){
    const units=Array.from({length:17},(_,i)=>({...army,id:"A"+(i+1),pos}));
    const o={...frame,units,focus:"A12"};
    const before=JSON.stringify(o),el=parse(o),all=[...el.querySelectorAll(token)];
    assert.equal(JSON.stringify(o),before);
    assert.equal(all.length,17);
    const boxes=all.map(t=>{
      const [x,y]=t.getAttribute("transform").slice(10,-1).split(" ").map(Number);
      const rect=t.querySelector("rect:last-of-type"),w=+rect.getAttribute("width"),h=+rect.getAttribute("height");
      assert.ok(x>=w/2&&x<=44-w/2&&y>=h/2&&y<=60-h/2);
      assert.equal(t.getAttribute("tabindex"),"0");
      assert.equal(t.getAttribute("role"),"button");
      assert.match(t.querySelector("title").textContent,/Scouts.*3 models/);
      assert.equal(t.querySelector("text").textContent,t.dataset.roundUnit);
      return {x,y,w,h};
    });
    for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1))
      assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2||Math.abs(a.y-b.y)>=(a.h+b.h)/2);
    assert.equal(el.querySelectorAll("line").length,17);
    for(const line of el.querySelectorAll("line"))assert.deepEqual([+line.getAttribute("x1"),+line.getAttribute("y1")],pos);
    assert.equal(el.querySelector('[aria-pressed="true"]').dataset.roundUnit,"A12");
  }
});

test("escape frame values, omit invalid geometry and keep unknown ownership distinct from neutral",()=>{
  const bad='"><script>alert(1)</script><img onerror="bad">';
  const el=parse({...frame,units:[{...army,id:bad,name:bad},{...army,pos:[NaN,0]}],
    markers:[{id:bad,name:bad,pos:[11,10],owner:"unknown"},{pos:[4,5],owner:"neutral",name:"Elsewhere"}],
    moves:[{id:bad,points:[[4,1],[bad,6]]}],terrain:[{x:0,y:0,w:Infinity,h:4}]});
  assert.equal(el.querySelector("img,script,[onerror],[data-route],[data-ruin]"),null);
  assert.equal(el.querySelector(token).dataset.roundUnit,bad);
  assert.equal(el.querySelectorAll(token).length,1);
  assert.deepEqual([...el.querySelectorAll("[data-objective] text")].map(e=>e.textContent),["?","–"]);
  assert.doesNotMatch(el.textContent,/NaN|Infinity|undefined/);
  assert.equal(render({...frame,height:Infinity}),"");
  assert.equal(render({...frame,side:"unknown"}),"");
  const browser=vm.createContext({});
  vm.runInContext(read("round_map"),browser);
  assert.equal(browser.WHRoundMap.render(frame),render(frame));
});

test("both orientations can label 80 groups even when the entire roster converges",()=>{
  for(const [width,height] of [[44,60],[60,44]]){
    const units=Array.from({length:80},(_,i)=>({...army,id:"A"+(i+1),pos:[width/2,height/2]}));
    const markers=Array.from({length:6},(_,i)=>({id:"M"+(i+1),pos:[(i%3+1)*width/4,(i<3?1:2)*height/3]}));
    const el=parse({...frame,width,height,markers,units});
    const all=[...el.querySelectorAll(token)];
    assert.equal(all.length,80);
    assert.equal(new Set(all.map(t=>t.getAttribute("transform"))).size,80);
  }
});
