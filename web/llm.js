/* One way to ask for an AI answer, with a manual fallback.
 * askFor() returns something shaped like the page's Claude connection (call it, or .json(), or .limits()).
 * It uses Claude when it can. If Claude isn't available here, is rate-limited, or the viewer chose
 * "another assistant", it shows the exact prompt with a copy button and a box to paste the other
 * assistant's answer (ChatGPT or any other), then hands that answer back as if Claude had replied.
 * The page cannot call other AI services itself: the artifact sandbox blocks other web requests, and an API key
 * in a shared page would be exposed. Depends on index.html globals ($, esc). */
"use strict";
const LLM = {limitedUntil: 0, last: "claude", pasted: 0};
function llmMode() { try { return localStorage.getItem("llm-mode") || "auto"; } catch (e) { return "auto"; } }
function llmSetMode(v) { try { localStorage.setItem("llm-mode", v); } catch (e) {} llmBadge(); }
function llmBadge() {
  const el = $("#llm-mode"); if (el) el.value = llmMode();
  const n = $("#llm-note"); if (!n) return;
  n.textContent = llmMode() === "manual" ? "Answers come from the assistant you paste them from, not Claude."
    : Date.now() < LLM.limitedUntil ? "Claude is rate-limited right now; requests will ask you to paste an answer from another assistant." : "";
}
function llmExtractJson(t) {
  let s = String(t || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(s); } catch (e) {}
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) {} }
  throw {code: "invalid_json", message: "the pasted answer isn't valid JSON"};
}
function llmModal(prompt, wantJson, reason, signal) {
  return new Promise((resolve, reject) => {
    const wrap = document.createElement("div");
    wrap.className = "llm-wrap";
    wrap.innerHTML = `<div class="llm-box card" role="dialog" aria-modal="true" aria-labelledby="llm-h">
      <h3 id="llm-h">Use another assistant for this step</h3>
      <p class="note">${esc(reason)} Copy the prompt below into ChatGPT (or any assistant), then paste its whole answer here.${wantJson ? " This step needs the answer as JSON: if the assistant adds text around it, that's fine; the page picks out the JSON." : ""}</p>
      <div class="coach-bar"><button type="button" class="go sm" data-c>Copy prompt</button><span class="src">${Math.round(prompt.length / 1000)}k characters</span><span class="src" data-cs></span></div>
      <textarea class="llm-p" readonly aria-label="Prompt to copy"></textarea>
      <label>Paste the answer<textarea class="llm-a" placeholder="Paste the other assistant's full answer"></textarea></label>
      <p class="miss" data-err hidden></p>
      <div class="coach-bar"><button type="button" class="go sm" data-ok>Use this answer</button><button type="button" class="lnk" data-x>Cancel</button></div></div>`;
    document.body.appendChild(wrap);
    const P = wrap.querySelector(".llm-p"), A = wrap.querySelector(".llm-a"), err = wrap.querySelector("[data-err]");
    P.value = prompt; A.focus();
    const done = () => { wrap.remove(); signal && signal.removeEventListener("abort", onAbort); };
    const onAbort = () => { done(); reject({code: "aborted", name: "AbortError"}); };
    signal && signal.addEventListener("abort", onAbort);
    wrap.querySelector("[data-c]").addEventListener("click", () => {
      const cs = wrap.querySelector("[data-cs]");
      navigator.clipboard.writeText(prompt).then(() => cs.textContent = "Copied.").catch(() => { P.focus(); P.select(); cs.textContent = "Press Ctrl+C (Cmd+C) to copy the selected prompt."; });
    });
    wrap.querySelector("[data-x]").addEventListener("click", () => { done(); reject({code: "cancelled", message: "cancelled"}); });
    wrap.querySelector("[data-ok]").addEventListener("click", () => {
      const t = A.value.trim(); if (!t) { err.hidden = false; err.textContent = "Paste the answer first."; return; }
      if (wantJson) { try { const j = llmExtractJson(t); LLM.last = "pasted"; LLM.pasted++; done(); resolve(j); } catch (e) { err.hidden = false; err.textContent = "That answer doesn't contain valid JSON. Ask the assistant to reply with only the JSON object, then paste again."; } return; }
      LLM.last = "pasted"; LLM.pasted++; done(); resolve({text: t, truncated: false});
    });
    wrap.addEventListener("keydown", e => { if (e.key === "Escape") { done(); reject({code: "cancelled", message: "cancelled"}); } });
  });
}
async function askFor() {
  let real = null;
  try { real = await claude.use("sample"); } catch (e) { real = null; }
  const why = () => llmMode() === "manual" ? "You chose to use another assistant." : !real ? "Claude isn't available in this view." : "Claude's usage limit has been reached for now.";
  const useManual = () => llmMode() === "manual" || !real || Date.now() < LLM.limitedUntil;
  const fallback = e => e && (e.code === "rate_limited" || e.code === "not_granted" || e.code === "unavailable" || e.code === "quota_exceeded" || /limit/i.test(e.message || ""));
  const run = async (prompt, opts, wantJson) => {
    const text = typeof prompt === "string" ? prompt : prompt.map(m => m.content).join("\n\n");
    if(text.includes("PIP BENCHMARK MODE:")) return llmModal(text,wantJson,"Rules-only benchmark: use a fresh assistant session and paste only this prompt, not the transcript, prior analysis or outcome.",opts&&opts.signal);
    if (useManual()) return llmModal(text, wantJson, why(), opts && opts.signal);
    try { const r = wantJson ? await real.json(prompt, opts) : await real(prompt, opts); LLM.last = "claude"; return r; }
    catch (e) {
      if (!fallback(e)) throw e;
      LLM.limitedUntil = Date.now() + 10 * 60 * 1000; llmBadge();
      return llmModal(text, wantJson, why(), opts && opts.signal);
    }
  };
  const ask = (prompt, opts = {}) => run(prompt, opts, false);
  ask.json = (prompt, opts = {}) => run(prompt, opts, true);
  ask.limits = async () => (real && real.limits ? real.limits() : {inputBytes: 262144});
  return ask;
}
const llmSourceNote = () => LLM.last === "pasted" ? "Answer pasted from another assistant, not written by Claude." : "";
function initLlm() { const el = $("#llm-mode"); if (el) el.addEventListener("change", () => llmSetMode(el.value)); llmBadge(); }
