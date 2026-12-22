// The built-in Markdown renderer used when the CDN libraries are unavailable (offline copy).
const assert=require("node:assert/strict"), M=require("../../web/markdown.js");
const h=M.basic("## Plan\nHold *early*, then **strike** with `A:U1`.\n\n- one\n  - inner\n- two\n\n1. first\n2. second\n\n| Unit | Job |\n|---|---|\n| Boyz | screen |\n\n```battlecard\n{\"army\":\"A\"}\n```\nEnd");
assert.match(h,/<h2>Plan<\/h2>/);
assert.match(h,/<p>Hold <em>early<\/em>, then <strong>strike<\/strong> with <code>A:U1<\/code>\.<\/p>/);
assert.match(h,/<ul><li>one<ul><li>inner<\/li><\/ul><\/li><li>two<\/li><\/ul>/);
assert.match(h,/<ol><li>first<\/li><li>second<\/li><\/ol>/);
assert.match(h,/<th>Unit<\/th><th>Job<\/th>/);assert.match(h,/<td>Boyz<\/td><td>screen<\/td>/);
assert.match(h,/<pre><code class="language-battlecard">{&quot;army&quot;:&quot;A&quot;}<\/code><\/pre>/);
assert.match(h,/<p>End<\/p>$/);
// nothing from the answer becomes markup
const evil=M.basic('<img src=x onerror=alert(1)> **<b>x</b>** [a](javascript:alert(1))\n- <script>1</script>');
assert.doesNotMatch(evil,/<img|<script|<b>|<a /);
// stray markers and unclosed blocks end instead of looping
for(const t of ["```","```js\nlet a","|","|a|\n|b|","#","- ","**","a\n#b\n- c\n```",null,undefined,""])assert.equal(typeof M.basic(t),"string");
console.log("Built-in Markdown renderer passed");
