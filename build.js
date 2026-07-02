/* ============================================================
   随笔博客 · 静态生成器
   用法：node build.js
   读取 posts/*.md，生成 dist/ 目录（可直接部署到 GitHub Pages）
   ============================================================ */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const POSTS_DIR = path.join(__dirname, "posts");
const ASSETS_DIR = path.join(POSTS_DIR, "assets");
const DIST_DIR = path.join(__dirname, "dist");

/* ---------- 配置 ---------- */
const config = JSON.parse(
  fs.readFileSync(path.join(__dirname, "config.json"), "utf-8")
);
const SITE = {
  title: config.title || "随笔",
  subtitle: config.subtitle || "",
  author: config.author || "",
  url: (config.url || "").replace(/\/+$/, ""), // RSS 用的完整地址
  github: config.github || "",
  mark: config.mark || (config.title || "随").slice(0, 1), // 角标里的字
};

/* ---------- 小工具 ---------- */
const esc = (s = "") =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
   .replace(/"/g, "&quot;");

const CN_NUM = "〇一二三四五六七八九";
const yearCN = (y) => String(y).split("").map((d) => CN_NUM[+d]).join("");

const pad = (n) => String(n).padStart(2, "0");
const fmtDate = (d) => `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
const fmtDateShort = (d) => `${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;

/** 统计字数：中日韩字符逐字计，拉丁单词按词计 */
function wordCount(text) {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~\-|]/g, " ");
  const cjk = (plain.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) || []).length;
  const latin = (plain.match(/[A-Za-z0-9]+/g) || []).length;
  return cjk + latin;
}

/* ---------- frontmatter 解析（支持常见写法，不依赖 yaml 库） ---------- */
function parseFrontmatter(raw) {
  const m = raw.match(/^\uFEFF?---\s*\n([\s\S]*?)\n---\s*\n?/);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  const lines = m[1].split("\n");
  let listKey = null;
  for (const line of lines) {
    const dash = line.match(/^\s*-\s+(.*)$/);
    if (dash && listKey) {
      meta[listKey].push(dash[1].trim().replace(/^["']|["']$/g, ""));
      continue;
    }
    const kv = line.match(/^([A-Za-z_\u4e00-\u9fff-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    let val = kv[2].trim();
    if (val === "") { meta[key] = []; listKey = key; continue; }
    listKey = null;
    val = val.replace(/^["']|["']$/g, "");
    if (/^\[.*\]$/.test(val)) {
      meta[key] = val.slice(1, -1).split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    } else {
      meta[key] = val;
    }
  }
  return { meta, body: raw.slice(m[0].length) };
}

/* ---------- Obsidian 语法转换（跳过代码块与行内代码） ---------- */
const IMG_EXT = /\.(png|jpe?g|gif|webp|svg|avif)$/i;

function transformObsidian(md) {
  // 先把代码围栏和行内代码保护起来
  const stash = [];
  const protect = (s) =>
    s.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g, (m) => {
      stash.push(m);
      return `\u0000${stash.length - 1}\u0000`;
    });
  const restore = (s) => s.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[+i]);

  let out = protect(md);

  // %% Obsidian 注释 %% —— 不发布
  out = out.replace(/%%[\s\S]*?%%/g, "");

  // ![[图片.png]] 或 ![[图片.png|300]] → 标准图片
  out = out.replace(/!\[\[([^\]|]+?)(?:\|[^\]]*)?\]\]/g, (m, file) => {
    file = file.trim();
    if (IMG_EXT.test(file)) {
      const name = path.basename(file);
      return `![${name.replace(IMG_EXT, "")}](assets/${encodeURI(name)})`;
    }
    return ""; // 嵌入其他笔记：跳过
  });

  // [[笔记|别名]] → 别名；[[笔记]] → 笔记名（纯文本）
  out = out.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2");
  out = out.replace(/\[\[([^\]]+)\]\]/g, "$1");

  // ==高亮== → <mark>
  out = out.replace(/==([^=\n][^=]*?)==/g, "<mark>$1</mark>");

  return restore(out);
}

/* ---------- 读取全部文章 ---------- */
marked.setOptions({ gfm: true, breaks: false });

function loadPosts() {
  if (!fs.existsSync(POSTS_DIR)) return [];
  const files = fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith(".md"));
  const posts = [];
  const usedSlugs = new Set();

  for (const file of files) {
    const full = path.join(POSTS_DIR, file);
    const raw = fs.readFileSync(full, "utf-8");
    const { meta, body: bodyRaw } = parseFrontmatter(raw);
    let body = bodyRaw;

    // 标题：frontmatter > 首个一级标题 > 文件名
    let title = meta.title || "";
    if (!title) {
      const h1 = body.match(/^\s*#\s+(.+?)\s*$/m);
      if (h1) { title = h1[1]; body = body.replace(h1[0], "").trimStart(); }
    }
    const base = file.replace(/\.md$/, "");
    const nameNoDate = base.replace(/^\d{4}-\d{2}-\d{2}[-_ ]*/, "").trim();
    if (!title) title = nameNoDate || base;

    // 日期：frontmatter > 文件名前缀 > 文件修改时间
    let date = null;
    if (meta.date) {
      const d = new Date(String(meta.date).replace(/\//g, "-"));
      if (!isNaN(d)) date = d;
    }
    if (!date) {
      const dm = base.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (dm) date = new Date(+dm[1], +dm[2] - 1, +dm[3]);
    }
    if (!date) date = fs.statSync(full).mtime;

    // 标签
    let tags = meta.tags || [];
    if (typeof tags === "string") tags = tags.split(/[,，]/).map((s) => s.trim()).filter(Boolean);

    // slug
    let slug = (nameNoDate || base).replace(/\s+/g, "-").replace(/[\\/:*?"<>#%|]/g, "");
    if (!slug) slug = base;
    let unique = slug, n = 2;
    while (usedSlugs.has(unique)) unique = `${slug}-${n++}`;
    usedSlugs.add(unique);

    const mdBody = transformObsidian(body).trim();
    let html = marked.parse(mdBody);
    // 文章页在 posts/slug/ 下，修正 assets 相对路径
    html = html.replace(/(src|href)="(?:\.\/)?assets\//g, '$1="../../assets/');

    posts.push({
      file, slug: unique, title, date, tags,
      words: wordCount(mdBody),
      html,
      hasCode: /<pre><code/.test(html),
      excerpt: mdBody.replace(/[#>*`\[\]!()_-]/g, "").replace(/\s+/g, " ").trim().slice(0, 120),
    });
  }
  posts.sort((a, b) => b.date - a.date);
  return posts;
}

/* ============================================================
   模板
   ============================================================ */

const themeScript = `<script>(function(){try{var t=localStorage.getItem("theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.dataset.theme="dark"}catch(e){}})();</script>`;

const toggleScript = `<script>(function(){var b=document.getElementById("theme-toggle");if(!b)return;b.addEventListener("click",function(){var h=document.documentElement,d=h.dataset.theme==="dark";h.dataset.theme=d?"light":"dark";try{localStorage.setItem("theme",h.dataset.theme)}catch(e){}})})();</script>`;

function shell({ root, title, desc, body, hasCode = false }) {
  const hljs = hasCode
    ? `<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/atom-one-dark.min.css">
<script defer src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js" onload="hljs.highlightAll()"></script>`
    : "";
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc || SITE.subtitle)}">
${themeScript}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono&family=Noto+Serif+SC:wght@400;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${root}style.css">
<link rel="alternate" type="application/rss+xml" title="${esc(SITE.title)}" href="${root}rss.xml">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
${hljs}
</head>
<body>
<div class="page">
${body}
<footer class="site-foot">
  <nav class="foot-links">
    <a href="${root}rss.xml">RSS</a>${SITE.github ? `<span class="dot">·</span><a href="${esc(SITE.github)}">GitHub</a>` : ""}
    <span class="dot">·</span>
    <button id="theme-toggle" aria-label="切换深浅色">明暗</button>
  </nav>
  <p class="copyright">© ${new Date().getFullYear()}${SITE.author ? " " + esc(SITE.author) : ""}</p>
</footer>
</div>
${toggleScript}
</body>
</html>`;
}

/* ---------- 首页（目录） ---------- */
function renderIndex(posts) {
  const totalWords = posts.reduce((s, p) => s + p.words, 0);

  const byYear = new Map();
  for (const p of posts) {
    const y = p.date.getFullYear();
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(p);
  }

  const groups = [...byYear.entries()]
    .map(([year, list]) => `
  <section class="year-group">
    <h2 class="year">${yearCN(year)}</h2>
    <ol class="entries">
${list.map((p) => `      <li class="entry">
        <a href="posts/${encodeURIComponent(p.slug)}/">
          <span class="entry-title">${esc(p.title)}</span>
          <span class="leader" aria-hidden="true"></span>
          <time datetime="${p.date.toISOString().slice(0, 10)}">${fmtDateShort(p.date)}</time>
        </a>
      </li>`).join("\n")}
    </ol>
  </section>`).join("\n");

  const body = `
<header class="masthead reveal">
  <div class="mark" aria-hidden="true">${esc(SITE.mark)}</div>
  <h1 class="site-title">${esc(SITE.title)}</h1>
  ${SITE.subtitle ? `<p class="site-subtitle">${esc(SITE.subtitle)}</p>` : ""}
  <p class="tally">共 ${posts.length} 篇&ensp;·&ensp;${totalWords.toLocaleString("zh-CN")} 字</p>
</header>
<main class="toc reveal-late">
${groups || '<p class="empty">还没有文章。往 posts/ 里放一篇 Markdown 吧。</p>'}
</main>`;

  return shell({ root: "", title: SITE.title, desc: SITE.subtitle, body });
}

/* ---------- 文章页 ---------- */
function renderPost(p, prev, next) {
  const tags = p.tags.length
    ? `<span class="tags">${p.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join(" ")}</span>`
    : "";
  const nav = (prev || next)
    ? `<nav class="post-nav">
  ${next ? `<a class="nav-next" href="../${encodeURIComponent(next.slug)}/"><span class="nav-label">← 较新</span><span class="nav-title">${esc(next.title)}</span></a>` : "<span></span>"}
  ${prev ? `<a class="nav-prev" href="../${encodeURIComponent(prev.slug)}/"><span class="nav-label">较旧 →</span><span class="nav-title">${esc(prev.title)}</span></a>` : "<span></span>"}
</nav>` : "";

  const body = `
<header class="post-head reveal">
  <a class="back" href="../../">← ${esc(SITE.title)}</a>
  <h1 class="post-title">${esc(p.title)}</h1>
  <p class="post-meta">
    <time datetime="${p.date.toISOString().slice(0, 10)}">${fmtDate(p.date)}</time>
    <span class="dot">·</span><span class="words">${p.words} 字</span>
    ${tags}
  </p>
</header>
<main class="post-body reveal-late">
${p.html}
</main>
<div class="end-mark" aria-hidden="true">· · ·</div>
${nav}`;

  return shell({
    root: "../../",
    title: `${p.title} · ${SITE.title}`,
    desc: p.excerpt,
    body,
    hasCode: p.hasCode,
  });
}

/* ---------- RSS ---------- */
function renderRSS(posts) {
  const items = posts.slice(0, 20).map((p) => {
    const link = SITE.url ? `${SITE.url}/posts/${encodeURIComponent(p.slug)}/` : `posts/${encodeURIComponent(p.slug)}/`;
    return `  <item>
    <title>${esc(p.title)}</title>
    <link>${esc(link)}</link>
    <guid isPermaLink="${SITE.url ? "true" : "false"}">${esc(link)}</guid>
    <pubDate>${p.date.toUTCString()}</pubDate>
    <description><![CDATA[${p.html.replace(/]]>/g, "]]&gt;")}]]></description>
  </item>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>${esc(SITE.title)}</title>
  <link>${esc(SITE.url || "/")}</link>
  <description>${esc(SITE.subtitle)}</description>
  <language>zh-cn</language>
  <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
</channel>
</rss>`;
}

/* ---------- favicon（稿纸角标） ---------- */
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect x="6" y="6" width="52" height="52" fill="none" stroke="#3D7A5F" stroke-width="5"/>
<text x="32" y="45" font-size="36" text-anchor="middle" fill="#3D7A5F" font-family="'Noto Serif SC','Songti SC',serif" font-weight="600">${esc(SITE.mark)}</text>
</svg>`;

/* ============================================================
   构建
   ============================================================ */
fs.rmSync(DIST_DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST_DIR, "posts"), { recursive: true });

const posts = loadPosts();

fs.writeFileSync(path.join(DIST_DIR, "index.html"), renderIndex(posts));

posts.forEach((p, i) => {
  const dir = path.join(DIST_DIR, "posts", p.slug);
  fs.mkdirSync(dir, { recursive: true });
  // prev = 更旧的一篇，next = 更新的一篇
  fs.writeFileSync(path.join(dir, "index.html"), renderPost(p, posts[i + 1], posts[i - 1]));
});

fs.writeFileSync(path.join(DIST_DIR, "rss.xml"), renderRSS(posts));
fs.writeFileSync(path.join(DIST_DIR, "favicon.svg"), favicon);
fs.copyFileSync(path.join(__dirname, "style.css"), path.join(DIST_DIR, "style.css"));

if (fs.existsSync(ASSETS_DIR)) {
  fs.cpSync(ASSETS_DIR, path.join(DIST_DIR, "assets"), { recursive: true });
}

// 404 页
fs.writeFileSync(
  path.join(DIST_DIR, "404.html"),
  shell({
    root: "/",
    title: `页面不存在 · ${SITE.title}`,
    body: `<main class="notfound reveal"><p class="nf-code">404</p><p>这一页还没有写。</p><p><a href="/">← 回到目录</a></p></main>`,
  })
);

console.log(`✓ 构建完成：${posts.length} 篇文章 → dist/`);
posts.forEach((p) => console.log(`  · ${fmtDate(p.date)}  ${p.title}（${p.words} 字）`));
