// Accessibility pass (2026-12-16): theme colours used for text meet WCAG AA
// contrast (4.5:1) on the page background and panels in light and dark mode,
// and the shared CSS keeps visible focus, 24px targets and reduced motion.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "../../web/index.html"), "utf8");

function vars(block) {
  const out = {};
  for (const m of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}
const light = vars(html.match(/:root\{([^}]*)\}/)[1]);
const dark = vars(html.match(/:root\[data-theme="dark"\]\{([^}]*)\}/)[1]);
const darkAuto = vars(html.match(/prefers-color-scheme:dark\)\{:root:not\(\[data-theme="light"\]\)\{([^}]*)\}/)[1]);

function lum(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const TEXT = ["ink", "muted", "brass", "a", "b", "good", "warn", "tag-data", "tag-mission"];

for (const [name, theme] of [["light", light], ["dark", dark], ["dark (system)", darkAuto]]) {
  test(`${name} theme text colours reach 4.5:1 on bg and panel`, () => {
    for (const v of TEXT) for (const bg of ["bg", "panel"]) {
      assert.ok(theme[v] && theme[bg], `${name} defines --${v} and --${bg}`);
      const r = ratio(theme[v], theme[bg]);
      assert.ok(r >= 4.5, `${name} --${v} ${theme[v]} on --${bg} ${theme[bg]} is ${r.toFixed(2)}`);
    }
  });
}

test("both dark blocks agree", () => assert.deepEqual(dark, darkAuto));

test("tags and answer levels use theme colours, not fixed light-mode ones", () => {
  const rules = html.match(/\.gtag\.t-rule\{[^\n]*/)[0] + html.match(/\.anslvl\{[^\n]*/)[0];
  assert.doesNotMatch(rules, /color:#/);
});

test("shared CSS keeps focus outlines, 24px targets and reduced motion", () => {
  assert.match(html, /a:focus-visible,summary:focus-visible,textarea:focus-visible,\[tabindex\]:focus-visible\{outline:2px/);
  assert.match(html, /button\.lnk,\.pip-tabletop a\.lnk\{display:inline-block;min-height:24px/);
  assert.match(html, /summary\{min-height:24px\}/);
  assert.match(html, /@media \(pointer:coarse\)\{[^\n]*min-height:44px/);
  assert.match(html, /prefers-reduced-motion:reduce\)\{[^\n]*animation:none!important;transition:none!important/);
  for (const f of ["app2.js", "sim.js"]) {
    const src = fs.readFileSync(path.join(__dirname, "../../web", f), "utf8");
    for (const m of src.matchAll(/scrollIntoView\(\{behavior: ([^,}]*)/g)) assert.match(m[1], /prefers-reduced-motion/, f);
  }
});
