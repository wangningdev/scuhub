# 华为云香港部署

服务器：`@SERVER_PUBLIC_IP@:22`，SSH 用户 `root`，Debian 12，2 核 / 1GB / 40GB。私网地址 `@SERVER_PRIVATE_IP@`。本机连接别名为 `ssh scu24h-huawei`，使用密码登录；密码不保存在仓库。原 Ubuntu 已于 2026-10-20 经用户确认清盘重装。

重装后的 ED25519 主机指纹：`SHA256:9xDOnMDvCXpO47rglQhcuhi21dWEut5dkeSqlSa+m/E`。本机已保存新系统的主机密钥。

网站入口：`http://@SERVER_PUBLIC_IP@`。应用以 `scu24h` 无登录账户运行，仅监听 `127.0.0.1:32024`，Nginx 代理 80 端口。域名与 HTTPS 后续按实际域名配置，不修改其他服务器或既有 DNS。

仓库的公网 HTTP 配置对 `/admin`、`/api/admin` 及其所有子路径返回 404。此规则在服务器发布配置并重载 Nginx 后生效。公开站点、反馈与访问统计继续经原代理提供。需要管理后台时，可将 `ADMIN_SITE_URL` 设为 SSH 本地转发确切使用的地址，例如 `http://localhost:33025`，并通过隧道访问。已有独立 HTTPS 管理入口时，可将该变量设为 HTTPS 来源。只有公网 HTTP 来源时，管理访问由应用拒绝。

采用本机构建、Linux 安装运行依赖的便携包。先运行 lint、typecheck、test，再将 `NEXT_PUBLIC_SITE_URL` 设为该服务器地址，执行 `npm run build -- --webpack`。通过 `ops/aliyun/package-portable.mjs` 打包到新的 `build/aliyun-deploy/portable-release-*` 目录，包中不含环境文件和 Windows 依赖。

服务器初始化复用 `ops/aliyun/prepare-server.sh`：安装带 SHA256 校验的 Node.js 22、创建运行账户及 2GB 交换空间。应用与采集服务复用 `ops/aliyun/scu24h*.service` 和 timer，设置独立内存限制。

生产环境文件为 `/etc/scu24h/scu24h.env`，权限 `0640 root:scu24h`；数据库沿用项目配置，反馈、访问统计和管理会话盐值独立生成。发布目录为 `/opt/scu24h/releases/YYYYMMDD-包哈希前12位`，当前版本链接为 `/opt/scu24h/current`。

如果就业网已在本机启动独立补采集，在服务器环境文件中设置 `SCU24H_BROWSER_SOURCE_IDS=career`，使服务器跳过这个来源。该变量只分配任务，不会替你启动本机进程；本机补采集未运行时应留空。环境文件的其他变量按 `.env.example` 填写，所有实际密钥和密码均在仓库外配置。

将本目录的 `deploy-release.sh`、`nginx-ip.conf`，以及既有运行服务文件和 `ops/aliyun/verify-release.mjs` 上传至 `/opt/scu24h/deploy/`。解压新版本并在该版本目录执行 `npm ci --omit=dev --no-audit --no-fund`，然后运行 `bash /opt/scu24h/deploy/deploy-release.sh 发布编号`。脚本验证数据库、页面、静态资源及私有接口访问限制，通过后启用开机启动；应用检查失败会尝试恢复旧版本。首次部署没有旧版本时停止应用。

发布验收时，公网 HTTP 后台路径应返回 404。通过已配置的 SSH 隧道或 HTTPS 后台地址时，管理页面应可访问，未登录请求读取私有接口应得到 401。

采集器在手工运行并检查来源可达性后启用 `scu24h-crawler.timer`。来源失败不会删除历史通知；切换部署不停止其他服务器或 Windows 上既有任务。

排查命令：`systemctl status scu24h nginx`，`journalctl -u scu24h -n 80 --no-pager`，`systemctl status scu24h-crawler.timer`。

## GitHub 华为云部署版本

本次代码归档以已部署的 `20261020-89acc910bc19` 为运行基线，包含学生截止日期与精选展示修正、受限来源错误识别和重试、任务分配，以及已验证的就业网本机补采集工具。提交代码不触发本文件中的手工服务器发布流程。

研究生院和校团委仍受官网访问验证限制。普通浏览器及 Muse 的原始 JSON 导出仅作为待实际验证的手动补充方案；本版本没有对 Muse 开放上传接口，也不包含未完成的接收服务。生产环境文件、浏览器资料、打包产物和临时采集数据均不纳入 Git。

## 2026-10-20 上线验收

版本 `20261020-eb82bdd2a254` 已上线，包 SHA256 为 `eb82bdd2a2540be1c22d35ee6b09680f92d6fb49b1050ed07b06b5b33bcd6361`。部署内容包含本机当时的未提交应用修改，没有改动或提交这些既有修改。

本机 lint、typecheck、22 个测试文件 / 219 项测试和 webpack 生产构建均通过。服务器中文 OCR 初始化通过。服务器本机与公网分别运行 `verify-release.mjs`，数据库实时读取、10 个页面、静态资源、分板块边界参数、自动审核策略、管理接口访问限制和无效反馈拒绝均通过。数据库返回 200 条通知和 17 个来源。

网站和 Nginx 已设为开机启动，应用验收时内存约 93MiB。采集器已手工验证并启用十分钟定时任务：首次 14/17 来源成功；研究生院返回 HTTP 412，校团委列表结构未识别，就业来源返回 HTTP 502。失败来源保留历史通知并按计划重试，任务因此可能显示失败状态，不代表网站服务失败。不在本次部署中改动这些来源解析逻辑，也未停用其他机器的既有采集任务。

当前入口为 HTTP 公网 IP，尚未配置域名与 HTTPS。生产密钥经用户明确授权上传，只保存在受限环境文件中；本机受限备份位于被 Git 忽略的 `build/huawei-deploy/scu24h.env`，包含新生成的管理访问码。

## 三个受限来源的诊断与补充采集

2026-10-20 复测：服务器获取研究生院返回 412 空白脚本页，团委返回 202 空白脚本页，就业网返回中文 502 错误页。团委原来的 `list_structure_unrecognized` 实际由访问验证页触发，不能据此认定官网列表改版。

修正版 `20261020-a08b3b694a5d` 已发布，SHA256 为 `a08b3b694a5d4f0d48a4af66fca459d65c53f3fcded70eb7f016d06b170369c3`。空白脚本式 202 页面会记录为 `source_access_verification` 并停止本轮重复请求；502 等临时故障按 0.5 秒、1 秒间隔重试。229 项测试、类型检查、代码检查、生产构建、服务器与公网页面验收通过。此修改改善错误识别与重试，不代表官网已经放行服务器。

用户确认本机常用浏览器能正常打开三个来源，因此准备了 `ops/browser-source-helper/启动补充采集.cmd`。该程序使用独立 Edge 窗口读取公开页面，首次需确认专用窗口也能正常浏览，然后每 30 分钟补采集；电脑或窗口关闭时暂停。导入支持三个来源，验证同源通知详情、真实发布日期和正文，沿用来源锁和人工覆盖保护；凭据不传入 Edge 环境。

本机依赖和导入桥已安装、构建。用户确认专用 Edge 窗口中只有就业网正常后，补采集缩小到 `--sources=career`，不采集另外两个未确认来源。就业列表只读预检取得 17 条记录，2026-10-20 13:55:30（北京时间）实际验证并写入最新 10 条，另外 7 条未纳入本轮详情采集；数据库 `career.last_success_at` 已更新，`consecutive_failures` 清零。就业补采集以每 30 分钟一次持续运行；需要保持本机和进程开启。手工重新启动入口为 `ops/browser-source-helper/启动就业补采集.cmd`。

研究生院和团委仍未恢复入库，不能声称三个受限来源已经全部修复。14:13 的只读诊断已确认两者均在验证脚本加载成功后返回 HTTP 400，最终标题和可见正文为空。详见 `build/browser-source-helper/blank-page-diagnostics.json`。香港服务器对就业源的直接访问仍返回 502，本机采集是补充通道。

2026-10-20 13:58 发布任务分配版 `20261020-89acc910bc19`，包 SHA256 为 `89acc910bc19e4515a8c7ace3e3fef346e99fdfe3e2f24edd68d4be00cbf5ec8`。服务器环境新增非敏感配置 `SCU24H_BROWSER_SOURCE_IDS=career`，香港定时采集不再请求就业源，日志记录 `delegated_to_local_browser`；本机就业采集仍使用现有来源锁入库。网站本机页面、数据库和代理验收通过。此配置仅影响当前香港服务器，不修改其他机器的既有采集进程。代码检查和类型检查通过。

2026-10-20 14:39（北京时间）恢复就业网本机补采集，再次成功导入 10 篇通知。研究生院和团委新增正常浏览器的手动导出及校验入口，详见 `ops/browser-source-helper/README.md`；尚待在用户正常浏览器进行实际导出和导入，两个来源仍未恢复自动更新。此次只修改本机工具，未发布新的服务器版本。

2026-10-20 14:52（北京时间）确认本机普通 HTTP 能正常访问就业网，已改为 `ops/browser-source-helper/career-local.mjs --watch` 后台补采集，不再依赖 Edge 窗口。首轮成功导入全部 17 篇列表通知，后续间隔 30 分钟；运行 PID 见 `build/browser-source-helper/career-local.pid`，日志见同目录 `career-local.log`。未创建开机任务，本机重启后仍需重新启动。相关 76 项回归测试、工具代码检查与此前类型检查通过。香港服务器的就业任务分配配置保持有效。
