// Element ids on the page must be unique: getElementById returns the first match, so a duplicate silently sends
// a control or a jump link to the wrong element. 2026-12-22: Reminders' "Always on" section was id="rm-aura", the
// same id as the "Always-on rules" checkbox, so its jump link scrolled to the checkbox. Run: node tests/js/page_ids.test.js
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const web=path.join(__dirname,"../../web"),html=fs.readFileSync(path.join(web,"index.html"),"utf8");
const ids=[...html.matchAll(/\sid="([^"$`{}]+)"/g)].map(m=>m[1]);
const dup=ids.filter((x,i)=>ids.indexOf(x)!==i);
assert.deepEqual([...new Set(dup)],[],"static ids in index.html are unique");
// Reminders phase sections: their ids, built from the phase keys, must not hit a static id
const rem=fs.readFileSync(path.join(web,"reminders.js"),"utf8");
const keys=[...rem.match(/const PH = \[(.*?)\];/)[1].matchAll(/\["([a-z]+)",/g)].map(m=>m[1]);
assert.ok(keys.includes("aura")&&keys.length>=8,"phase keys read");
assert.match(rem,/id="rm-ph-\$\{k\}"/);assert.match(rem,/data-jump="rm-ph-\$\{k\}"/);
for(const k of keys)assert.ok(!ids.includes("rm-ph-"+k),"rm-ph-"+k);
for(let i=0;i<12;i++)assert.ok(!ids.includes("rm-aos-"+i),"rm-aos-"+i);
console.log("page ids: ok");
