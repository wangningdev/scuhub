#!/usr/bin/env bash
# Read-only SCU24H server preflight.
set -euo pipefail

root_run=()
if [[ ${EUID} -ne 0 ]] && command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
  root_run=(sudo -n)
fi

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
"${root_run[@]}" ss -lntup

echo "== web stack =="
for command_name in docker podman caddy nginx node; do
  if command_path=$(command -v "${command_name}" 2>/dev/null); then
    printf '%s=%s\n' "${command_name}" "${command_path}"
  else
    printf '%s=missing\n' "${command_name}"
  fi
done

if command -v docker >/dev/null 2>&1; then
  "${root_run[@]}" docker ps --format 'container={{.Names}} image={{.Image}} ports={{.Ports}}' 2>/dev/null || true
  "${root_run[@]}" docker inspect sub2api \
    --format 'sub2api_restart={{.HostConfig.RestartPolicy.Name}} compose_dir={{index .Config.Labels "com.docker.compose.project.working_dir"}} compose_files={{index .Config.Labels "com.docker.compose.project.config_files"}}' \
    2>/dev/null || true
fi

echo "== available Node.js runtime =="
if [[ -x /home/ubuntu/.nvm/versions/node/v22.23.1/bin/node ]]; then
  /home/ubuntu/.nvm/versions/node/v22.23.1/bin/node --version
  ls -ld /home/ubuntu /home/ubuntu/.nvm /home/ubuntu/.nvm/versions /home/ubuntu/.nvm/versions/node/v22.23.1
else
  echo "ubuntu_node22=not-found"
fi

echo "== relevant processes =="
"${root_run[@]}" ps -eo pid,user,comm,args --sort=pid \
  | grep -E '(node|nginx|caddy|docker|containerd|sub2api|openclaw)' \
  | grep -v grep \
  || true

echo "== existing SCU24H paths =="
for path in /opt/scu24h /etc/scu24h /var/lib/scu24h /etc/systemd/system/scu24h.service /etc/nginx/sites-available/scu24h; do
  if [[ -e ${path} || -L ${path} ]]; then ls -ld -- "${path}"; else echo "absent ${path}"; fi
done

echo "== firewall =="
if command -v ufw >/dev/null 2>&1; then
  "${root_run[@]}" ufw status
else
  echo "ufw=not-installed"
fi
