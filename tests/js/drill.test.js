// Drill mode (web/drill.js): every question's answer is the odds table's exact number, the four choices are
// distinct as shown, the profile reading follows the core rules, and the explanation multiplies out.
const assert=require("node:assert/strict");
const D=require("../../web/drill.js"),OT=require("../../web/odds_table.js"),C=require("../../web/calc.js");
const pct=v=>{const x=v*100;return (x>=9.95||x===0?Math.round(x):x.toFixed(1))+"%";};
let n=0;
for(const game of ["40k","aos"])for(const level of [1,2,3]){
  const rng=D.seeded(1000+level+(game==="aos"?50:0));
  for(let i=0;i<150;i++){
    const Q=D.question(game,level,rng);n++;
    assert.equal(Q.options.length,4,"four choices");
    assert.equal(Q.options.filter(o=>o.right).length,1);assert.ok(Q.options[Q.correct].right);
    assert.equal(new Set(Q.options.map(o=>pct(o.v))).size,4,"choices differ as shown: "+Q.options.map(o=>pct(o.v)));
    assert.ok(Q.options.every(o=>o.v>0&&o.v<=1));
    for(let j=1;j<4;j++)assert.ok(Q.options[j].v>=Q.options[j-1].v,"choices in order");
    assert.ok(Math.abs(Q.answer-OT.perAttack(game,Q.h,Q.w,Q.s,Q.stack.length?Q.stack:null))<1e-12,"answer is the odds table's");
    const P=OT.parts(game,Q.h,Q.w,Q.s);
    assert.ok(Math.abs(P.hit*P.wound*P.saveFail-P.total)<1e-9,"no-rule reference is the product of the three rolls");
    if(!Q.stack.length)assert.ok(Math.abs(Q.answer-P.total)<1e-12);
    if(level===3)assert.ok(Q.extra&&Q.stack.includes(Q.extra),"level 3 adds a rule");else assert.equal(Q.extra,null);
    if(game==="40k"&&level>=2){
      const f=Q.show.f;assert.equal(Q.w,C.woundTarget40k(f.S,f.T),"wound roll from S against T");
      const armour=Math.min(7,f.save+Math.abs(f.ap));assert.equal(Q.s,f.invuln&&f.invuln<armour?f.invuln:armour,"save after AP, or the invulnerable save if better");
      assert.match(Q.explain.derive[0],new RegExp("wounds on "+Q.w+"\\+"));
    }
    if(game==="aos"&&level>=2){const f=Q.show.f;assert.equal(Q.s,Math.min(7,f.save+f.rend),"Rend worsens the save");}
  }
}
// level 1 text
const Q=D.question("40k",1,D.seeded(3));assert.match(Q.show.text,/^Hits on \d\+, wounds on \d\+, (save \d\+|no save)$/);
assert.match(Q.explain.parts,/\/6 hit × \d\/6 wound/);
// a known case: BS 3+, S4 vs T4, AP 0 vs Sv 3+ = 4/6 x 3/6 x 2/6 = 11%
assert.equal(pct(OT.perAttack("40k",3,4,3,null)),"11%");
console.log("drill: ok ("+n+" questions)");
