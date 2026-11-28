/**
 * The Markdown renderer, and above all what it refuses.
 *
 * A README is written by whoever pushed the repository and is shown, as HTML,
 * to whoever opens it — signed in, with a session. The renderer's whole
 * defence is one ordering: everything is escaped first, and a tag only exists
 * in the output if it was recognised in the escaped text and written again
 * from a list of names and a list of attributes. The second half of this file
 * holds it to that, against input written to get round it.
 *
 * Run with `npm test`. No browser and no DOM: what is checked is the string a
 * browser would be handed, read the way a browser would read it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown, slug } from "../src/markdown.ts";

const ctx = { raw: (p: string) => `/RAW/${p}`, page: (p: string) => `/PAGE/${p}` };
const md = (src: string) => renderMarkdown(src, ctx);

function has(out: string, ...needles: string[]) {
  for (const n of needles) assert.ok(out.includes(n), `expected ${JSON.stringify(n)} in:\n${out}`);
}
function lacks(out: string, ...needles: string[]) {
  for (const n of needles) assert.ok(!out.includes(n), `did not expect ${JSON.stringify(n)} in:\n${out}`);
}

// ---- what it is for --------------------------------------------------------

test("the centred logo every README opens with", () => {
  const out = md(`<p align="center">\n  <img src="./logo.svg" alt="Loom" width="80" />\n</p>\n\n<h1 align="center">Loom</h1>\n`);
  has(out, `<p align="center">`, `<img src="/RAW/./logo.svg" alt="Loom" width="80" loading="lazy">`, `<h1 align="center">Loom</h1>`);
  // Not wrapped in a paragraph of its own, and nothing left as text.
  lacks(out, "&lt;", "<p><p");
});

test("a row of badges, with an ampersand in the address", () => {
  const out = md(`<p align="center">\n<a href="https://x.io/a?b=1&c=2"><img src="https://img.shields.io/v?color=c084fc&label=npm" alt="npm" /></a>\n<a href="./LICENSE">license</a>\n</p>`);
  has(out, `<a href="https://x.io/a?b=1&amp;c=2" rel="noopener noreferrer">`, `color=c084fc&amp;label=npm`, `<a href="/PAGE/./LICENSE"`);
});

test("an attribute its author already encoded is not encoded twice", () => {
  has(md(`<a href="https://x.io/?a=1&amp;b=2">x</a>`), `href="https://x.io/?a=1&amp;b=2"`);
});

test("relative images go to the raw bytes and relative links to the page", () => {
  const out = md("see ![a_b_c](docs/my_img_1.png) and [**bold**](x.md)");
  has(out, `<img src="/RAW/docs/my_img_1.png" alt="a_b_c" loading="lazy">`);
  has(out, `<a href="/PAGE/x.md" rel="noopener noreferrer"><strong>bold</strong></a>`);
});

test("markup that has been produced is out of reach of the rules after it", () => {
  // An underscore in a URL is not emphasis; a number in an alt is not a link.
  const out = renderMarkdown("fixes #4 and ![see #5](a_b_c.png)", { ...ctx, ref: (n) => `/n/${n}` });
  has(out, `<a href="/n/4">#4</a>`, `alt="see #5"`, `src="/RAW/a_b_c.png"`);
  has(md("[![badge](https://b/x.svg)](https://link)"), `<a href="https://link" rel="noopener noreferrer"><img src="https://b/x.svg" alt="badge" loading="lazy"></a>`);
});

test("code is literal, whatever is in it", () => {
  has(md("use `<img>` here"), "<code>&lt;img&gt;</code>");
});

test("a picture that follows the reader's colour scheme", () => {
  const out = md(`<picture>\n<source media="(prefers-color-scheme: dark)" srcset="dark.svg 2x, d2.svg">\n<img src="light.svg" height="40">\n</picture>`);
  has(out, `<source media="(prefers-color-scheme: dark)" srcset="/RAW/dark.svg 2x, /RAW/d2.svg">`, `<img src="/RAW/light.svg" height="40" loading="lazy">`);
});

test("a folded section, with Markdown resuming inside it", () => {
  const out = md(`<details>\n<summary>More</summary>\n\nsome *md* here\n\n</details>\n\nafter`);
  has(out, "<details>", "<summary>More</summary>", "<p>some <em>md</em> here</p>", "</details>", "<p>after</p>");
});

test("comments are for whoever edits the file", () => {
  const out = md(`<!-- toc -->\ntext <!-- inline --> more\n<!--\nmulti\nline\n-->\nend`);
  lacks(out, "toc", "inline", "multi");
  has(out, "text", "more", "end");
});

test("a block of HTML ends a paragraph", () => {
  has(md("text\n<div align=center>\nx\n</div>"), "<p>text</p>", `<div align="center">`);
});

test("heading ids are GitHub's, and unique", () => {
  assert.equal(slug("Hello, <code>World</code>!"), "hello-world");
  const out = md("## Usage\n\n## Usage\n");
  has(out, `id="usage"`, `id="usage-1"`);
});

// ---- the fence that used to hang the page ---------------------------------

test("a fence whose language is not one word of letters", () => {
  // Each of these fell through to the paragraph rule, which refuses to start
  // on a fence and so never advanced. The page did not come back.
  const out = md('```c++\nint x = 1 < 2;\n```\n\n```js title="a"\nlet y;\n```\n\n```objective-c\nz\n```\n\n```\nplain\n```');
  has(out, `<pre><code class="lang-c++">int x = 1 &lt; 2;</code></pre>`, `<pre><code class="lang-js">let y;</code></pre>`, `class="lang-objective-c"`, `<pre><code>plain</code></pre>`);
});

test("every document comes to an end", () => {
  // Lines that look like the start of something and are not.
  for (const src of ["```", "``` a ` b", "#", "#######", "-", "1.", ">", "<", "<p", "|", "| a |", "<!--", "<!-- never closed\nmore"]) {
    assert.equal(typeof md(src), "string");
    assert.equal(typeof md(`${src}\n${src}\n\n${src}`), "string");
  }
});

// ---- what it refuses -------------------------------------------------------

const TAGS = new Set(
  "img a picture source p div center span h1 h2 h3 h4 h5 h6 br hr b strong i em u s del ins code kbd samp sub sup small pre blockquote details summary ul ol li dl dt dd table thead tbody tr th td".split(" "),
);
const ATTRS = new Set(
  "src href alt title width height align srcset media type open start colspan rowspan rel loading id class aria-label".split(" "),
);

/**
 * Read `html` the way a browser's tokenizer does — a tag is `<`, a name, and
 * everything to the next `>` outside quotes — and fail on any element or
 * attribute that is not on the lists above, or any address with a scheme that
 * runs.
 */
function audit(html: string, source: string) {
  let i = 0;
  while ((i = html.indexOf("<", i)) !== -1) {
    const open = /^<\/?([a-zA-Z][^\s/>]*)/.exec(html.slice(i));
    if (!open) {
      i++;
      continue;
    }
    const tag = open[1].toLowerCase();
    assert.ok(TAGS.has(tag), `<${tag}> reached the page from ${JSON.stringify(source)}:\n${html}`);

    let j = i + open[0].length;
    let quote: string | null = null;
    let inside = "";
    for (; j < html.length; j++) {
      const c = html[j];
      if (quote) {
        if (c === quote) quote = null;
      } else if (c === '"' || c === "'") quote = c;
      else if (c === ">") break;
      inside += c;
    }
    const names = inside.replace(/"[^"]*"|'[^']*'/g, '""').match(/[^\s"'=<>/]+(?=\s*=|\s|$)/g) ?? [];
    for (const n of names) {
      assert.ok(ATTRS.has(n.toLowerCase()), `${n}= reached <${tag}> from ${JSON.stringify(source)}:\n${html}`);
    }
    for (const [, url] of inside.matchAll(/(?:src|href|srcset)="([^"]*)"/g)) {
      // Decode once, drop what a browser drops, and look at the scheme.
      const seen = url
        .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/[\t\n\r]/g, "")
        .replace(/^[\u0000- ]+/, "");
      for (const part of seen.split(",")) {
        assert.ok(!/^\s*(javascript|data|vbscript):/i.test(part), `a live ${part} from ${JSON.stringify(source)}:\n${html}`);
      }
    }
    i = j;
  }
}

const HOSTILE = [
  `<script>alert(1)</script>`,
  `<img src=x onerror=alert(1)>`,
  `<img src="x" onerror="alert(1)">`,
  `<img src="javascript:alert(1)">`,
  `<a href="javascript:alert(1)">x</a>`,
  `<a href="JaVaScRiPt:alert(1)">x</a>`,
  `<a href=" javascript:alert(1)">x</a>`,
  // A browser deletes tabs and newlines from a URL before reading its scheme.
  `<a href="java\tscript:alert(1)">x</a>`,
  `<a href="java\nscript:alert(1)">x</a>`,
  `<a href="\u0002javascript:alert(1)">x</a>`,
  `<a href="java&#x73;cript:alert(1)">x</a>`,
  `<a href="javascript&colon;alert(1)">x</a>`,
  `<a href="java&amp;#x73;cript:alert(1)">x</a>`,
  `<a href="data:text/html,<script>alert(1)</script>">x</a>`,
  `<a href="vbscript:x">x</a>`,
  `<a href=javascript:alert(1)>x</a>`,
  `<a href='javascript:alert(1)'>x</a>`,
  "<a href=`javascript:alert(1)`>x</a>",
  `<img src="x" style="position:fixed;inset:0">`,
  `<img src="x" class="panel" id="app">`,
  `<img alt="[x](onerror=alert(1)//)" src=x>`,
  "<img alt=\"`x` onerror=alert(1)\" src=x>",
  `<img alt='" onerror="alert(1)' src=x>`,
  `<img alt="&quot; onerror=&quot;alert(1)" src=x>`,
  `<img src=x alt="a" src="javascript:alert(1)">`,
  `<img src="x"onerror="alert(1)">`,
  `<img/src=x/onerror=alert(1)>`,
  `<img src=x\nonerror=alert(1)>`,
  `<IMG SRC=x ONERROR=alert(1)>`,
  `<iframe src="https://evil"></iframe>`,
  `<object data="x"></object><embed src=x>`,
  `<svg onload=alert(1)><a xlink:href="javascript:alert(1)">x</a></svg>`,
  `<math><mi xlink:href="javascript:alert(1)">x</mi></math>`,
  `<form action="https://evil"><input name=q><button>go</button></form>`,
  `<base href="https://evil/">`,
  `<link rel=stylesheet href="https://evil/x.css"><style>*{display:none}</style>`,
  `<meta http-equiv=refresh content="0;url=https://evil">`,
  `<source srcset="javascript:alert(1) 2x">`,
  `<source srcset="a.png 2x, javascript:alert(1)">`,
  `<source media="x);background:url(javascript:alert(1)" srcset=a.png>`,
  `<a href="x" target="_blank" onclick="alert(1)" onmouseover=alert(1)>x</a>`,
  `<details open ontoggle=alert(1)>x</details>`,
  `<p align="center" onclick=alert(1) style=color:red>x</p>`,
  `<td colspan="2" onmouseover=alert(1) background="javascript:alert(1)">`,
  `![x](javascript:alert(1))`,
  `[x](javascript:alert(1))`,
  // The renderer's own placeholder character, and a placeholder where a URL goes.
  `[x](java\u0001script:alert(1))`,
  "[x](`javascript:alert(1)`)",
  `![a](x"onerror="alert(1))`,
  "<img src=\"x\" alt=\"\u00010\u0001\"> `<script>alert(1)</script>`",
  `<<img src=x onerror=alert(1)>>`,
  `<img src=x <a onmouseover=alert(1)>>`,
  `<a href="x" <img onerror=alert(1) src=x>>`,
  `<!--><img src=x onerror=alert(1)>-->`,
  `<!-- --!><img src=x onerror=alert(1)>`,
];

// Everywhere a document can put inline text.
const PLACES: ((x: string) => string)[] = [
  (x) => x,
  (x) => `text ${x} text`,
  (x) => `- ${x}`,
  (x) => `# ${x}`,
  (x) => `> ${x}`,
  (x) => `<div>\n${x}\n</div>`,
  (x) => `| a |\n|---|\n| ${x} |`,
];

test("nothing a document says is passed through", () => {
  let checked = 0;
  for (const attack of HOSTILE) {
    for (const place of PLACES) {
      const src = place(attack);
      // With a repository to resolve against, and without: a comment preview
      // has no context, and its relative addresses are left as written.
      audit(renderMarkdown(src, ctx), src);
      audit(renderMarkdown(src), src);
      checked += 2;
    }
  }
  assert.equal(checked, HOSTILE.length * PLACES.length * 2);
});

test("an address with a control character in it is not an address", () => {
  for (const url of ["java\tscript:alert(1)", "\u0002javascript:alert(1)", "x\u007fy"]) {
    lacks(md(`<a href="${url}">x</a>`), "href=");
    lacks(md(`<img src="${url}">`), "src=");
  }
  // A newline is one too, wherever lines are kept as lines. In a paragraph
  // they are joined with a space first, and "java script:" is not a scheme to
  // anything -- so there it survives, as a path.
  lacks(md(`<div>\n<a href="java\nscript:alert(1)">x</a>\n</div>`), "href=");
  has(md(`<a href="java\nscript:alert(1)">x</a>`), `href="/PAGE/java script:alert(1)"`);
});
