/* One way to ask for an AI answer, with a manual fallback.
 * askFor() returns something shaped like the page's Claude connection (call it, or .json(), or .limits()).
 * It uses Claude when it can. If Claude isn't available here, is rate-limited, or the viewer chose
 * "another assistant", it shows the exact prompt with a copy button and a box to paste the other
 * assistant's answer (ChatGPT or any other), then hands that answer back as if Claude had replied.
 * Inside the Claude artifact viewer the page cannot call other AI services: the sandbox blocks other web requests.
 * Local mode: when the page is served by the local preview (no artifact connection), the viewer may paste their own
 * Anthropic and OpenAI API keys. They are kept only in this browser's localStorage, never in code, the URL or the repo,
 * and calls are billed to those API accounts. Order: Claude (key) -> ChatGPT (key) when Claude hits a limit -> paste.
 * Depends on index.html globals ($, esc). */
"use strict";
const LLM = {limitedUntil: 0, gptLimitedUntil: 0, last: "claude", pasted: 0};
const LLM_LOCAL = typeof claude === "undefined"; // true when not running inside the Claude artifact viewer
const LLM_KEYS = {anthropic: "llm-key-anthropic", openai: "llm-key-openai", claudeModel: "llm-model-claude", gptModel: "llm-model-openai"};
const LLM_DEFAULT_MODEL = {claude: "claude-opus-5-5", gpt: "gpt-6.2-astra"};
function llmGet(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
function llmPut(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} }
const llmErr = (code, message, status) => ({code, message, status});
// Map an HTTP failure from either API to the page's error codes. Limits, spend caps, billing and overload fall back.
function llmHttpError(provider, status, body) {
  const e = (body && body.error) || {}, type = e.type || "", code = e.code || "", msg = e.message || ("HTTP " + status);
  const name = provider === "openai" ? "ChatGPT" : "Claude";
  if (status === 401 || status === 403) return llmErr("auth", name + " rejected the API key: " + msg, status);
  if (status === 402 || type === "billing_error" || code === "insufficient_quota") return llmErr("quota_exceeded", name + " API credit or quota is used up: " + msg, status);
  if (status === 429 || type === "rate_limit_error") return llmErr("rate_limited", name + " API limit reached: " + msg, status);
  if (status === 529 || type === "overloaded_error" || status >= 500) return llmErr("unavailable", name + " API is unavailable right now: " + msg, status);
  return llmErr("api_error", name + " API error: " + msg, status);
}
function llmSplit(prompt) {
  if (typeof prompt === "string") return {system: "", messages: [{role: "user", content: prompt}]};
  const sys = prompt.filter(m => m.role === "system").map(m => m.content).join("\n\n");
  const messages = prompt.filter(m => m.role !== "system").map(m => ({role: m.role === "assistant" ? "assistant" : "user", content: String(m.content)}));
  return {system: sys, messages: messages.length ? messages : [{role: "user", content: ""}]};
}
async function llmPost(provider, url, headers, body, signal) {
  let r;
  try { r = await fetch(url, {method: "POST", headers, body: JSON.stringify(body), signal}); }
  catch (e) { if (e && e.name === "AbortError") throw {code: "aborted", name: "AbortError"}; throw llmErr("unavailable", (provider === "openai" ? "ChatGPT" : "Claude") + " API could not be reached: " + (e && e.message || e)); }
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok) throw llmHttpError(provider, r.status, j);
  return j || {};
}
// A sampler with the same shape as the artifact's: call it for {text, truncated}, or .json() for a parsed object.
function llmSampler(call) {
  const ask = async (prompt, opts = {}) => { const r = await call(prompt, opts); if (opts.onText) { try { opts.onText({text: r.text}); } catch (e) {} } return r; };
  ask.json = async (prompt, opts = {}) => {
    const r = await call(prompt, opts);
    try { return llmExtractJson(r.text); } catch (e) { throw llmErr("invalid_json", r.truncated ? "the answer was cut off before the JSON ended" : "the answer isn't valid JSON"); }
  };
  ask.limits = async () => ({inputBytes: 262144});
  return ask;
}
function llmClaudeApi(key, model) {
  return llmSampler(async (prompt, opts) => {
    const {system, messages} = llmSplit(prompt);
    const body = {model: model || LLM_DEFAULT_MODEL.claude, max_tokens: 16000, messages,
      output_config: {effort: opts.modelTier === "complex" ? "high" : "medium"}};
    if (system) body.system = system;
    const j = await llmPost("anthropic", "https://api.anthropic.com/v1/messages", {
      "content-type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21",
      "anthropic-dangerous-direct-browser-access": "true"}, body, opts.signal);
    if (j.stop_reason === "refusal") throw llmErr("refused", "Claude declined this request");
    const text = (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    return {text, truncated: j.stop_reason === "max_tokens"};
  });
}
function llmOpenAiApi(key, model) {
  return llmSampler(async (prompt, opts) => {
    const {system, messages} = llmSplit(prompt);
    const body = {model: model || LLM_DEFAULT_MODEL.gpt, input: messages, max_output_tokens: 16000};
    if (system) body.instructions = system;
    const j = await llmPost("openai", "https://api.openai.com/v1/responses", {
      "content-type": "application/json", "authorization": "Bearer " + key}, body, opts.signal);
    const text = typeof j.output_text === "string" ? j.output_text
      : (j.output || []).flatMap(o => o.content || []).filter(c => c.type === "output_text").map(c => c.text).join("");
    if (!text && (j.output || []).some(o => (o.content || []).some(c => c.type === "refusal"))) throw llmErr("refused", "ChatGPT declined this request");
    return {text, truncated: j.status === "incomplete"};
  });
}
function llmKeyed() {
  if (!LLM_LOCAL) return {claude: null, gpt: null};
  const ak = llmGet(LLM_KEYS.anthropic), ok = llmGet(LLM_KEYS.openai);
  return {claude: ak ? llmClaudeApi(ak, llmGet(LLM_KEYS.claudeModel)) : null, gpt: ok ? llmOpenAiApi(ok, llmGet(LLM_KEYS.gptModel)) : null};
}
function llmMode() { try { return localStorage.getItem("llm-mode") || "auto"; } catch (e) { return "auto"; } }
function llmSetMode(v) { try { localStorage.setItem("llm-mode", v); } catch (e) {} llmBadge(); }
function llmBadge() {
  const el = $("#llm-mode"); if (el) el.value = llmMode();
  const n = $("#llm-note"); if (!n) return;
  const k = llmKeyed();
  n.textContent = llmMode() === "manual" ? "Answers come from the assistant you paste them from, not Claude."
    : llmMode() === "openai" ? (k.gpt ? "Answers come from ChatGPT through your OpenAI key, not Claude." : "Add an OpenAI key below first; until then each step asks you to paste an answer.")
    : Date.now() < LLM.limitedUntil ? (k.gpt && Date.now() >= LLM.gptLimitedUntil ? "Claude is at its limit right now; answers come from ChatGPT through your OpenAI key." : "Claude is rate-limited right now; requests will ask you to paste an answer from another assistant.")
    : LLM_LOCAL && !k.claude && !k.gpt && llmMode() === "auto" ? "Local copy: add an API key below, or each step asks you to paste an answer." : "";
}
function llmExtractJson(t) {
  let s = String(t || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(s); } catch (e) {}
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) {} }
  throw {code: "invalid_json", message: "the pasted answer isn't valid JSON"};
}
// The control the person last used, so focus can go back to it when a dialog closes. It is often disabled while it works.
let llmLauncher = null;
if (typeof document !== "undefined") document.addEventListener("click", e => { const b = e.target.closest?.("button,a[href],summary,[role=button]"); if (b && !b.closest(".llm-wrap")) llmLauncher = b; }, true);
function llmReturnFocus(el) {
  if (el && !el.isConnected && el.id) el = document.getElementById(el.id);
  if (!el || !el.isConnected) return;
  const lost = () => !document.activeElement || document.activeElement === document.body || document.activeElement === el;
  if (!el.disabled) { if (lost()) el.focus({preventScroll: true}); return; }
  // still working: wait until it can take focus, unless the person has moved on by then
  const watch = new MutationObserver(() => { if (el.disabled) return; watch.disconnect(); if (el.isConnected && lost()) el.focus({preventScroll: true}); });
  watch.observe(el, {attributes: true, attributeFilter: ["disabled"]});
}
function llmModal(prompt, wantJson, reason, signal) {
  return new Promise((resolve, reject) => {
    const wrap = document.createElement("div");
    wrap.className = "llm-wrap";
    wrap.innerHTML = `<div class="llm-box card" role="dialog" aria-modal="true" aria-labelledby="llm-h">
      <h3 id="llm-h">Ask ChatGPT for this step</h3>
      <p class="note">${esc(reason)} Copy the prompt below, which holds Pip's full instructions, facts and rules for this step, into a new ChatGPT chat (or any assistant), then paste its whole answer here.${wantJson ? " This step needs the answer as JSON: if the assistant adds text around it, that's fine; the page picks out the JSON." : ""}</p>
      <div class="coach-bar"><button type="button" class="go sm" data-c>Copy for ChatGPT</button><a class="lnk" href="https://chatgpt.com/" target="_blank" rel="noopener">Open ChatGPT</a><span class="src">${Math.round(prompt.length / 1000)}k characters</span><span class="src" role="status" data-cs></span></div>
      <textarea class="llm-p" readonly aria-label="Prompt to copy"></textarea>
      <label>Paste the answer<textarea class="llm-a" placeholder="Paste the other assistant's full answer"></textarea></label>
      <p class="miss" id="llm-err" role="alert" data-err></p>
      <div class="coach-bar"><button type="button" class="go sm" data-ok>Use this answer</button><button type="button" class="lnk" data-x>Cancel</button></div></div>`;
    const active = document.activeElement, launcher = active && active !== document.body && !active.closest(".llm-wrap") ? active : llmLauncher;
    document.body.appendChild(wrap);
    const P = wrap.querySelector(".llm-p"), A = wrap.querySelector(".llm-a"), err = wrap.querySelector("[data-err]");
    // everything behind the dialog is out of reach while it is open, for screen readers as well
    const behind = [...document.body.children].filter(x => x !== wrap && !x.matches("script,style,link,[inert]"));
    behind.forEach(x => x.setAttribute("inert", ""));
    P.value = prompt; A.focus();
    const fail = t => { err.textContent = t; A.setAttribute("aria-invalid", "true"); A.setAttribute("aria-describedby", "llm-err"); A.focus(); };
    A.addEventListener("input", () => { err.textContent = ""; A.removeAttribute("aria-invalid"); });
    const done = () => { behind.forEach(x => x.removeAttribute("inert")); wrap.remove(); llmReturnFocus(launcher); signal && signal.removeEventListener("abort", onAbort); };
    const onAbort = () => { done(); reject({code: "aborted", name: "AbortError"}); };
    if (signal?.aborted) return onAbort();
    signal && signal.addEventListener("abort", onAbort);
    wrap.querySelector("[data-c]").addEventListener("click", () => {
      const cs = wrap.querySelector("[data-cs]");
      const manual = () => { if (!wrap.isConnected) return; P.focus(); P.select(); P.setSelectionRange(0, P.value.length);
        let ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
        cs.textContent = ok ? "Copied." : "The prompt is selected: press Ctrl+C (Cmd+C) to copy it."; };
      try { navigator.clipboard.writeText(prompt).then(() => cs.textContent = "Copied.").catch(manual); } catch (e) { manual(); }
    });
    wrap.querySelector("[data-x]").addEventListener("click", () => { done(); reject({code: "cancelled", message: "cancelled"}); });
    wrap.querySelector("[data-ok]").addEventListener("click", () => {
      const t = A.value.trim(); if (!t) { fail("Paste the answer first."); return; }
      if (wantJson) { try { const j = llmExtractJson(t); LLM.last = "pasted"; LLM.pasted++; done(); resolve(j); } catch (e) { fail("That answer doesn't contain valid JSON. Ask the assistant to reply with only the JSON object, then paste again."); } return; }
      LLM.last = "pasted"; LLM.pasted++; done(); resolve({text: t, truncated: false});
    });
    wrap.addEventListener("keydown", e => {
      if (e.key === "Escape") { done(); reject({code: "cancelled", message: "cancelled"}); }
      if (e.key !== "Tab") return;
      const stops = [...wrap.querySelectorAll("button,a[href],textarea")].filter(x => !x.disabled), first = stops[0], last = stops.at(-1);
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    });
    // Clicking the dialog's background would drop focus onto the page behind it.
    wrap.addEventListener("mousedown", e => { if (!e.target.closest("button,a,textarea,label")) e.preventDefault(); });
  });
}
async function askFor() {
  let real = null;
  const keyed = llmKeyed();
  if (!LLM_LOCAL) { try { real = await claude.use("sample"); } catch (e) { real = null; } }
  else real = keyed.claude;
  const gpt = keyed.gpt, mode = llmMode();
  const why = () => mode === "manual" ? "You chose to use another assistant." : !real && !gpt ? (LLM_LOCAL ? "No API key is saved in this local copy." : "Claude isn't available in this view.")
    : "Claude's usage limit has been reached for now" + (gpt ? ", and so has ChatGPT's." : ".");
  const fallback = e => e && (e.code === "rate_limited" || e.code === "not_granted" || e.code === "unavailable" || e.code === "quota_exceeded" || /limit/i.test(e.message || ""));
  const viaGpt = async (prompt, opts, wantJson, text) => {
    try { const r = wantJson ? await gpt.json(prompt, opts) : await gpt(prompt, opts); LLM.last = "chatgpt"; llmBadge(); return r; }
    catch (e) {
      if (!fallback(e)) throw e;
      LLM.gptLimitedUntil = Date.now() + 10 * 60 * 1000; llmBadge();
      return llmModal(text, wantJson, why(), opts && opts.signal);
    }
  };
  const run = async (prompt, opts, wantJson) => {
    const text = typeof prompt === "string" ? prompt : prompt.map(m => m.content).join("\n\n");
    if(text.includes("PIP BENCHMARK MODE:")) return llmModal(text,wantJson,"Rules-only benchmark: use a fresh assistant session and paste only this prompt, not the transcript, prior analysis or outcome.",opts&&opts.signal);
    if (mode === "manual") return llmModal(text, wantJson, why(), opts && opts.signal);
    const gptReady = gpt && Date.now() >= LLM.gptLimitedUntil;
    if (mode === "openai") return gptReady ? viaGpt(prompt, opts, wantJson, text) : llmModal(text, wantJson, gpt ? "ChatGPT's limit has been reached for now." : "No OpenAI key is saved.", opts && opts.signal);
    if (!real || Date.now() < LLM.limitedUntil) return gptReady ? viaGpt(prompt, opts, wantJson, text) : llmModal(text, wantJson, why(), opts && opts.signal);
    try { const r = wantJson ? await real.json(prompt, opts) : await real(prompt, opts); LLM.last = "claude"; return r; }
    catch (e) {
      if (!fallback(e)) throw e;
      LLM.limitedUntil = Date.now() + 10 * 60 * 1000; llmBadge();
      return gptReady ? viaGpt(prompt, opts, wantJson, text) : llmModal(text, wantJson, why(), opts && opts.signal);
    }
  };
  const ask = (prompt, opts = {}) => run(prompt, opts, false);
  ask.json = (prompt, opts = {}) => run(prompt, opts, true);
  ask.limits = async () => (real && real.limits ? real.limits() : {inputBytes: 262144});
  return ask;
}
const llmSourceNote = () => LLM.last === "pasted" ? "Answer pasted from another assistant, not written by Claude."
  : LLM.last === "chatgpt" ? "Answer written by ChatGPT through your OpenAI key, not by Claude." : "";
function llmKeysInit() {
  const box = $("#llm-keys"); if (!box) return;
  box.hidden = !LLM_LOCAL; if (!LLM_LOCAL) return;
  const opt = $("#llm-mode") && $("#llm-mode").querySelector('option[value="openai"]'); if (opt) opt.hidden = false;
  const f = {anthropic: $("#llm-k-anthropic"), openai: $("#llm-k-openai"), claudeModel: $("#llm-m-claude"), gptModel: $("#llm-m-openai")}, st = $("#llm-k-status");
  const show = () => {
    const a = !!llmGet(LLM_KEYS.anthropic), o = !!llmGet(LLM_KEYS.openai);
    f.anthropic.value = ""; f.openai.value = "";
    f.anthropic.placeholder = a ? "Saved (hidden). Paste a new key to replace it." : "sk-ant-...";
    f.openai.placeholder = o ? "Saved (hidden). Paste a new key to replace it." : "sk-...";
    f.claudeModel.value = llmGet(LLM_KEYS.claudeModel); f.gptModel.value = llmGet(LLM_KEYS.gptModel);
    $("#llm-k-sum").textContent = a && o ? "Claude and ChatGPT keys saved" : a ? "Claude key saved" : o ? "ChatGPT key saved" : "no keys saved";
    llmBadge();
  };
  $("#llm-k-save").addEventListener("click", () => {
    for (const k of ["anthropic", "openai"]) { const v = f[k].value.trim(); if (v) llmPut(LLM_KEYS[k], v); }
    for (const k of ["claudeModel", "gptModel"]) llmPut(LLM_KEYS[k], f[k].value.trim());
    LLM.limitedUntil = 0; LLM.gptLimitedUntil = 0; show(); st.textContent = "Saved in this browser only.";
  });
  $("#llm-k-forget").addEventListener("click", () => { for (const k of Object.values(LLM_KEYS)) llmPut(k, ""); show(); st.textContent = "Keys removed from this browser."; });
  show(); box.open = !llmGet(LLM_KEYS.anthropic) && !llmGet(LLM_KEYS.openai);
}
function initLlm() { const el = $("#llm-mode"); if (el) el.addEventListener("change", () => llmSetMode(el.value)); llmKeysInit(); llmBadge(); }
if (typeof module !== "undefined") module.exports = {LLM, LLM_KEYS, LLM_DEFAULT_MODEL, llmHttpError, llmSplit, llmClaudeApi, llmOpenAiApi, llmKeyed, askFor, llmSourceNote, llmExtractJson};
