/* The player's core journeys in a real browser at phone and desktop width (burndown 150). Runs on every pull request.
 * It serves web/ with the small made-up catalogue and saved game from the tests, so it needs no rules bundle, no private data
 * and no assistant; every request that leaves this computer is blocked.
 * Usage: node tools/journeys.js [--wrong-subtotal]    (needs playwright and jsdom on NODE_PATH; see .github/workflows/ci.yml)
 * --wrong-subtotal expects a wrong total on purpose: the run has to fail. */
"use strict";
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const {chromium} = require("playwright");
const {rulesFor, UNITS, memoryDb} = require("../tests/js/fixtures/page.js"), Records = require("../web/game_record.js");
const WEB = path.join(__dirname, "../web"), TYPES = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css"};
const prices = (...a) => a.map(([n, c]) => ({models: n + " models", cost: String(c)}));
const [boyz, leader, , gretchin] = UNITS.ORK;
const RULES = rulesFor({...UNITS, ORK: [{...boyz, composition: ["1 Boss Nob", "9-19 Boyz"], points: prices([10, 85], [20, 170])}, {...leader, name: "Warboss", leads: ["Boyz"], points: prices([1, 100])}, {...gretchin, points: prices([10, 45])}]});
const event = (round, side, unit, what, phase = "Movement") => ({round, side, phase, unit, event: what});
const GAME = Records.revision({game: "40k", title: "Orks vs Necrons", date: "2026-11-01", source: "file: test.md", source_hash: "journeys", extracted: "2026-12-01T00:00:00Z",
  armies: {A: {faction: "Orks", list: ["10 Boyz", "Meganobz"]}, B: {faction: "Necrons", list: ["10 Immortals"]}}, missions: {A: "Take and Hold", B: "Take and Hold"}, deployment: "Both sides line up.", reserves: [], destroyed: [],
  events: [event(1, "A", "Boyz", "advance"), event(1, "B", "Immortals", "hold"), event(2, "A", "Meganobz", "charge", "Charge")], round_vp: [{round: 1, a: 5, b: 1}], final: {a: 80, b: 60, winner: "A", verified: true}});
const say = n => Array(n).fill("Hold the middle with the Boyz and keep the Gretchin home.").join(" ");
const plan = (id, n) => ({id, game: "40k", opponent: "Necrons", plan: say(n), mission: "Take and Hold", firstOpen: say(n), firstReply: say(n), firstRevise: say(n), secondOpen: say(n), secondReply: say(n), secondRevise: say(n), failure: say(n), endgame: "Gretchin on home", unverified: "A NOTE TO MYSELF", focus: "Roles", created: 1, updated: 1});

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]).slice(1) || "index.html", file = path.join(WEB, u);
  if (RULES[u]) { res.writeHead(200, {"content-type": TYPES[".json"]}); return res.end(JSON.stringify(RULES[u])); }
  if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {"content-type": TYPES[path.extname(file)] || "application/octet-stream"}); fs.createReadStream(file).pipe(res);
});

async function open(browser, base, width, hash, errors) {
  const page = await browser.newPage({viewport: {width, height: 844}});
  await page.route(u => u.origin !== base, r => r.abort());
  page.on("pageerror", e => errors.push(e.message)); page.setDefaultTimeout(8000);
  await page.addInitScript(`{const db=(${memoryDb})(${JSON.stringify({["games/" + GAME.id]: GAME})});window.claude={use:async what=>what==="db"?db:null};}`);
  await page.goto(base + "/" + hash); await page.waitForFunction(() => typeof RS !== "undefined" && RS.a && document.querySelector("#pip-start")?.hidden === false);
  return page;
}
async function list(page, side, text) {
  const box = page.locator("#l" + side);
  await box.fill(text); await page.waitForFunction(s => !listPending(s), side);
}
const total = async (page, n) => { const t = await page.locator("#pip-roster-a").textContent(); assert.match(t, new RegExp(`(^|\\D)${n} / `), `expected ${n} points, the page shows: ${t.replace(/\s+/g, " ").slice(0, 120)}`); };
const press = async (page, sel) => { await page.locator("#roster-review " + sel).click(); await page.waitForFunction(() => !listPending("a")); };
const active = page => page.evaluate(() => { const e = document.activeElement; return e.id || e.textContent.trim(); });
const review = page => page.locator("#roster-review").textContent();

const JOURNEYS = {
  async "the four list cases"(page, wrong) {
    await page.locator('#pip-next [data-next="paste"]').click(); await page.selectOption("#fa", "Orks");
    await list(page, "a", "Warboss\n• 10x Boyz (85 points)\n  ◦ 10x Slugga"); await total(page, wrong ? 100 : 185);
    await list(page, "a", "10 Boyz and 11 Gretchin"); assert.match(await review(page), /Line 1 may contain two units/); await press(page, "[data-rr-action]"); assert.equal(await page.inputValue("#la"), "10 Boyz\n11 Gretchin");
    await list(page, "a", "Warboss\n0 Boyz"); assert.match(await review(page), /Line 2 “0 Boyz” · Boyz has 0 models/); await total(page, 100);
    await list(page, "a", "Warboss leading Boyz\n10 Boyz\n20 Boyz"); await press(page, '[data-rr-action$="|1"]'); await total(page, 355);
    assert.deepEqual(await page.evaluate(() => MATCH.a.found.filter(e => e.role === "bodyguard").map(e => e.models)), [20]);
  },
  async "moving around by keyboard"(page, _, width) {
    await page.locator('nav [data-activity="practice"]').focus(); await page.keyboard.press("Enter"); await page.waitForFunction(() => location.hash === "#practice" && document.querySelector('nav [data-activity="practice"]').getAttribute("aria-current") === "page");
    await page.locator(".nav-more > summary").focus(); await page.keyboard.press("Enter"); await page.waitForFunction(() => document.querySelector(".nav-more").open); await page.waitForTimeout(50);
    const inside = () => page.evaluate(() => document.querySelector(".nav-more-list").contains(document.activeElement));
    if (width < 700) {
      const stops = await page.locator(".nav-more-list a, .nav-more-list button").count();
      for (let i = 0; i <= stops; i++) { assert.ok(await inside(), "Tab left the More sheet"); await page.keyboard.press("Tab"); }
      for (let i = 0; i <= stops; i++) { await page.keyboard.press("Shift+Tab"); assert.ok(await inside(), "Shift+Tab left the More sheet"); }
      await page.keyboard.press("Escape"); assert.equal(await active(page), "More"); await page.keyboard.press("Enter"); await page.waitForTimeout(50);
    }
    await page.locator('.nav-more-list a[data-view="tactics"]').focus(); await page.keyboard.press("Enter"); await page.waitForFunction(() => !document.querySelector("#v-tactics").hidden);
    if (width < 700) await page.waitForFunction(() => document.querySelector("#v-tactics").contains(document.activeElement));
    await page.goBack(); await page.waitForFunction(() => location.hash === "#practice");
  },
  async "opening a saved game"(page) {
    await page.evaluate(() => { location.hash = "#games"; }); const card = page.locator("#v-games", {hasText: "Orks vs Necrons"}); await card.waitFor();
    await page.locator("#v-games").getByRole("button", {name: "Study on the map"}).click(); await page.locator("#v-games").locator("[data-game-map-trail], .pip-game-map").first().waitFor();
  }
};
const pages = async (page, size) => (((await page.pdf({preferCSSPageSize: true, printBackground: true})).toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g)) || []).length;
async function printing(page) {
  await page.evaluate(() => { window.print = () => {}; });
  for (const [n, sheets] of [[1, 1], [9, 2]]) for (const size of ["letter", "a4"]) {
    await page.evaluate(b => { const el = document.createElement("div"); el.id = "journey"; document.querySelector("#journey")?.remove(); document.querySelector("main").prepend(el);
      WHRecord.playbooks = () => [b]; WHPrep.render(el, {game: "40k", k: "a", opp: "b", ownName: "Orks", setup: {}}); }, plan("p" + n, n));
    await page.locator("#journey [data-prep-card]").first().click(); await page.selectOption("#journey [data-prep-size]", size);
    const fit = await page.locator("#journey [data-prep-fit]").textContent(); assert.match(fit, sheets === 1 ? /^Fits one/ : /^Too long for one/);
    await page.locator("#journey [data-prep-notes]").uncheck(); await page.locator("#journey [data-prep-print]").click();
    assert.doesNotMatch(await page.locator(".pip-print").textContent(), /NOTE TO MYSELF/); const got = await pages(page); assert.ok(sheets === 1 ? got === 1 : got > 1, `${size}: ${got} sheets, and the page said: ${fit}`);
    await page.evaluate(() => { dispatchEvent(new Event("afterprint")); }); assert.equal(await page.locator(".pip-print").count(), 0);
  }
}

server.listen(0, "127.0.0.1", async () => {
  const base = "http://127.0.0.1:" + server.address().port, wrong = process.argv.includes("--wrong-subtotal"), problems = [];
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      for (const [name, run] of [...Object.entries(JOURNEYS), ...(width === 1280 ? [["printing a battle card", printing]] : [])]) {
        const errors = []; let page;
        try { page = await open(browser, base, width, "#predict", errors); await run(page, wrong, width); assert.deepEqual(errors, []); console.log(`ok · ${width}px · ${name}`); }
        catch (e) { problems.push(`${width}px · ${name} · ${e.message}`); }
        await page?.close();
      }
    }
  } finally { await browser.close(); server.close(); }
  if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
  console.log("Core journeys passed at 390px and 1280px.");
});
