# 万事屋 · 华为云香港部署

生产入口：<https://scuhub.cc.cd>，`www.scuhub.cc.cd` 与 HTTP 请求都会跳回主域名。

服务器公网地址 `@SERVER_PUBLIC_IP@:22`，私网地址 `@SERVER_PRIVATE_IP@`，Debian 12，2 核 / 1GB / 40GB。应用以 `scu24h` 无登录账户运行，只监听 `127.0.0.1:32024`。

## 网络与证书

- Cloudflare 负责公网 DNS 与边缘 HTTPS；SSL/TLS 模式应保持 **Full (strict)**。
- Nginx 443 使用 `/etc/ssl/certs/scuhub-origin.pem` 与 `/etc/ssl/private/scuhub-origin.key`。证书和私钥来自 Cloudflare Origin CA，只保存在服务器，不进入仓库。
- Nginx 只信任 `cloudflare-realip.conf` 中的 Cloudflare 网段，并从 `CF-Connecting-IP` 还原客户端地址。
- HTTP 入口直接返回 308 到 HTTPS；`/admin`、`/api/admin` 及其子路径在 HTTP 层直接返回 404。
- HTTPS 配置由 `nginx-domain.conf.template` 渲染，`X-SCU24H-Release` 使用本次发布编号，不再手工填写版本。

## 构建与打包

需要 Node.js 22。发布前先运行：

```bash
npm run lint
npm run typecheck
npm test
```

构建与便携包：

```bash
NEXT_PUBLIC_SITE_URL=https://scuhub.cc.cd \
NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS=false \
npm run build -- --webpack

node ops/aliyun/package-portable.mjs \
  "$PWD/build/aliyun-deploy/portable-release-YYYYMMDD"
```

包内不包含环境变量或 `node_modules`。把包上传到服务器的新目录 `/opt/scu24h/releases/<YYYYMMDD>-<包哈希前12位>`，在该目录执行：

```bash
npm ci --omit=dev --no-audit --no-fund
```

## 部署目录

服务器 `/opt/scu24h/deploy/` 需要同时放置：

- `ops/huawei/deploy-release.sh`
- `ops/huawei/nginx-domain.conf.template`
- `ops/huawei/cloudflare-realip.conf`
- `ops/aliyun/scu24h.service`
- `ops/aliyun/scu24h-crawler.service`
- `ops/aliyun/scu24h-crawler.timer`
- `ops/aliyun/verify-release.mjs`
- `ops/aliyun/verify-admin-feedback.mjs`

发布由 root 执行：

```bash
bash /opt/scu24h/deploy/deploy-release.sh <发布编号> scuhub.cc.cd
```

脚本会备份已有配置，原子切换 `/opt/scu24h/current`，依次验证本机应用、数据库与页面、后台接口、HTTPS Origin、动态版本响应头以及 HTTP 后台隔离。任一步失败都会恢复上一版应用、systemd 单元和 Nginx 配置。备份保存在 `/var/lib/scu24h/deploy-backups/`。

发布脚本不会自动启用采集定时器。需要时先手工执行 `systemctl start scu24h-crawler.service`，检查日志后再启用 `scu24h-crawler.timer`。

## 验收与排查

```bash
curl -sSI https://scuhub.cc.cd/ | grep -i '^x-scu24h-release:'
systemctl status scu24h.service nginx.service
systemctl status scu24h-crawler.timer
journalctl -u scu24h.service -n 80 --no-pager
```

直接检查服务器 Origin：

```bash
curl -sS -D - -o /dev/null \
  --cacert /etc/ssl/certs/scuhub-origin-ca.pem \
  --resolve scuhub.cc.cd:443:127.0.0.1 \
  https://scuhub.cc.cd/api/health
```

生产环境文件为 `/etc/scu24h/scu24h.env`，权限 `0640 root:scu24h`。数据库、后台访问码与反馈盐值只保存在服务器。
