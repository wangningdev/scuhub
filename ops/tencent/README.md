# 腾讯云轻量服务器部署

本目录用于把川大24H部署到用户已有的中国大陆 Ubuntu/Debian 轻量服务器。正式域名完成 ICP 备案前，仅通过服务器本机健康检查验证，不提前开放未备案域名。

## 1. 服务器体检

先上传本目录并运行 `bash preflight.sh`。确认服务器没有未知的 80、443、32024 端口服务，也没有与 `/opt/scu24h`、`/etc/scu24h`、`scu24h.service` 同名的现有配置。脚本只读取系统状态，不修改服务器。

服务器需要 Node.js 22 或更高版本、curl、tar、systemd 和 sudo。正式绑定域名前还需要 Nginx；内部部署验证阶段可以暂不安装。缺少软件时，使用 Ubuntu/Debian 官方包或 Node.js 官方安装方式补齐，然后重新运行体检。

## 2. 初始化

以 root 身份在本目录运行 `bash bootstrap.sh`。脚本会创建：

- `scu24h`：无登录权限的网站运行账户；
- `scu24h-deploy`：仅用于 GitHub 发布的账户；
- `/opt/scu24h`：版本与当前版本链接；
- `/etc/scu24h/scu24h.env`：生产环境变量；
- `/var/lib/scu24h/public-feed.json`：最近一次成功通知缓存；
- 网站和采集器对应的 systemd 服务。

若目标路径存在非本项目配置，初始化会停止而不会覆盖。

编辑 `/etc/scu24h/scu24h.env`，填入正式站地址、Supabase 地址、服务角色密钥和随机反馈盐值。若已配置公开 anon key，服务端读取优先使用它；未配置时使用仅保存在服务器上的服务角色密钥。文件权限必须保持 `0640 root:scu24h`。备案号通过后再填写 `NEXT_PUBLIC_ICP_FILING_NUMBER`；公安备案完成后再填写两个公安备案变量。备案完成前不开放公网入口。

## 3. GitHub 自动部署

为 `scu24h-deploy` 创建专用 Ed25519 密钥，只把公钥加入服务器的 `authorized_keys`。私钥只保存为 GitHub Actions Secret，不保存到服务器代码目录。

仓库需要以下 Secrets：

- `TENCENT_SSH_HOST`：服务器公网 IP；
- `TENCENT_SSH_PORT`：SSH 端口，默认可填 `22`；
- `TENCENT_SSH_USER`：固定为 `scu24h-deploy`；
- `TENCENT_SSH_PRIVATE_KEY`：专用私钥；
- `TENCENT_SSH_KNOWN_HOSTS`：人工核验后的服务器主机公钥记录；
- `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_ANON_KEY`。

仓库 Variables：

- `MAINLAND_SITE_URL`：完整的正式 HTTPS 地址；
- `TENCENT_DEPLOY_ENABLED`：全部配置完成后设为 `true`。

未启用变量时，推送到 `main` 只运行现有 CI，腾讯云发布任务会跳过。启用后，工作流会验证代码、生成 standalone 包、上传、切换版本并请求 `/api/health`；健康检查失败会恢复上一版本。

## 4. 域名、HTTPS 与上线

`scuhub.site` 的 ICP 备案通过后，先备份服务器或创建快照，并预装 Nginx、Certbot 和 `python3-certbot-nginx`。在确认的短维护窗口内依次运行：

```bash
sudo scu24h-move-sub2api-loopback --acknowledge-short-outage
sudo scu24h-configure-domain scuhub.site eurekaclaw.site
```

第一条命令只在当前配置仍为 `0.0.0.0:80` 时执行，将现有 Sub2API 改到 `127.0.0.1:18080`，失败会恢复原端口；第二条命令让 Nginx 同时保留 `eurekaclaw.site` 并接入 `scuhub.site`，`www.scuhub.site` 会跳转到主域名。随后再添加两条 A 记录并使用 Certbot 为 `scuhub.site` 与 `www.scuhub.site` 签发证书。腾讯云防火墙只开放必要的 80、443 和受限 SSH 端口，应用的 18080、32024 端口不得向公网开放。

上线后分别检查 `/`、`/sites`、`/news`、`/api/posts`、`/api/health` 和失效链接反馈。采集器由 `scu24h-crawler.timer` 每 10 分钟运行；连续成功三次后再停用 Windows 上的旧计划任务。

常用查看命令：

```bash
systemctl status scu24h.service
systemctl status scu24h-crawler.timer
journalctl -u scu24h.service -n 100 --no-pager
journalctl -u scu24h-crawler.service -n 100 --no-pager
```
