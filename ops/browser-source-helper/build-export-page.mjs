import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const source = await fs.readFile(path.join(directory, "export-public-notices.js"), "utf8");
const bookmark = `javascript:${encodeURIComponent(`void (${source})()`)}`;
const output = path.resolve(directory, "../../build/browser-source-helper/正常浏览器导出.html");
await fs.mkdir(path.dirname(output), { recursive: true });
await fs.writeFile(output, `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>公开通知导出</title>
<style>body{font:17px/1.8 system-ui,sans-serif;max-width:720px;margin:70px auto;padding:0 24px;color:#26322d}a{display:inline-block;background:#205641;color:white;padding:12px 24px;border-radius:10px;text-decoration:none}small{color:#65716a}li{margin:15px 0}</style>
<h1>从正常浏览器导出公开通知</h1><p>适用于平时能正常阅读、但专用采集窗口出现白屏的研究生院和校团委页面。</p>
<ol><li>用你平时的浏览器打开本页，将下面的绿色按钮<strong>拖到收藏栏</strong>。直接点击它不会在官网采集。</li>
<li>在研究生院首页 <code>https://gs.scu.edu.cn/</code> 的“通知公告”或校团委 <code>https://tuanwei.scu.edu.cn/index/gg.htm</code> 确认列表可读后，点击收藏栏中的“导出公开通知”。勿在培养工作页导出。</li>
<li>等待导出完成。成功后会下载 <code>scu24h-public-*.json</code>，请在30分钟内告知采集助手导入。两个官网分别操作一次。</li></ol>
<p><a href="${bookmark}">导出公开通知</a></p><p><small>只读取当前官网的公开通知列表及最多10篇正文，不读取账号、密码或Cookie。文件仅包含公告内容与采集时间。访问验证或正文不可读时不导出，不自动处理验证码。</small></p>
<p>此方式为手动补充导入，尚未验证在你的正常浏览器中的实际导出结果，不代表两个来源已恢复自动采集。</p></html>`);
console.log(output);
