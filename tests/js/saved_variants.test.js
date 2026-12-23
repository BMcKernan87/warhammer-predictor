"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {JSDOM}=require("jsdom");
test("Matchup variant IDs preserve assignments, deployment and legacy saves",async t=>{
  const html=fs.readFileSync(require.resolve("../../web/index.html"),"utf8");
  const {window:w}=new JSDOM(html,{runScripts:"outside-only"}); t.after(()=>w.close());
  const rows=new Map([["old",{name:"Past",game:"40k",text:"Warboss",faction:"Orks"}]]);
  const $=sel=>w.document.querySelector(sel);
  let refresh;
  const db={doc:key=>({set:async data=>{rows.set(key.slice(6),data);refresh();}}),
    collection:()=>({onSnapshot:cb=>{refresh=()=>cb({docs:[...rows].map(([id,x])=>({id,data:()=>x}))});refresh();}})};
  Object.assign(w,{$,esc:String,DBP:Promise.resolve(db),GAME:"40k",MATCH:{a:{found:[1,2,3]}},
    ATTACH:{a:{}},LASTLIST:{},fillDets:async(box,fac,value)=>{box.dataset.det=value;},
    detVal:box=>box.dataset.det||"",refreshMatches:async()=>{},render:()=>{}});
  w.eval(html.slice(html.indexOf("let LISTS ="),html.indexOf("let GP = null"))+
    "\nwindow.test={initLists,saveList,loadSavedList};");
  await w.test.initLists();
  $("#fa").add(new w.Option("Orks","Orks"));$("#fa").value="Orks";
  $("#la").value="Warboss\nBoyz\nBoyz";
  for (let i=1;i<=2;i++) {
    $("#variant-a").value="My list "+i;
    $("#da").dataset.det="D"+i;
    $("#ra").value="Deployment "+i;
    w.ATTACH.a={"Warboss#1":"Boyz#"+i};
    await w.test.saveList("a");
  }
  const ids=[...rows.keys()];
  assert.equal(ids.length,3);
  for (let i=1;i<=2;i++) {
    await w.test.loadSavedList("a",ids[i]);
    assert.equal($("#variant-a").value,"My list "+i);
    assert.equal($("#da").dataset.det,"D"+i);
    assert.equal($("#ra").value,"Deployment "+i);
    assert.equal(w.ATTACH.a["Warboss#1"],"Boyz#"+i);
  }
  $("#ra").value="Changed";await w.test.saveList("a",true);
  assert.equal(rows.size,3);assert.equal(rows.get(ids[2]).deployment,"Changed");
  await w.test.loadSavedList("a","old");
  assert.equal($("#ra").value,"");assert.equal(Object.keys(w.ATTACH.a).length,0);
});
