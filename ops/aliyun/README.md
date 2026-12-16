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

网站监听 `127.0.0.1:32024`。`deploy-release.sh YYYYMMDD-12位包哈希` 串行安装 systemd 服务、同步 17 个已知来源的启停定义、原子切换版本、检查数据库读取，再把 IP 访问配置加到现有 OpenResty 的 `/opt/1panel/www/conf.d/scu24h-aliyun.conf`。失败时恢复之前的应用和受管配置。不覆盖其他网站配置。来源注册不删除来源行、不修改历史通知分类。公网入口覆盖客户端传入的 `X-Forwarded-For`，供限流正确识别来源 IP。

## 当前本地来源范围

2026-12-15 的本地采集目录有 10 个启用源和 7 个停采源。体育学院 `campus-events` 停采，公开读取按来源 ID 排除该院记录，保留所有历史数据和 17 个独立官网入口。

研究生院使用官网首页 `https://gs.scu.edu.cn/`，列表解析目前基于既有官网页面结构。当前命令行请求收到 HTTP 412 验证页，正常浏览器里的列表、导出和导入通路仍需校方允许正常访问后复核。不要把培养工作页当成通知公告来源，也不要依据名称猜栏目路径。

后续须经单独授权后，先备份目标数据库并检查目标工作区和发行包，再按项目发布流程按序应用尚未执行的 `202612140001_collection_source_scope.sql` 和 `202612150001_disable_campus_events.sql`，部署包含启停同步逻辑的版本并只读核对 10/7 状态和历史通知数。回滚时恢复前一应用版本，并用变更前导出的来源定义恢复 `sources.enabled` 与 URL/解析器字段；保留来源行、历史通知和采集记录。无需删除历史数据。

采集器需先手动运行并检查结果，验证后再启用 `scu24h-crawler.timer`，每次运行结束十分钟后触发下一次。网站和采集器各设置内存上限；构建不在这台服务器运行。

```bash
systemctl start scu24h-crawler.service
journalctl -u scu24h-crawler.service -n 40 --no-pager
systemctl enable --now scu24h-crawler.timer
systemctl status scu24h.service scu24h-crawler.timer
```

目前目标是公网 IP 的 HTTP 验收；绑定域名与 HTTPS 另行配置。管理后台的访问码仅保存在受限环境文件中，后台操作应使用 HTTPS 或 SSH 本地转发。

2026-10-14 凌晨实测：就业站点返回仅限校园网的 483；学科竞赛官网说明每日 00:00—06:00 仅限校内访问。这些来源失败不会清除历史通知，其他来源继续更新。竞赛来源在开放时段由既有定时任务再次尝试；就业来源若持续受限，需要官网允许校外访问。

2026-10-14 更新记录：品牌改为“万事屋 · 个人信息小站”。研究生院、校团委当时加入 17 个来源目录、筛选项及采集队列；正常浏览器曾读取到真实通知列表与详情，适配器保留严格同源、日期与正文校验。两个站点当时分别返回 412/202 访问验证页，自动刷新状态仍为 pending，不伪装成已成功采集。该段记录当时状态，当前本地范围见上文。

`import-browser-sources.ts` 可以把通过正常浏览器取得的公开快照经同一解析器验证后导入，生产包中对应 `import-browser-sources.cjs`。快照必须在 30 分钟内，详情需要实际同源通知地址、合法且不晚于采集时间的发布日期和可识别正文；不会绕过验证或覆盖人工运营字段。2026-10-14 上午快照因执行中断已过期，没有导入，也没有修改其原始采集时间。
