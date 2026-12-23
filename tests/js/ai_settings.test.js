// Burndown 138 to 140: who answers, what is sent, and whether settings were really stored. Fake keys, no network.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {open} = require("./fixtures/page.js"), O = require("../../web/outgoing.js");
const KEYS = {"llm-key-anthropic": "sk-ant-fake-one", "llm-key-openai": "sk-fake-two"};
const click = (p, sel) => { p.q(sel).click(); return p.wait(5); };

function providers(p, claude) {
  const hosts = [], bodies = [];
  p.w.fetch = async (url, init) => { hosts.push(new URL(url).host); bodies.push(init.body);
    const [status, body] = url.includes("anthropic") ? claude() : [200, {status: "completed", output_text: "from gpt"}];
    return {ok: status < 300, status, json: async () => body}; };
  return {hosts, bodies};
}
const limited = () => [429, {error: {type: "rate_limit_error", message: "limit"}}];

test("138: at Claude's limit the player decides, and cancelling sends nothing to the second provider", async () => {
  const p = await open({storage: KEYS}), {hosts} = providers(p, limited), ask = () => p.run('askFor().then(a => a("army lists"))');
  assert.equal(p.q("#llm-switch").value, "ask"); assert.equal(p.q("#llm-switch-row").hidden, false);
  const first = ask().then(() => null, e => e); await p.wait(20);
  assert.match(p.q('[role="dialog"]').textContent, /Send this step to ChatGPT.*OpenAI bills that key.*Nothing has been sent/s);
  await click(p, ".llm-wrap [data-x]");
  assert.equal((await first).code, "cancelled"); assert.deepEqual(hosts, ["api.anthropic.com"]);
  const second = ask(); await p.wait(20); p.q("[data-same]").checked = true; await click(p, "[data-send]");
  assert.equal((await second).text, "from gpt"); assert.equal(p.run("LLM.last"), "chatgpt");
  assert.equal((await ask()).text, "from gpt", "the same choice holds until Claude is back"); assert.equal(p.q(".llm-wrap"), null);
  await p.change("#llm-switch", "manual");
  const third = ask(); await p.wait(20); const n = hosts.length;
  p.q(".llm-a").value = "typed"; await click(p, "[data-ok]"); assert.equal((await third).text, "typed");
  assert.equal(hosts.length, n); assert.equal(p.run("LLM.last"), "pasted");
  await p.change("#llm-switch", "auto"); assert.equal((await ask()).text, "from gpt");
  p.close();
});

const SETUP = {ra: "Secret flank with the Nazdreg", la: "Kevin Example, club night\nBoyz (100 points)\n", ma: "Take and Hold"};
test("139: a note left out is missing from the preview, the automatic request and the pasted one alike, and stays in the setup", async () => {
  const p = await open({storage: KEYS}); p.w.unitBrief = u => (u.unit || u).name; // the made-up datasheets have no full text
  await p.list("a", SETUP.la); await p.list("b", "Immortals (70 points)"); p.q("#ra").value = SETUP.ra;
  p.q("#send-preview").open = true; await p.wait(20);
  assert.match(p.q("#send-notes").textContent, /deployment and reserves notes.*Secret flank.*could not read.*Kevin Example/s);
  const show = async () => { await p.run("sendPreview()"); assert.equal(p.q("#send-status").textContent, ""); return p.q("#send-text").value; };
  const full = await show(); assert.match(full, /Secret flank/); assert.match(full, /Kevin Example/); assert.match(p.q("#send-parts").textContent, /\d+ parts/);
  await p.change('[data-send-note="ra"]', false); await p.change('[data-send-note="la"]', false);
  assert.equal(p.q("#send-parts").textContent, "", "an old preview is not left on show");
  const cut = await show(); assert.doesNotMatch(cut, /Secret flank|Kevin Example/); assert.match(cut, /Boyz/);
  const {bodies} = providers(p, () => [200, {content: [{type: "text", text: "ok"}], stop_reason: "end_turn"}]);
  const send = "askFor().then(async a => a(await coachPrompt(state())))";
  await p.run(send); assert.equal(JSON.parse(bodies[0]).messages[0].content, cut);
  await p.run('llmSetMode("manual")'); const pasted = p.run(send); await p.wait(60);
  assert.equal(p.q(".llm-p").value, cut); p.q(".llm-a").value = "x"; await click(p, "[data-ok]"); await pasted;
  for (const code of ['planPrompt(state(), "analysis")', "gamePlanPrompt(state())"]) assert.doesNotMatch(JSON.stringify(p.run(code)), /Secret flank|Kevin Example/, code);
  assert.equal(p.q("#ra").value, SETUP.ra); assert.equal(p.q("#la").value, SETUP.la); assert.equal(p.run("SENDING"), null);
  p.close();
});
test("139: parts are named by the prompt's own headings, and nothing is taken out unless asked", () => {
  const text = "You are Pip.\nPREGAME EVIDENCE CONTRACT v1\n{}\nARMY A LIST:\nBoyz";
  assert.deepEqual(O.sections(text).map(x => x.title), ["Who Pip is and the task", "Pregame evidence contract", "Army a list"]);
  assert.equal(O.sections(text).reduce((n, x) => n + x.chars, 0), text.length + 1);
  const s = {ra: "note"}; assert.deepEqual(O.strip(s, {}, new Set()), s);
});

function block(p, {set, remove}) {
  const S = p.w.Storage.prototype, real = {s: S.setItem, r: S.removeItem};
  if (set) S.setItem = () => { throw Error("blocked sk-ant-fake-new"); }; if (remove) S.removeItem = () => { throw Error("blocked"); };
  return () => { S.setItem = real.s; S.removeItem = real.r; };
}
test("140: save, update and forget say what the browser really holds", async () => {
  const p = await open({}), key = "#llm-k-anthropic", status = () => p.q("#llm-k-status").textContent;
  const save = async v => { p.q(key).value = v; await click(p, "#llm-k-save"); };
  let free = block(p, {set: true});
  await save("sk-ant-fake-new"); assert.match(status(), /would not save them.*until this page closes/); assert.match(p.q("#llm-k-sum").textContent, /for this visit only/);
  assert.equal(p.run('llmGet("llm-key-anthropic")'), "sk-ant-fake-new", "it still works now");
  await p.change("#llm-mode", "manual"); assert.match(p.q("#llm-saved").textContent, /lasts until this page closes/); assert.equal(p.q("#llm-mode").value, "manual");
  free(); p.q("#llm-k-visit").checked = false;
  await save("sk-ant-fake-new"); assert.match(status(), /^Saved in this browser only/); assert.equal(p.w.localStorage.getItem("llm-key-anthropic"), "sk-ant-fake-new");
  free = block(p, {set: true}); await save("sk-ant-fake-later"); assert.match(status(), /would not save/); assert.equal(p.run('llmGet("llm-key-anthropic")'), "sk-ant-fake-later"); free();
  free = block(p, {remove: true}); await click(p, "#llm-k-forget");
  assert.match(status(), /stopped using them.*would not confirm/); assert.equal(p.run('llmGet("llm-key-anthropic")'), ""); free();
  await click(p, "#llm-k-forget"); assert.equal(status(), "Keys removed from this browser."); assert.equal(p.w.localStorage.getItem("llm-key-anthropic"), null);
  p.q("#llm-k-visit").checked = true; await save("sk-ant-fake-visit"); assert.match(status(), /Nothing is stored/); assert.equal(p.w.localStorage.getItem("llm-key-anthropic"), null);
  assert.doesNotMatch(p.d.body.textContent, /sk-ant-fake/);
  const e = p.run('llmHttpError("openai", 401, {error: {message: "Incorrect API key provided: sk-ab***yz and sk-ant-fake-visit."}})');
  assert.doesNotMatch(e.message, /sk-/); assert.match(e.message, /key hidden/);
  p.close();
});
