# 免费部署记录

## 已确认（2026-09-07）

- 私有仓库：`ZilingGao/SCU24H`。
- Supabase：`yzhmfjrvfcfyzvgfvvyb`，新加坡，Free。
- 两份 SQL 迁移已通过 Supabase SQL Editor 手动执行；不是 CLI migration history。
- 初始数据库没有导入本地人工通知。网页不在数据库空/失败时回退至这些记录。
- Vercel 已点击 Deploy，构建中；生产服务密钥与反馈盐只选 Production，公开连接配置可用于 Preview。
- 代码提交 `9071d78` 已推送；代码检查、类型检查、36 项测试与生产构建通过。
- 安全待办：浏览器诊断意外返回服务密钥到工具记录。必须轮换 Supabase secret、替换 Vercel Production 值并重新部署，再继续接入采集；本文不保存密钥内容。
- 三个栏目本机 HTTPS 验证可读；Worker 使用独立 HTMLRewriter 选择器，仅保存标题、日期、原文 URL。

## 尚未完成，不能视为上线验收

- Vercel 部署成功和公网页面烟雾检查。
- Cloudflare Worker 实际部署、服务端 Supabase secret、部署权限和 GitHub Actions secrets。
- 三来源各一次人工触发和两次连续定时成功；实际免费 Worker CPU 与请求指标。
- 非生产通知从入库至页面刷新两分钟内验证。

## 开关与运营

`worker/wrangler.jsonc` 的 `PUBLISH_NOTICES` 默认为 `false`。验收期间采集结果以 hidden 保存，不公开。通过云端验收后，核对本次采集的具体记录再在 Supabase 表格发布，不要批量发布原有 hidden 内容。然后将开关改为 `true` 并部署，后续新通知才会自动公开；已有 hidden 记录不会被采集自动改回 published。

旧 GitHub 每小时定时已移除。`Crawl public notices` 保留手动触发，改用相同 Worker 解析器的本地 workerd 运行，不抓正文。手动任务默认也不公开数据。

`Deploy notice Worker` 仅手动运行，需要仓库范围内配置 Cloudflare 账号 ID 与最小部署权限 token。Supabase 服务密钥只放 Worker secret `SUPABASE_SERVICE_ROLE_KEY`，不写入配置、日志或仓库。禁止付费升级、关闭 TLS 验证或增加匿名触发接口。

日期精度默认为 date；只有官方确认的精确发布时间可标记 datetime。截止事项仅人工核对后填写 `deadline_status=confirmed`、`deadline_at` 和确认时间。采集不修改分类、人群、摘要、截止、置顶、热门、隐藏等运营字段；标题和发布日期手动修改需在 manual_overrides 加入 `title` / `publishedAt`。

反馈按上海自然日散列 IP，数据库事务每天最多五次。不保存原始 IP。表中 status 可改为 fixed 或 false_positive。

故障时保留通知，在 Cloudflare 停用三个 Cron Triggers；Vercel 可回滚上次成功部署。来源三次失败或最后成功超过 30 分钟时显示延迟。每日仅日期的列表不能用于证明发布后半小时达标。
