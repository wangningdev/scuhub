#!/usr/bin/env bash
# Read-only SCU24H server preflight.
set -euo pipefail

echo "== operating system =="
if [[ -r /etc/os-release ]]; then grep -E '^(NAME|VERSION|VERSION_ID)=' /etc/os-release; fi
uname -m

echo "== capacity =="
printf 'cpu_count='; nproc
free -h
df -h / /opt 2>/dev/null || df -h /

echo "== runtime =="
command -v node >/dev/null 2>&1 && node --version || echo "node=missing"
command -v nginx >/dev/null 2>&1 && nginx -v 2>&1 || echo "nginx=missing"
systemctl --version | head -n 1

echo "== listening ports =="
ss -lntup

echo "== existing SCU24H paths =="
for path in /opt/scu24h /etc/scu24h /var/lib/scu24h /etc/systemd/system/scu24h.service /etc/nginx/sites-available/scu24h; do
  if [[ -e ${path} || -L ${path} ]]; then ls -ld -- "${path}"; else echo "absent ${path}"; fi
done

echo "== firewall =="
if command -v ufw >/dev/null 2>&1; then ufw status; else echo "ufw=not-installed"; fi
