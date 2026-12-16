/* Smoke check before a deploy (phase 2 R5): serve a staged release, open it at
 * 400px and 1280px, visit the activity links and tabletop mode, and fail on any
 * page error. Blocked network requests (fonts, CDN) are ignored.
 * Usage: node tools/smoke.js <staged-dir> [port]   (Playwright must be installed) */
"use strict";
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const {chromium} = require("playwright");
const dir = path.resolve(process.argv[2] || ""), port = +(process.argv[3] || 8765);
if (!fs.existsSync(path.join(dir, "index.html"))) { console.error("Give a staged release folder."); process.exit(2); }
const types = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css"};
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split("?")[0]);
  if (u === "/") u = "/index.html";
  const p = path.join(dir, u);
  if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"});
  fs.createReadStream(p).pipe(res);
}).listen(port, async () => {
  const browser = await chromium.launch(), problems = [];
  try {
    for (const width of [400, 1280]) {
      const page = await browser.newPage({viewport: {width, height: 900}});
      page.on("pageerror", e => problems.push(width + "px · " + e.message));
      await page.goto(`http://localhost:${port}/#today`);
      await page.waitForSelector(".pip-today", {timeout: 20000});
      for (const hash of ["#prepare", "#practice", "#armies", "#review", "#games", "#table", "#today"]) {
        await page.evaluate(h => { location.hash = h; }, hash);
        await page.waitForTimeout(600);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 2) problems.push(width + "px · page is " + overflow + "px wider than the window");
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
  if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
  console.log("Smoke check passed at 400px and 1280px.");
});
