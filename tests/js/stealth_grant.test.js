// Run with node --test tests/js/stealth_grant.test.js.
const assert = require("node:assert/strict");
const {test} = require("node:test");
const C = require("../../web/calc.js");
const {unit, wpn, gunline} = require("./fixtures/ab_roster.js");
const grant = {name:"Enhancement: Nether-realm Casket",
  text:"NECRONS model only.While the bearer is leading a unit, models in that unit have the Stealth ability."};
const bearer = unit("Leader",{n:1,ab:[grant]});
const target = (...leaders) => C.parseTarget(gunline,"40k",{models:5,leaders});
const hit = (t,mods={},options={}) => {
  const weapon=C.parseWeapon(wpn("Example",options),"40k");
  return C.resolve([{weapon,firers:1}],t,"40k",mods).steps[0].probs.hit;
};
const close = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-10,actual+" vs "+expected);

test("Casket grants Stealth only while the bearer leads the target", () => {
  const t=target(bearer);
  assert.equal(t.def.stealth,true);
  assert.equal(t.def.hitRanged,0);
  assert.match(t.def.notes.join(" "), /BS by 1.*does not stack.*Ignores Cover/);
  assert.equal(t.notModelled.includes(grant.name),false);
  assert.equal(target().def.stealth,false);
  assert.equal(C.parseDefence(bearer).def.stealth,false);
  assert.equal(target(unit("Personal",{ab:["Stealth"]})).def.stealth,false);
  const conditional = {...grant,text:"If the bearer is on an objective, models in that unit have the Stealth ability."};
  assert.equal(target(unit("Conditional",{ab:[conditional]})).def.stealth,false);
  assert.equal(target(unit("Bearer",{ab:[{...grant,text:grant.text.replace(".While",". While")}]})).def.stealth,true);
});

test("Stealth changes ranged BS once, independently of terrain and hit-roll modifiers", () => {
  const plain=target(), stealth=target(bearer);
  close(hit(plain),4/6);
  close(hit(plain,{cover:true}),3/6);
  close(hit(plain,{cover:true,ignoresCover:true}),4/6);
  close(hit(stealth),3/6);
  close(hit(stealth,{cover:true}),3/6);
  close(hit(stealth,{cover:true,ignoresCover:true}),3/6);
  close(hit(stealth,{cover:true},{ab:"Ignores Cover"}),3/6);
  close(hit(stealth,{hit:-1}),2/6);
  close(hit(stealth,{},{melee:true}),4/6);
  close(hit(stealth,{},{ab:"Torrent"}),1);
});
