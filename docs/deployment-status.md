# 免费部署记录

## 已确认（2026-09-07）

- 私有仓库：`ZilingGao/SCU24H`。
- Supabase：`yzhmfjrvfcfyzvgfvvyb`，新加坡，Free。
- 两份 SQL 迁移已通过 Supabase SQL Editor 手动执行；不是 CLI migration history。
- 初始数据库没有导入本地人工通知。网页不在数据库空/失败时回退至这些记录。
- Vercel 已部署：https://scu24h.vercel.app/ ，已核对首页及分组搜索可用、当前视口无横向溢出；生产服务密钥与反馈盐只选 Production，公开连接配置可用于 Preview。
- Supabase 服务密钥已经轮换，旧密钥已撤销；替换值仅保存于 Vercel 与 Cloudflare 的加密配置，本文不保存密钥内容。
- 三个栏目本机 HTTPS 验证可读。Cloudflare 边缘节点直连三个栏目均超时，因此 Worker 仅保留定时与 HMAC 签名；Vercel 受保护的 Node.js 接口使用独立选择器采集，仍只保存标题、日期和原文 URL。
- 当前代码检查、类型检查、40 项测试与生产构建通过。

## 尚未完成，不能视为上线验收

- 含受保护采集接口的新 Vercel 生产部署；剩余移动端、反馈和收藏完整验收。
- Cloudflare Worker 的触发转发版本部署；GitHub Actions 的最小部署权限 secrets 尚未配置。
- 三来源各一次人工触发和两次连续定时成功；实际免费 Worker CPU 与请求指标。
- 非生产通知从入库至页面刷新两分钟内验证。

## 开关与运营

验收期间采集结果固定以 hidden 保存，不公开。通过云端验收后，核对本次采集的具体记录再在 Supabase 表格发布，不要批量发布原有 hidden 内容。自动公开需要作为后续独立变更启用；已有 hidden 记录不会被采集自动改回 published。

旧 GitHub 每小时定时已移除。`Crawl public notices` 保留手动触发，改用相同 Worker 解析器的本地 workerd 运行，不抓正文。手动任务默认也不公开数据。

`Deploy notice Worker` 仅手动运行，需要仓库范围内配置 Cloudflare 账号 ID 与最小部署权限 token。Supabase 服务密钥同时作为双方已有的 HMAC 根密钥；Worker 只发送两分钟有效的签名，不把密钥发给采集接口。密钥不写入配置、日志或仓库。禁止付费升级、关闭 TLS 验证或增加匿名触发接口。

日期精度默认为 date；只有官方确认的精确发布时间可标记 datetime。截止事项仅人工核对后填写 `deadline_status=confirmed`、`deadline_at` 和确认时间。采集不修改分类、人群、摘要、截止、置顶、热门、隐藏等运营字段；标题和发布日期手动修改需在 manual_overrides 加入 `title` / `publishedAt`。

反馈按上海自然日散列 IP，数据库事务每天最多五次。不保存原始 IP。表中 status 可改为 fixed 或 false_positive。

故障时保留通知，在 Cloudflare 停用三个 Cron Triggers；Vercel 可回滚上次成功部署。来源三次失败或最后成功超过 30 分钟时显示延迟。每日仅日期的列表不能用于证明发布后半小时达标。
