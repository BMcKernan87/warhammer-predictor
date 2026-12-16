/* Accessibility check before a deploy (2026-12-16): serve a staged release and,
 * in light and dark mode at 400px and 1280px, visit the activity views, start a
 * practice decision, open the preparation flow and tabletop mode, and report
 * controls without a name or label, targets under 24x24px (a checkbox or radio
 * counts its label), text under WCAG AA contrast, clickable non-controls, images
 * without alt, duplicate ids, and controls reached by Tab with no visible focus.
 * Usage: node tools/a11y.js <staged-dir> [port]   (Playwright must be installed) */
"use strict";
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const {chromium} = require("playwright");
const dir = path.resolve(process.argv[2] || ""), port = +(process.argv[3] || 8766);
if (!fs.existsSync(path.join(dir, "index.html"))) { console.error("Give a staged release folder."); process.exit(2); }
const types = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css"};
// Runs in the page; returns {kind: [finding, ...]}.
const AUDIT = `(()=>{
const R={name:[],label:[],small:[],contrast:[],clickdiv:[],dupid:[],img:[],misc:[]};
const vis=e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"&&!e.closest("[hidden]")&&!e.closest("details:not([open]) > :not(summary)");};
const desc=e=>{let s=e.tagName.toLowerCase();if(e.id)s+="#"+e.id;else if(e.className&&typeof e.className==="string")s+="."+e.className.trim().split(/\\s+/).slice(0,2).join(".");const t=(e.textContent||e.value||e.getAttribute("aria-label")||"").trim().replace(/\\s+/g," ").slice(0,30);const host=e.closest("section[id],[id^=v-],.pip-today,#pip-tabletop");return s+(t?\` "\${t}"\`:"")+(host&&host.id?" in #"+host.id:"");};
const accName=e=>{if(e.getAttribute("aria-label"))return 1;const lb=e.getAttribute("aria-labelledby");if(lb&&lb.split(/\\s+/).some(i=>document.getElementById(i)?.textContent.trim()))return 1;
 if(/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)){if(e.type==="hidden")return 1;if(e.id&&document.querySelector(\`label[for="\${CSS.escape(e.id)}"]\`))return 1;if(e.closest("label"))return 1;if(e.title)return 1;if(/^(submit|button|reset)$/.test(e.type)&&e.value)return 1;return 0;}
 if(e.textContent.trim())return 1;if(e.title)return 1;if(e.querySelector("img[alt]:not([alt=''])"))return 1;return 0;};
for(const e of document.querySelectorAll("button,a[href],[role=button],summary,input,select,textarea")){if(!vis(e))continue;
 if(!accName(e))R[/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)?"label":"name"].push(desc(e));
 if(!/^(INPUT)$/.test(e.tagName)||/^(button|submit|checkbox|radio)$/.test(e.type)){const r=(/^(checkbox|radio)$/.test(e.type)&&e.closest("label")?e.closest("label"):e).getBoundingClientRect();
  const inline=e.tagName==="A"&&e.closest("p,li,td")&&getComputedStyle(e).display==="inline";
  if(!inline&&(r.height<24||r.width<24))R.small.push(desc(e)+\` \${Math.round(r.width)}x\${Math.round(r.height)}\`);}}
for(const e of document.querySelectorAll("img,svg[role=img]")){if(vis(e)&&e.tagName==="IMG"&&!e.hasAttribute("alt"))R.img.push(desc(e));}
for(const e of document.querySelectorAll("[onclick],div[data-act],span[data-act],td[data-act],li[data-act]")){if(!vis(e))continue;if(/^(BUTTON|A|INPUT|SELECT|SUMMARY|LABEL)$/.test(e.tagName))continue;if(e.getAttribute("role")==="button"&&e.tabIndex>=0)continue;if(e.tabIndex<0)R.clickdiv.push(desc(e));}
const ids={};for(const e of document.querySelectorAll("[id]"))ids[e.id]=(ids[e.id]||0)+1;for(const [k,v] of Object.entries(ids))if(v>1)R.dupid.push(k+" x"+v);
const lum=c=>{let m=c.match(/[\\d.]+/g).map(Number);if(/^color\\(srgb/.test(c))m=[m[0]*255,m[1]*255,m[2]*255,m[3]];const f=v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4};return [0.2126*f(m[0])+0.7152*f(m[1])+0.0722*f(m[2]),m[3]===undefined?1:m[3]];};
const bgOf=e=>{for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(s.backgroundImage&&s.backgroundImage!=="none")return null;const c=s.backgroundColor;const m=c.match(/[\\d.]+/g);if(m&&(m.length===3||+m[3]>0.9))return c;}return getComputedStyle(document.body).backgroundColor||"rgb(255,255,255)";};
const seen=new Set();
const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let t;
while((t=walker.nextNode())){if(!t.textContent.trim())continue;const e=t.parentElement;if(!e||seen.has(e)||!vis(e))continue;seen.add(e);
 const s=getComputedStyle(e);const bg=bgOf(e);if(!bg)continue;const [L1,a]=lum(s.color);if(a<1){/*blend*/}
 const [L2]=lum(bg);const ratio=(Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05)*(a<1?a:1);
 const size=parseFloat(s.fontSize),bold=+s.fontWeight>=700,large=size>=24||(bold&&size>=18.66);
 if(ratio<(large?3:4.5)&&!e.closest("button[disabled],[aria-disabled=true]"))R.contrast.push(\`\${desc(e)} \${ratio.toFixed(2)} \${s.color} on \${bg}\`);}
if(!document.documentElement.lang)R.misc.push("html lang missing");
return R;})()`;
// Date inputs move focus into their own date parts, which the browser outlines itself.
const ALLOW = [/^focus · input\[date\]/];
const go = h => async p => { await p.evaluate(x => { location.hash = x; }, h); };
const STEPS = [
  ...["#today", "#prepare", "#practice", "#armies", "#review", "#games"].map(h => [h, go(h), true]),
  ["start practice", async p => { await go("#today")(p); await p.waitForTimeout(500); await p.locator(".pip-today button.lnk", {hasText: /^Start$/}).first().click(); }],
  ["answer", async p => { await p.locator("input[type=radio]").first().check(); await p.getByRole("button", {name: /Show feedback/}).first().click(); }],
  ["prepare for a game", async p => { await go("#prepare")(p); await p.waitForTimeout(500); await p.getByRole("button", {name: /Prepare for a game/}).first().click(); }],
  ["#table", go("#table")],
];
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split("?")[0]);
  if (u === "/") u = "/index.html";
  const p = path.join(dir, u);
  if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"});
  fs.createReadStream(p).pipe(res);
}).listen(port, async () => {
  const browser = await chromium.launch(), found = {}, errors = [];
  const add = (k, where) => { if (!ALLOW.some(r => r.test(k))) (found[k] = found[k] || new Set()).add(where); };
  try {
    for (const scheme of ["light", "dark"]) for (const width of [400, 1280]) {
      const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme});
      page.on("pageerror", e => errors.push(`${scheme} ${width}px · ${e.message}`));
      await page.goto(`http://localhost:${port}/#today`);
      await page.waitForSelector(".pip-today", {timeout: 20000});
      for (const [name, fn, tab] of STEPS) {
        const where = `${scheme} ${width}px ${name}`;
        try { await fn(page); await page.waitForTimeout(700); } catch (e) { errors.push(where + " · step failed: " + e.message.split("\n")[0]); continue; }
        for (const [k, v] of Object.entries(await page.evaluate(AUDIT))) for (const x of v) add(k + " · " + x, where);
        if (!tab) continue;
        await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
        for (let i = 0; i < 80; i++) {
          await page.keyboard.press("Tab");
          const f = await page.evaluate(() => {
            const e = document.activeElement;
            if (!e || e === document.body) return null;
            const s = getComputedStyle(e), r = e.getBoundingClientRect();
            const shown = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== "none");
            const d = e.tagName.toLowerCase() + (e.type ? "[" + e.type + "]" : "") + (e.id ? "#" + e.id : "") + ' "' + (e.textContent || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 25) + '"';
            return {d, bad: !shown, hidden: r.width === 0 || r.height === 0};
          });
          if (f && f.bad) add("focus · " + f.d, where);
          if (f && f.hidden) add("focus · invisible " + f.d, where);
        }
      }
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
  const rows = Object.entries(found).sort();
  for (const [k, v] of rows) console.error(k + "  [" + [...v].slice(0, 4).join("; ") + (v.size > 4 ? `; +${v.size - 4}` : "") + "]");
  for (const e of errors) console.error(e);
  if (rows.length || errors.length) process.exit(1);
  console.log("Accessibility check passed: light and dark, 400px and 1280px.");
});
