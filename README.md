# 随笔 · 极简博客

一个为 Obsidian 写作者设计的静态博客：**没有后台、没有数据库，整个博客就是一个文件夹**。往 `posts/` 里放 Markdown 文件，push 到 GitHub，几十秒后文章自动上线。

设计语言取自稿纸：宣纸白 / 墨色 / 稿纸绿，自动适配深色模式，首页是一本书的"目录页"。

---

## 目录结构

```
blog/
├── posts/                 ← 你的随笔（.md 文件）都放这里
│   └── assets/            ← 文章里用到的图片放这里
├── config.json            ← 站点信息（标题、作者等）
├── style.css              ← 样式（想改颜色就改文件顶部的色板）
├── build.js               ← 生成器（一般不用动）
└── .github/workflows/     ← 自动部署配置（不用动）
```

---

## 首次部署（约 5 分钟，只做一次）

1. **建仓库**：在 GitHub 上新建一个仓库，比如叫 `blog`（Public）。

2. **推送代码**：在本文件夹里执行

   ```bash
   git init
   git add .
   git commit -m "初始化博客"
   git branch -M main
   git remote add origin https://github.com/你的用户名/blog.git
   git push -u origin main
   ```

3. **开启 Pages**：打开仓库页面 → **Settings** → **Pages** → 把 **Source** 选为 **GitHub Actions**。

4. 回到仓库的 **Actions** 标签页，等绿色对勾出现（约 1 分钟）。你的博客地址是：
   `https://你的用户名.github.io/blog/`

5. **最后一步**：把这个地址填进 `config.json` 的 `url` 字段（RSS 订阅需要用到），顺手把标题、作者也改成你自己的，再 push 一次。

---

## 日常发布：三种姿势，选一种

### 姿势 A · 最顺手（推荐）：Obsidian 里一键发布

让 Obsidian 直接"住"在这个仓库里：

1. 在 Obsidian 中把**本文件夹作为库（Vault）打开**，或者把 `posts/` 加入你现有库的文件夹中（用软链接或直接迁移）。
2. 安装社区插件 **Obsidian Git**。
3. 写完一篇随笔，`Ctrl/Cmd + P` → 输入 `commit` → 选择 **Commit-and-sync**。

到此为止，"发布"这个动作 = 在 Obsidian 里按一次快捷键。Obsidian Git 还支持定时自动提交，可以做到**存盘即发布**。

### 姿势 B · 最朴素：拖文件 + push

把写好的 `.md` 从你的 Obsidian 库拖进 `posts/`，然后：

```bash
git add . && git commit -m "新随笔" && git push
```

### 姿势 C · 手机应急：GitHub 网页直传

打开仓库 → 进入 `posts/` → **Add file → Upload files**，把 md 文件传上去并 Commit。手机浏览器也能操作。

---

## 文章怎么写

**什么格式都行，越随意越好。** 生成器会自己想办法：

- **标题**：优先读 frontmatter 的 `title`；没有就取正文第一个 `# 一级标题`；再没有就用文件名。
- **日期**：优先读 frontmatter 的 `date`；没有就认文件名前缀（如 `2026-06-30-xxx.md`）；再没有就用文件修改时间。

所以下面两种写法都可以：

```markdown
---
title: 夏至
date: 2026-06-21
tags: [节气, 生活]
---

正文……
```

或者干脆一个叫 `2026-06-30-随手记.md` 的文件，里面只有正文。

**支持的 Obsidian 语法**（会自动转换，无需修改）：

| Obsidian 写法 | 发布后 |
|---|---|
| `![[图片.png]]` | 正常显示图片（图片需放在 `posts/assets/`） |
| `[[某篇笔记\|别名]]` | 显示为纯文本"别名" |
| `==高亮文字==` | 显示为高亮标记 |
| `%%私人注释%%` | 不会被发布 |

代码块自动语法高亮，表格、引用、列表等标准 Markdown 全部支持。

---

## 自定义

**站点信息**（`config.json`）：

| 字段 | 说明 |
|---|---|
| `title` | 站点名，也显示在浏览器标签上 |
| `subtitle` | 刊头下的一句话 |
| `author` | 页脚署名 |
| `mark` | 左上角方框里的字（默认取站名首字） |
| `url` | 部署后的完整地址，供 RSS 使用 |
| `github` | 你的 GitHub 主页（选填，会出现在页脚） |

**配色**：打开 `style.css`，顶部 `:root` 里的几个变量就是全部色板（`--accent` 是那抹稿纸绿），改完 push 即生效。深色模式的色板在 `:root[data-theme="dark"]` 里。

---

## 本地预览（选做）

想在 push 前先看效果：

```bash
npm install        # 只需一次
npm run preview    # 构建并在本地打开
```

---

## 常见问题

- **文章没更新？** 看仓库 Actions 页面，通常是 md 文件的 frontmatter 少了结尾的 `---`。
- **想删掉示例文章**：直接删除 `posts/` 里的三个示例 md 文件即可。
- **绑定自己的域名**：Settings → Pages → Custom domain，按 GitHub 指引配置 DNS 即可，博客本身无需改动。
