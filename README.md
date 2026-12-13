# MyLab · 零基础个人小站（阶段 1 毛坯版）

这是一个**零构建、零服务器成本**的纯前端个人网站起步模板，后续可以直接往上加博客、独立域名和 WebRTC 屏幕共享模块。

## 目录结构

- `index.html`：页面结构（改站名、签名直接改这里）
- `style.css`：样式与深浅色主题变量（改 `--accent` 就能换整站主色调）
- `app.js`：图片压缩、番茄钟、本地草稿板、随笔文章列表逻辑

## 怎么自定义成你自己的站

1. 打开 `index.html`，搜索 `MyLab` 和 `慢慢搭建的个人空间`，改成你自己的网名和简介。
2. 打开 `app.js`，拉到底部的 `ARTICLES` 数组，就能增删改你自己的随笔文章。

## 怎么免费发布到公网（GitHub Pages）

1. 登录 GitHub，新建一个公开仓库（推荐直接命名为 `你的GitHub用户名.github.io`）。
2. 把本文件夹里的 `index.html`、`style.css`、`app.js` 上传到仓库根目录。
3. 打开仓库的 `Settings -> Pages`，把 Branch 选为 `main` 和 `/ (root)` 点保存。
4. 等 1 分钟左右，直接访问 `https://你的GitHub用户名.github.io/` 就能在公网打开了。
