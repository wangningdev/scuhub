# 川大24H

面向四川大学学生的非官方校园信息入口，集中提供常用网站导航、公开通知聚合和人工确认的截止事项。项目只读取公开页面并跳转官方原文，不访问登录后的个人数据。

## 本地运行

需要 Node.js 22。安装依赖后运行：

```bash
npm install
npm run dev
```

未配置 Supabase 时，首页与信息页自动使用 `src/data/posts.ts` 的人工维护数据，网站仍可完整运行。

## Supabase 配置

1. 创建 Supabase 项目，在 SQL Editor 中执行 `supabase/migrations/202609030001_initial.sql`。
2. 复制 `.env.example` 为 `.env.local`，填写项目 URL、匿名密钥、服务角色密钥，并生成随机的 `LINK_REPORT_SALT`。
3. Vercel 设置同名环境变量。`SUPABASE_SERVICE_ROLE_KEY` 和 `LINK_REPORT_SALT` 只能作为服务端变量，禁止使用 `NEXT_PUBLIC_` 前缀。
4. 川大栏目当前拒绝 GitHub Actions、Cloudflare 和 Vercel 的海外网络访问，因此它们不承担生产写入。生产采集使用一台可访问官方栏目的 Windows 设备：安全保存 `.env.local` 后，运行 `scripts/install-local-crawler-task.ps1` 安装每 30 分钟的计划任务。该设备需保持开机并处于当前 Windows 账户会话中。

Supabase 的公开策略只允许读取 `published` 通知和启用的来源。采集、人工运营及失效链接反馈均通过服务角色执行。

## 内容维护

- 校园入口：`src/data/sites.ts`。上线前应人工打开标记为 `needs-manual` 的登录型入口。
- 手工通知回退：`src/data/posts.ts`。自动采集稳定运行 7 天后，页面会优先使用 Supabase 数据。
- 自动来源：`src/data/sources.ts`。首批固定为教务处、学工部和研工部。
- 截止事项：采集器只生成 `pending` 候选，运营人员在 Supabase 将其改为 `confirmed` 后才会公开显示。
- 人工修正：把字段名加入 `manual_overrides` 后，后续采集不会覆盖对应字段。

## 检查命令

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run check:links
```

`npm run crawl` 需要 Supabase 服务端环境变量。采集器为每个来源独立重试，记录 `crawl_runs`，任一来源失败时会在其他来源完成后以失败状态结束任务。采集成功的公开通知会直接发布；同一规范化 URL 不会重复写入。

## 部署

将仓库连接到 Vercel，使用默认 Next.js 设置即可。`main` 分支作为生产环境，Pull Request 自动获得预览环境。正式域名确定后，将 `NEXT_PUBLIC_SITE_URL` 改为完整 HTTPS 地址，用于 sitemap、robots 和分享元数据。

中国大陆正式站使用现有腾讯云轻量服务器，Vercel仅保留为受登录保护的预览环境。服务器初始化、自动部署、Nginx、健康检查、失败回滚和十分钟采集配置见 [`ops/tencent/README.md`](ops/tencent/README.md)。在域名完成 ICP 备案前不要开放大陆生产域名。

## 隐私与边界

站内收藏、筛选偏好和已忽略提醒只存储在当前浏览器的 `scu24h.preferences.v1` 中。匿名统计不记录搜索文本；失效链接反馈不保存原始 IP，仅保存按日加盐哈希用于防刷。川大24H 不是四川大学官方网站，所有办理要求以官方原文为准。
