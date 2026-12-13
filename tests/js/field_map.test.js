// Board positions come directly from the same deployment catalog as Tactics.
"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const {JSDOM}=require("jsdom");
const api=require("../../web/field_map.js");
const read=name=>fs.readFileSync(require.resolve("../../web/"+name+".js"),"utf8");
const defs=new Function(read("board")+";return {bdDef,bdGeo,DEPLOY40K,DEPLOYAOS}")();
const opts={game:"40k",side:"A",marker:"centre",mode:"charge",distance:9,
  ownName:"Mounted unit",enemyName:"Heavy unit",ownControl:.625,enemyControl:.235,neutral:.14};
const render=(changes={},deps=defs)=>api.render({...opts,...changes},deps);
const parse=html=>JSDOM.fragment(html);
const get=(changes={})=>parse(render(changes));
test("all 18 layouts preserve board coordinates, territories and objective radii",()=>{
  for(const [game,cards] of [["40k",defs.DEPLOY40K],["aos",defs.DEPLOYAOS]])for(const [layout,b] of Object.entries(cards)){
    const fragment=get({game,layout}),svg=fragment.querySelector("svg");
    const {W,H}=defs.bdGeo(layout);
    assert.equal(svg.getAttribute("viewBox"),"0 0 "+W+" "+H);
    assert.equal(svg.querySelectorAll("[data-objective]").length,b.obj.length);
    assert.deepEqual(Array.from(svg.querySelectorAll("[data-objective]"),g=>g.getAttribute("transform")),
      b.obj.map(([,x,y])=>"translate("+x+" "+y+")"));
    assert.equal(svg.querySelectorAll('circle[r="3"]').length,b.obj.length);
    assert.equal(svg.querySelectorAll('[data-objective="focus"]').length,1);
    if(game==="40k"){
      assert.equal(svg.querySelectorAll("polygon").length,2);
      assert.equal(svg.querySelectorAll('circle[r="9"]').length,layout==="Search and Destroy"?1:0);
      assert.match(fragment.textContent,/assumed attacker/);
    }else{
      assert.equal(svg.querySelectorAll("g rect").length,b.A.blocks.length+b.D.blocks.length);
      assert.match(fragment.textContent,/Illustrative token/);
      const distances=b.obj.map(([,x,y])=>Math.hypot(x-W/2,y-H/2));
      assert.equal(distances[[...svg.querySelectorAll("[data-objective]")].findIndex(g=>g.dataset.objective==="focus")], Math.min(...distances));
    }
  }
});
test("40K home refers to the selected side and expansion leaves both possible positions visible",()=>{
  const layout="Tipping Point";
  for(const side of ["A","B"])for(const marker of ["home","enemyHome"]){
    const a=(side==="A")===(marker==="home");
    const svg=get({side,marker,layout});
    assert.equal(svg.querySelector('[data-objective="focus"]').getAttribute("transform"),a?"translate(11 14)":"translate(33 46)");
    assert.ok(svg.textContent.includes("You · "+side));
  }
  assert.equal(get({layout,marker:"expansion"}).querySelectorAll('[data-objective="focus"]').length,2);
  assert.ok(get({layout,mode:"ranged",distance:12}).textContent.includes("12″ shot"));
});
test("the fallback invents neither placement nor probabilities and escapes untrusted names",()=>{
  const bad='"><img src=x onerror="x">';
  for(const layout of ["Into the Fire",bad,"",null]) {
    const html=render({layout,ownName:bad,enemyName:bad,distance:bad,ownControl:null,enemyControl:NaN,neutral:-1});
    assert.ok(html.includes("Schematic"));
    assert.ok(!html.includes("data-objective"));
    assert.equal(parse(html).querySelector("img"),null);
    assert.doesNotMatch(html,/onerror="x"|undefined|NaN|>%|>0%/);
    assert.match(html,/unresolved/);
  }
  const out=parse(render({},{})).textContent;
  assert.match(out,/62.5%/);
  assert.match(out,/23.5%/);
  assert.match(out,/14%/);
  assert.match(out,/9\+ charge/);
  assert.match(get({ownControl:0,enemyControl:1,neutral:0}).textContent,/0%/);
  assert.equal(render({side:"not selected"}),"");
});
test("classic browser scripts use page-level board.js helpers without changing state",()=>{
  const page=vm.createContext({GAME:"40k"});
  for(const name of ["board","field_map"])vm.runInContext(read(name),page);
  const a=page.WHFieldMap.render({...opts,layout:"Tipping Point, Layout A"});
  assert.match(a,/Tipping Point/);assert.match(a,/polygon/);
  page.GAME="aos";
  const b=page.WHFieldMap.render({...opts,game:"aos",layout:"Into the Fire"});
  assert.match(b,/Scions of the Comet/);
  assert.doesNotMatch(b,/polygon/);
  assert.equal(page.GAME,"aos");
  assert.equal(page.document,undefined);
});
