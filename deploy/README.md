# 广州轻量服务器部署与备案后切换说明

本目录仅保存无敏感信息的服务端配置模板与同步脚本（私钥与公网 IP 仅保存在本机 `~/.ssh/`）。

## 1. 日常更新网站

本地修改完页面后，在仓库根目录执行：

```powershell
.\deploy\sync.ps1
```

## 2. 备案通过后 1 分钟切 HTTPS + 国内信令

待 `ashink.cn` 完成工信部 ICP 备案后：

1. 在阿里云 DNS 解析为 `ashink.cn`（`@` 与 `www`）添加指向服务器公网 IP 的 `A` 记录。
2. 在服务器启用自动 HTTPS 配置（Caddy 会自动申请并续期免费 Let's Encrypt 证书）：
   ```bash
   ssh ashink "cp /etc/caddy/Caddyfile.ashink.ready /etc/caddy/Caddyfile && caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy"
   ```
3. 将 `share/share.js` 顶部的 `SIGNALING_CONFIG` 改为：
   ```js
   const SIGNALING_CONFIG = {
     host: "ashink.cn",
     port: 443,
     path: "/peerjs",
     secure: true
   };
   ```
4. 在页脚按工信部要求补上备案号并重新执行 `.\deploy\sync.ps1`。
