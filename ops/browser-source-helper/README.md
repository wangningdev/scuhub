# 本机浏览器补充采集

浏览器任务与快照仅接受研究生院、校团委和就业指导中心。书签只支持前两者。登记为启用表示纳入采集范围，不能据此判断采集成功。

## 研究生院通知公告

[华西临床医学院 2026 年入学说明](https://yjs.cd120.com/contents/431/7948.html)将研究生院相关通知指向官网首页。[学校教师工作部的通知](https://jgb.scu.edu.cn/info/1021/2344.htm)引用过 `/info/1092/…` 等详情地址。[既有验收记录](../aliyun/acceptance.md)与仓库样本保留了首页“通知公告”的依据。定时采集、浏览器任务、书签和手动快照均以 `https://gs.scu.edu.cn/` 为入口，只取 `.notlic.fr > .hd > ul:first-child > li` 列表，同源详情需有官方发布日期。培养工作页仅为网站导航。

2026-12-14 命令行访问返回 HTTP 412，浏览器控制端不可用。上述证据未证明存在独立“更多”页，也无法确认现网 DOM 仍与样本相同。正常访问恢复后需核对首页栏目名称、列表与详情，再验证导出和快照校验。遇验证请停止，不尝试绕过。

重新生成书签并替换旧版。快照中每个研究生院来源必须带实际列表地址 `listUrl`，缺失或与官网首页不符会被拒绝。其他来源如提供该字段，也须与登记入口一致。

## 本地工具

用于研究生院、校团委和就业指导中心这三个在香港服务器上无法直接获取正文的公开来源。数据库配置读取项目现有 `.env.local`，不会传给官网或浏览器。专用采集窗口使用独立 Edge 资料目录，不读取平时浏览器的账号、密码或 Cookie。

2026-10-20 已验证就业网可用，14:39（北京时间）通过浏览器再次成功导入 10 篇通知。随后确认本机普通 HTTP 请求同样能够获取就业网的公开列表和正文，新增 `career-local.mjs`，复用现有正式采集器、来源锁和幂等入库接口，不再依赖浏览器窗口。14:52（北京时间）后台进程首次正式采集成功，共 17 篇，完整覆盖当时列表。它每三十分钟运行一次，本机断网、关机或睡眠仍会中断更新。香港服务器已将就业来源交由本机采集。

研究生院和校团委仍未恢复采集。14:13 的只读诊断显示：两个网站的验证脚本均下载成功，后续页面请求均返回 HTTP 400，标题和可见正文为空。诊断记录在 `build/browser-source-helper/blank-page-diagnostics.json`。这不是通知列表解析问题，重复刷新不能确认已修复。

## 就业网本机采集

双击 `启动就业补采集.cmd`，或运行 `node ops/browser-source-helper/career-local.mjs --watch`。只运行一轮使用 `--once`。启动时读取 `.env.local`，只采集就业来源，日志为 `build/browser-source-helper/career-local.log`，PID 记录为同目录的 `career-local.pid`。重复启动会拒绝已有的运行进程，退出后会清理自己的 PID 记录。后台启动的进程关闭浏览器后仍可运行；没有配置开机自启，重启电脑后需重新启动。

原浏览器版仍可通过 `node ops/browser-source-helper/run.mjs --watch --sources=career` 使用，避免同时启动两个就业采集进程。

## 在平时能正常访问官网的浏览器中导出

运行 `node ops/browser-source-helper/build-export-page.mjs`，生成 `build/browser-source-helper/正常浏览器导出.html`。用平时能正常阅读官网的浏览器打开此 HTML，将绿色“导出公开通知”按钮拖到收藏栏。打开研究生院 `https://gs.scu.edu.cn/` 或校团委 `https://tuanwei.scu.edu.cn/index/gg.htm`，在正常列表页面点击这个收藏。

导出程序只读取当前官网的公开列表及最多十篇同源正文，保留官方发布日期，剔除脚本和表单后下载 `scu24h-public-*.json`。不处理验证码，也不导出 Cookie、账号或密钥。没有正式日期和可读正文时不会生成文件。如果浏览器禁止书签脚本，或详情页仍被验证拦截，需要报告实际错误，不能据此宣称来源已恢复。

每个官网分别导出一次，并在三十分钟内校验和导入。以下命令中的路径应替换成实际下载文件路径：

```powershell
node ops/browser-source-helper/import-snapshot.mjs --check "C:\Users\你的用户名\Downloads\scu24h-public-gs-实际时间.json"
node ops/browser-source-helper/import-snapshot.mjs "C:\Users\你的用户名\Downloads\scu24h-public-gs-实际时间.json"
```

`--check` 只校验文件和解析通知，不加载生产配置、不写数据库。正式导入使用现有来源锁和幂等入库接口，保留人工覆盖。导出和导入流程已通过模拟官网页面的连通测试；仍需要在正常浏览器完成实际导出，才能确认这条补充通道在本机可用。手动导出并不提供两个来源的自动定时更新。

## 运行文件

运行需要项目已安装的依赖及 Microsoft Edge。浏览器资料、诊断、桥接代码与日志位于被 Git 忽略的 `build/browser-source-helper/`，采集日志为 `last-run.log`。首次启动会在该目录安装 `playwright-core`。全来源入口 `启动补充采集.cmd` 仍需逐个确认页面能正常显示；目前建议使用就业专用入口。

本工具不会创建开机任务，也不会修改其他机器上的采集计划。网站在本机离线时继续展示已有通知。



## 使用 Muse 云端浏览器采集

如果 Muse（muse.ai）的浏览器可以正常打开这两个官网，可以将 `Muse采集任务.md` 与 `export-public-notices.js` 一并交给它，要求交付兼容现有导入器的原始 JSON。已打包文件位于 `build/browser-source-helper/Muse公告采集任务包.zip`。该任务包只包含采集说明及公开网页导出脚本，不含项目配置或密钥。

这条方案目前仍待 Muse 的实际导出文件验证。现有 `import-snapshot.mjs --check` 可先只读校验，再运行正式导入；需要在采集后 30 分钟内处理。面向 Muse 的自动上传接口尚未部署，当前没有向 Muse 提供服务器访问权限或数据库凭据。
