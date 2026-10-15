# 万事屋

面向四川大学学生的个人信息小站，提供精选、全部动态、热点榜、校园网站导航，以及自动识别的截止事项和校园活动。项目只读取公开页面并跳转原网站，不访问登录后的个人数据。

## 本地运行

需要 Node.js 22。安装依赖后运行：

```bash
npm install
npm run dev
```

未配置 Supabase 时，首页与信息页自动使用 `src/data/posts.ts` 的人工维护数据，网站仍可完整运行。

## Supabase 配置

1. 创建 Supabase 项目，按文件名顺序在 SQL Editor 中执行 `supabase/migrations/` 下的全部迁移。
2. 复制 `.env.example` 为 `.env.local`，填写项目 URL、匿名密钥、服务角色密钥，并生成随机的 `LINK_REPORT_SALT`。
3. Vercel 设置同名环境变量。`SUPABASE_SERVICE_ROLE_KEY` 和 `LINK_REPORT_SALT` 只能作为服务端变量，禁止使用 `NEXT_PUBLIC_` 前缀。
4. 川大栏目当前拒绝 GitHub Actions、Cloudflare 和 Vercel 的海外网络访问，因此它们不承担生产写入。生产采集使用一台可访问公开栏目的 Windows 设备：安全保存 `.env.local` 后，运行 `scripts/install-local-crawler-task.ps1` 安装每 30 分钟的计划任务。该设备需保持开机并处于当前 Windows 账户会话中。

Supabase 的公开策略只允许读取 `published` 通知和启用的来源。采集、人工运营及失效链接反馈均通过服务角色执行。

## 内容维护

- 校园入口：`src/data/sites.ts`。上线前应人工打开标记为 `needs-manual` 的登录型入口。
- 手工通知回退：`src/data/posts.ts`。自动采集稳定运行 7 天后，页面会优先使用 Supabase 数据。
- 来源目录：`src/data/sources.ts`。当前启用 17 个来源：教务处、学工部、研工部、就业指导中心、科研院、学科竞赛管理系统、校医院学生医保、后勤保障部、校园活动预告、出版社教材通知、保卫处、档案馆、心理健康教育中心、图书馆服务通知、财务处学生服务、研究生院和校团委。研究生院、团委已按真实公开通知页面接入解析与采集队列，但阿里云直接读取仍受站点访问验证限制，界面标明自动刷新受限并保留官网入口；研究生招生网未接入。
- 通知采用 `src/lib/taxonomy.ts` 的唯一主要主题和固定板块归属；“报名、项目、活动”等泛词不单独触发分类。加载服务端环境变量后运行 `npm run sync:taxonomy` 注册全部启用来源并重新分类历史通知（保留人工分类覆盖）。新环境也可通过最新的 `202609090003_more_student_sources.sql` 注册新增来源；该脚本不记录 Supabase CLI 迁移历史。
- 新增公共服务来源只采集学生相关通知，过滤采购与行政新闻；列表缺少年份或日期时必须从官网详情 `PubDate` 确认时间后才能入库。
- 截止事项：系统从官网正文自动判断明确的截止时间或报名区间终点，直接发布倒计时，无需人工审核。日期含糊或原文不可用时不猜测，后续采集自动重试；保留已有人工修正。旧候选可用 `npm run reconcile:deadlines` 预览判断，加 `-- --apply` 写入。
- 校园活动：自动识别官网正文及海报中的活动名称、真实日期与地点，可靠的信息自动发布，含糊或乱码内容不展示。`/admin/review` 为自动更新说明页，原人工审核和登录接口已停用，不再需要管理员访问码。运行 `npm run reconcile:events` 处理现有候选，追加 `-- --refresh-source` 重新采集活动海报。
- 浏览入口：默认首页与 `/featured` 展示精选，`/timeline` 为全部动态，`/ranking` 为热点榜，`/events` 展示本月活动（含进行中的展览等跨月活动）；桌面和手机导航保持一致。精选按学生相关性、可办理事项、截止临近程度和发布时间自动排序，不以浏览量直接代替重要性。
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

站内收藏、身份、校区和关注分类只存储在当前浏览器的 `scu24h.preferences.v2` 中，并自动迁移旧版偏好。匿名统计不记录搜索文本；失效链接反馈与通知点击均不保存原始 IP，只保存按日加盐哈希用于防刷。排行榜只使用来源官网公开显示的浏览量。万事屋是面向川大学生的个人信息小站，所有办理要求以原网站内容为准。
