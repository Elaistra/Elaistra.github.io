# Elaistar 个人空间

零依赖的浏览器工具箱。图片可在本地压缩、调整宽度并导出为 WebP、JPEG 或 PNG。草稿自动保存到当前浏览器，支持复制和撤销清空。

## 目录结构

- `index.html`：页面结构、品牌标识与首帧无闪白主题初始化
- `style.css`：浅/深双色设计变量与统一的物理动效语言
- `app.js`：图片处理、草稿存储与撤销、主题切换及操作提示
- `favicon.svg`：Elaistar 四芒星矢量图标

## 本地预览

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

打开 http://127.0.0.1:4173/ 即可访问。
