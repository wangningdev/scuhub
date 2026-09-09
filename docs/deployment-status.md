# 免费部署记录

> 2026-09-08 更新：Vercel现作为受登录保护的预览环境；腾讯云轻量服务器已完成内部部署，川大24H通过独立账户和 systemd 监听本机 `32024`。现有 Sub2API 继续占用公网 80 端口，未被修改。正式域名、ICP备案、反向代理切换和 GitHub 自动部署密钥仍待配置。

## 已确认（2026-09-07）

- 私有仓库：`ZilingGao/SCU24H`。
- Supabase：`yzhmfjrvfcfyzvgfvvyb`，新加坡，Free。
- 三份 SQL 迁移已通过 Supabase SQL Editor 手动执行；不是 CLI migration history。第三份迁移加入内容主题、校园活动候选、审核日志和后台限流数据结构。
- 初始数据库没有导入本地人工通知。网页不在数据库空/失败时回退至这些记录。
- Vercel 已部署：https://scu24h.vercel.app/ ，已核对首页及分组搜索可用、当前视口无横向溢出；生产服务密钥与反馈盐只选 Production，公开连接配置可用于 Preview。
- Supabase 服务密钥已经轮换，旧密钥已撤销；替换值仅保存于 Vercel 与 Cloudflare 的加密配置，本文不保存密钥内容。
- 三个栏目本机 HTTPS 验证可读；Cloudflare、Vercel 与 GitHub Actions 的海外运行环境均无法读取这三个栏目。云端入口已由 `CLOUD_CRAWLER_ENABLED` 默认保护为停用，避免把网络拒绝写成来源抓取失败。
- 当前代码检查、类型检查、42 项测试与生产构建通过。
- 腾讯云已绑定独立 Ed25519 部署密钥；`scu24h` 和 `scu24h-deploy` 账户、受限环境文件、版本目录、健康检查和失败回滚已经就绪。
- 服务器内首页、`/api/health` 与 `/api/posts` 均返回 200；原有公网网站仍返回 200。
- 腾讯云采集器已连续执行三轮，教务处、学工部和研工部每轮均成功；10 分钟 systemd timer 已启用，旧 Windows 计划任务已停用。

## 尚未完成，不能视为公网正式上线

- `scuhub.site` 已于 2026-09-08 注册并完成实名认证；等待实名信息同步满 3 个自然日后提交 ICP 备案，备案名称使用“校园信息小站”。
- 完成 `scuhub.site` 的 ICP 备案及后续公安备案。
- 为保留现有 Sub2API，需要在计划维护窗口把它从公网 80 端口迁到本机端口，再由 Nginx 按域名转发；未经确认不得直接改动现有容器。
- 正式域名 HTTPS、两家以上大陆运营商非 VPN 访问、移动端、反馈和收藏完整验收。
- 将专用部署私钥保存到 GitHub Actions Secret，并在正式域名准备好后启用 `TENCENT_DEPLOY_ENABLED`。

## 开关与运营

采集器会直接发布经过严格 URL、日期和标题校验的公开通知；同一规范化 URL 不会重复写入。截止事项仍必须人工确认后才会公开。安装本机计划任务前，`scripts/run-local-crawler.ps1` 会验证 `.env.local`，不把服务角色凭据写入日志。

`Crawl public notices` 只保留手动诊断，不配置写入密钥或定时触发。Cloudflare Cron 仍可能触发旧部署，但受 Vercel 暂停保护，不会访问校方网站或更新来源失败计数；待人工确认后可在 Cloudflare 控制台移除这些旧触发器。

`Deploy notice Worker` 仅手动运行，需要仓库范围内配置 Cloudflare 账号 ID 与最小部署权限 token。Supabase 服务密钥同时作为双方已有的 HMAC 根密钥；Worker 只发送两分钟有效的签名，不把密钥发给采集接口。密钥不写入配置、日志或仓库。禁止付费升级、关闭 TLS 验证或增加匿名触发接口。

日期精度默认为 date；只有官方确认的精确发布时间可标记 datetime。截止事项仅人工核对后填写 `deadline_status=confirmed`、`deadline_at` 和确认时间。采集不修改分类、人群、摘要、截止、置顶、热门、隐藏等运营字段；标题和发布日期手动修改需在 manual_overrides 加入 `title` / `publishedAt`。

反馈按上海自然日散列 IP，数据库事务每天最多五次。不保存原始 IP。表中 status 可改为 fixed 或 false_positive。

故障时保留通知，在 Cloudflare 停用三个 Cron Triggers；Vercel 可回滚上次成功部署。来源三次失败或最后成功超过 30 分钟时显示延迟。每日仅日期的列表不能用于证明发布后半小时达标。
