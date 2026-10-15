# 阿里云轻量服务器部署

目标：成都 Ubuntu 24.04 轻量服务器 `@SERVER_PUBLIC_IP@`，现有 1Panel/OpenResty 和 MySQL。

本机先完成 lint、typecheck、tests 和生产构建。该服务器内存紧张，不在服务器上执行 Next.js 完整构建。

```powershell
$env:NEXT_PUBLIC_SITE_URL='http://@SERVER_PUBLIC_IP@'
$env:NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS='false'
npm run build -- --webpack
node ops/aliyun/package-portable.mjs E:\SCUhub\build\aliyun-deploy\portable-release-NEW
```

打包目录必须是 `build/aliyun-deploy` 下尚不存在的 `portable-release` 或 `portable-release-后缀`。包内排除所有 `.env*` 和 `node_modules`；运行依赖必须来自 Linux 安装。可执行 `npm ci --omit=dev --no-audit --no-fund`，或在 `package.json` 和 `package-lock.json` 完全一致时复用已经成功安装的 Linux 依赖。2026-10-14 首次部署采用后一种方式，包含开发依赖但不在服务器编译。不能复用 Windows 原生模块，也不能对硬链接的共享依赖执行 npm 安装或修改。启用前必须在 Linux 验证页面、静态资源、数据库读取和中文 OCR。

`prepare-server.sh` 安装校验和验证的 Node.js 22、独立运行账户和 2GB 交换空间。应用环境配置保存在 `/etc/scu24h/scu24h.env`，权限 `0640 root:scu24h`；密钥不写入源码或生产包。

网站监听 `127.0.0.1:32024`。`deploy-release.sh YYYYMMDD-12位包哈希` 串行安装 systemd 服务、注册启用来源定义、原子切换版本、检查数据库读取，再把 IP 访问配置加到现有 OpenResty 的 `/opt/1panel/www/conf.d/scu24h-aliyun.conf`。失败时恢复之前的应用和受管配置。不覆盖其他网站配置。来源注册不修改历史通知分类。公网入口覆盖客户端传入的 `X-Forwarded-For`，供限流正确识别来源 IP。

采集器需先手动运行并检查结果，验证后再启用 `scu24h-crawler.timer`，每次运行结束十分钟后触发下一次。网站和采集器各设置内存上限；构建不在这台服务器运行。

```bash
systemctl start scu24h-crawler.service
journalctl -u scu24h-crawler.service -n 40 --no-pager
systemctl enable --now scu24h-crawler.timer
systemctl status scu24h.service scu24h-crawler.timer
```

目前目标是公网 IP 的 HTTP 验收；绑定域名与 HTTPS 另行配置。活动与截止日期已采用系统自动判断，人工审核后台和访问码逻辑已移除。

2026-10-14 凌晨实测：就业指导中心向阿里云返回仅限校园网的 483；学科竞赛官网说明每日 00:00—06:00 仅限校内访问。这些来源失败不会清除历史通知，其他来源继续更新。竞赛来源在开放时段由既有定时任务再次尝试；就业来源若持续受限，需要官网允许校外访问。

2026-10-14 更新：品牌改为“万事屋 · 个人信息小站”。研究生院、校团委加入 17 个来源目录、筛选项及采集队列；正常浏览器曾读取到真实通知列表与详情，适配器保留严格同源、日期与正文校验。阿里云分别返回 412/202 访问验证页，自动刷新状态仍为 pending，不伪装成已成功采集。

`import-browser-sources.ts` 可以把通过正常浏览器取得的公开快照经同一解析器验证后导入，生产包中对应 `import-browser-sources.cjs`。快照必须在 30 分钟内，详情需要实际同源通知地址、合法且不晚于采集时间的发布日期和可识别正文；不会绕过验证或覆盖人工运营字段。2026-10-14 上午快照因执行中断已过期，没有导入，也没有修改其原始采集时间。

## 浏览器采集部署与启用

运行 `bash ops/aliyun/prepare-browser.sh` 安装固定版本 Playwright 1.64.1 和配套完整 Chromium，浏览器置于 root 所有的 `/opt/scu24h/browsers`。脚本安装所需系统库，并仅为该浏览器可执行文件配置 AppArmor 用户命名空间权限；不修改全局限制，采集以 `scu24h` 用户并开启 Chromium 沙箱运行。重复部署时确认浏览器版本和该路径的配置一致。

生产包包含 `probe-browser-sources.cjs`，Playwright 是外部 Linux 运行依赖，不能将 Windows 依赖带入包，也不能向旧版本共享的硬链接依赖树执行 npm 安装。

```bash
systemd-run --unit=scu24h-browser-preflight --wait --pipe --collect --uid=scu24h --gid=scu24h \
  --property=WorkingDirectory=/opt/scu24h/current --property=MemoryMax=448M \
  --property=NoNewPrivileges=true --property=PrivateTmp=true \
  --setenv=PLAYWRIGHT_BROWSERS_PATH=/opt/scu24h/browsers \
  /opt/scu24h/runtime/current/bin/node --max-old-space-size=256 probe-browser-sources.cjs
```

该预检不需要数据库凭据，必须对两站分别返回 `status=success` 且至少两篇详情。通过后再在受限环境文件配置 `BROWSER_CRAWLER_ENABLED=true`，运行一次正式采集并验证随后一次真实定时采集；同一指纹不新增重复记录，成功时间推进。若仍是 412/202 验证页、空白响应或人工验证，保持开关关闭，记录具体结果并由校方提供公共接口或放行采集服务器；不能声称已经接通。

原定时任务每轮结束十分钟后触发，整轮超时十二分钟、内存上限 448MB。普通来源、海报识别及自动处理结束后才运行两个浏览器来源；两个来源串行且上下文隔离，单站两分钟预算低于三分钟数据库租约。失败记录不清除旧通知，单站失败不阻断其他来源，关闭开关时不再对这两站发出原 HTTP 重试。
