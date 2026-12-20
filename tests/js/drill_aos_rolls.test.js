// Drill level 4 for AoS (web/drill.js rollQuestion): each answer is the exact chance, worked by brute force here
// over the dice (casting with unbinding, chanting with banked points, banishing, charge and run rolls); four
// distinct choices; the slips are named. Synthetic, no rules bundle.
"use strict";
const assert=require("node:assert/strict");
const D=require("../../web/drill.js"),M=require("../../web/aos_magic.js");
const pct=v=>{const x=v*100;return (x>=9.95||x===0?Math.round(x):x.toFixed(1))+"%";};
const deps={magic:M};
// brute-force references, independent of aos_magic.js
const cast=(cv,mod,ub)=>{let p=0;for(let a=1;a<=6;a++)for(let b=1;b<=6;b++){if(a===1&&b===1)continue;const t=a+b+mod;if(t<cv)continue;
  let q=1;if(ub){q=0;for(let c=1;c<=6;c++)for(let d=1;d<=6;d++)if(c+d<=t)q+=1/36;}p+=q/36;}return p;};
const chant=(cv,rp)=>{let p=0;for(let a=2;a<=6;a++)if(a+rp>=cv)p+=1/6;return p;};
const two=n=>{let p=0;for(let a=1;a<=6;a++)for(let b=1;b<=6;b++)if(a+b>=n)p+=1/36;return p;};
const one=n=>Math.max(0,Math.min(6,7-n))/6;
assert.equal(D.LEVELS.aos.length,4);assert.equal(D.LEVELS["40k"].length,3,"40K keeps three levels");
const seen=new Set(),rng=D.seeded(4242);
for(let i=0;i<400;i++){
  const Q=D.question("aos",4,rng,deps);seen.add(Q.kind);
  assert.equal(Q.level,4);assert.equal(Q.options.length,4);
  assert.equal(new Set(Q.options.map(o=>pct(o.v))).size,4,Q.show.text+" "+Q.options.map(o=>pct(o.v)));
  assert.ok(Q.options[Q.correct].right);
  for(let j=1;j<4;j++)assert.ok(Q.options[j].v>=Q.options[j-1].v);
  const t=Q.show.text,num=re=>+(t.match(re)||[])[1];
  let ref;
  if(Q.kind==="cast")ref=cast(num(/Casting value (\d+)/),/\+1 to the casting/.test(t)?1:/−1 to the casting/.test(t)?-1:0,/unbind/.test(t));
  else if(Q.kind==="chant")ref=chant(num(/Chanting value (\d+)/),/no ritual/.test(t)?0:num(/(\d+) ritual point/));
  else if(Q.kind==="banish")ref=two(num(/Banishment value (\d+)/)-(num(/has (\d+) manifestation/)-1));
  else if(Q.kind==="charge"){const g=num(/is (\d+)″ away/),need=Math.ceil(g-0.5)-(/\+1 to your charge/.test(t)?1:0);ref=/only 1 charge dice/.test(t)?one(need):two(need);}
  else ref=one(num(/objective is (\d+)″/)-num(/Move (\d+)″/));
  assert.ok(Math.abs(Q.answer-ref)<1e-12,Q.kind+": "+t+" got "+Q.answer+" expected "+ref);
  assert.ok(Q.explain.derive.join(" ").includes(pct(Q.answer)),"the explanation states the answer");
}
assert.deepEqual([...seen].sort(),["banish","cast","chant","charge","run"]);
// 40K never asks level 4
assert.equal(D.question("40k",4,D.seeded(1)).level,3);
// the page: level 4 shows its own note, and switching to 40K from level 4 falls back to level 3
const {JSDOM}=require("jsdom");const dom=new JSDOM(`<div id="d"></div>`);
const el=dom.window.document.getElementById("d"),esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let game="aos";globalThis.WHMagic=M;
const C=D.mount(el,()=>({game}),esc,{rng:D.seeded(7),storage:null});C.draw();
const sel=el.querySelector('[data-dr="level"]');sel.value="4";sel.dispatchEvent(new dom.window.Event("change"));
assert.match(el.textContent,/casting, chanting, banishing, charging and running/);
el.querySelector("[data-opt]").dispatchEvent(new dom.window.Event("click"));
assert.match(el.querySelector(".dr-explain").textContent,/%/);
game="40k";C.draw();assert.equal(C.state.level,3);
console.log("drill AoS level 4: 400 questions ok");
