// Local-mode API keys: Claude first, ChatGPT when Claude hits a limit. Synthetic fetch; no network, no real keys.
const assert = require("node:assert/strict");
const store = {};
global.localStorage = {getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }};
global.$ = () => null; global.esc = s => String(s);
const calls = []; let script = [];
global.fetch = async (url, init) => {
  calls.push({url, init, body: JSON.parse(init.body)});
  const [status, body] = script.shift();
  return {ok: status >= 200 && status < 300, status, json: async () => body};
};
const L = require("../../web/llm.js");
(async () => {
  // error mapping: limits, spend caps, billing and overload fall back; bad keys do not
  assert.equal(L.llmHttpError("anthropic", 429, {error: {type: "rate_limit_error", message: "x"}}).code, "rate_limited");
  assert.equal(L.llmHttpError("anthropic", 529, {error: {type: "overloaded_error"}}).code, "unavailable");
  assert.equal(L.llmHttpError("anthropic", 402, {error: {type: "billing_error"}}).code, "quota_exceeded");
  assert.equal(L.llmHttpError("openai", 429, {error: {code: "insufficient_quota"}}).code, "quota_exceeded");
  assert.equal(L.llmHttpError("openai", 401, {error: {message: "bad key"}}).code, "auth");
  assert.deepEqual(L.llmSplit([{role: "system", content: "S"}, {role: "user", content: "U"}]), {system: "S", messages: [{role: "user", content: "U"}]});

  // no keys: nothing keyed
  assert.deepEqual(L.llmKeyed(), {claude: null, gpt: null});

  // Claude request shape
  script = [[200, {content: [{type: "text", text: '{"ok":1}'}], stop_reason: "end_turn"}]];
  const c = L.llmClaudeApi("sk-ant-test", "");
  assert.deepEqual(await c.json("hi", {modelTier: "complex"}), {ok: 1});
  const h = calls[0].init.headers;
  assert.equal(calls[0].url, "https://api.anthropic.com/v1/messages");
  assert.equal(h["x-api-key"], "sk-ant-test");
  assert.equal(h["anthropic-dangerous-direct-browser-access"], "true");
  assert.equal(h["anthropic-version"], "2026-10-21");
  assert.equal(calls[0].body.model, "claude-opus-5-5");
  assert.equal(calls[0].body.output_config.effort, "high");
  assert.ok(!("temperature" in calls[0].body));
  assert.ok(!calls[0].url.includes("sk-"));

  // truncated Claude JSON is reported as invalid_json (callers already retry on that code)
  script = [[200, {content: [{type: "text", text: '{"a":'}], stop_reason: "max_tokens"}]];
  await assert.rejects(c.json("hi"), e => e.code === "invalid_json");

  // OpenAI Responses parsing (raw output array)
  script = [[200, {status: "completed", output: [{type: "message", content: [{type: "output_text", text: "plan"}]}]}]];
  const g = L.llmOpenAiApi("sk-oa-test", "");
  const r = await g("hi");
  assert.equal(r.text, "plan"); assert.equal(r.truncated, false);
  const last = calls[calls.length - 1];
  assert.equal(last.url, "https://api.openai.com/v1/responses");
  assert.equal(last.init.headers.authorization, "Bearer sk-oa-test");
  assert.equal(last.body.model, "gpt-6.2-astra");

  // askFor with both keys: Claude 429 -> ChatGPT answers, labelled as ChatGPT
  store[L.LLM_KEYS.anthropic] = "sk-ant-test"; store[L.LLM_KEYS.openai] = "sk-oa-test"; store["llm-switch"] = "auto";
  calls.length = 0;
  script = [[429, {error: {type: "rate_limit_error", message: "limit"}}], [200, {status: "completed", output_text: '{"from":"gpt"}'}]];
  const ask = await L.askFor();
  assert.deepEqual(await ask.json("prompt"), {from: "gpt"});
  assert.deepEqual(calls.map(x => new URL(x.url).host), ["api.anthropic.com", "api.openai.com"]);
  assert.equal(L.LLM.last, "chatgpt");
  assert.match(L.llmSourceNote(), /ChatGPT/);
  // while Claude is limited, the next step goes straight to ChatGPT
  script = [[200, {status: "completed", output_text: "again"}]];
  assert.equal((await ask("p2")).text, "again");
  assert.equal(new URL(calls[calls.length - 1].url).host, "api.openai.com");

  // a rejected key is reported, not silently switched to the other provider
  L.LLM.limitedUntil = 0;
  script = [[401, {error: {type: "authentication_error", message: "invalid x-api-key"}}]];
  const n = calls.length;
  await assert.rejects((await L.askFor())("p3"), e => e.code === "auth");
  assert.equal(calls.length, n + 1);

  // Claude success is labelled Claude
  script = [[200, {content: [{type: "text", text: "hello"}], stop_reason: "end_turn"}]];
  assert.equal((await (await L.askFor())("p4")).text, "hello");
  assert.equal(L.LLM.last, "claude"); assert.equal(L.llmSourceNote(), "");
  console.log("Local API keys: request shapes, limit fallback to ChatGPT, labels and error mapping passed");
})().catch(e => { console.error(e); process.exit(1); });
