#!/usr/bin/env bash
# Managed by SCU24H Aliyun deployment files.
set -Eeuo pipefail
[[ ${EUID} -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
revision=${1:-}
[[ ${revision} =~ ^[0-9]{8}-[a-f0-9]{12}$ ]] || { echo 'Invalid release identifier.' >&2; exit 1; }
exec 9>/run/lock/scu24h-deploy.lock
flock -n 9 || { echo 'Another SCU24H deployment is running.' >&2; exit 1; }

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
release="/opt/scu24h/releases/${revision}"
current=/opt/scu24h/current
proxy_target=/opt/1panel/www/conf.d/scu24h-aliyun.conf
proxy_container=1Panel-openresty-zNIj
units=(scu24h.service scu24h-crawler.service scu24h-crawler.timer)
for artifact in server.js crawler.cjs register-sources.cjs; do test -f "${release}/${artifact}"; done
test -s /etc/scu24h/scu24h.env
[[ ! -e ${current} && ! -L ${current} || -L ${current} ]] || { echo 'Current release must be a symbolic link.' >&2; exit 1; }
previous=$(readlink -f "${current}" 2>/dev/null || true)
if [[ -L ${current} && ( ${previous} != /opt/scu24h/releases/* || ! -d ${previous} ) ]]; then
  echo 'Previous release link is invalid.' >&2
  exit 1
fi
app_was_active=0
app_was_enabled=0
systemctl is-active --quiet scu24h.service && app_was_active=1
systemctl is-enabled --quiet scu24h.service && app_was_enabled=1

backup=$(mktemp -d /run/scu24h-deploy.XXXXXXXX)
next_link="/opt/scu24h/.current-${revision}-$$"
declare -A existed=()
units_changed=0
proxy_changed=0
switched=0
enabled_changed=0
cleanup() {
  [[ ! -L ${next_link} ]] || rm -f -- "${next_link}"
  for name in "${units[@]}" scu24h-aliyun.conf; do rm -f -- "${backup}/${name}"; done
  rmdir -- "${backup}"
}
trap cleanup EXIT

backup_managed() {
  local target=$1 name
  name=$(basename -- "${target}")
  if [[ -e ${target} || -L ${target} ]]; then
    if [[ -L ${target} || ! -f ${target} ]] || ! grep -Eq '^# Managed by SCU24H Aliyun deployment files\.[[:space:]]*$' "${target}"; then
      echo "Refusing to replace unmanaged configuration: ${target}" >&2
      exit 1
    fi
    cp -p -- "${target}" "${backup}/${name}"
    existed["${target}"]=1
  else
    existed["${target}"]=0
  fi
}
restore_file() {
  local target=$1
  if [[ ${existed["${target}"]} -eq 1 ]]; then
    cp -p -- "${backup}/$(basename -- "${target}")" "${target}"
  else
    rm -f -- "${target}"
  fi
}
atomic_switch() {
  ln -s -- "$1" "${next_link}"
  mv -Tf -- "${next_link}" "${current}"
}
rollback() {
  local status=$1
  trap - ERR
  set +e
  echo 'Deployment failed; restoring the previous application and managed configuration.' >&2
  if [[ ${switched} -eq 1 ]]; then systemctl stop scu24h.service; fi
  if [[ ${enabled_changed} -eq 1 && ${app_was_enabled} -eq 0 ]]; then systemctl disable scu24h.service >/dev/null; fi
  if [[ ${units_changed} -eq 1 ]]; then
    for unit in "${units[@]}"; do restore_file "/etc/systemd/system/${unit}"; done
    systemctl daemon-reload
  fi
  if [[ ${switched} -eq 1 ]]; then
    [[ ! -L ${next_link} ]] || rm -f -- "${next_link}"
    if [[ -n ${previous} ]]; then
      atomic_switch "${previous}" || echo 'Could not restore the previous release link.' >&2
      if [[ ${app_was_active} -eq 1 ]]; then systemctl restart scu24h.service; fi
    else
      [[ ! -L ${current} ]] || rm -f -- "${current}"
    fi
  fi
  if [[ ${proxy_changed} -eq 1 ]]; then
    restore_file "${proxy_target}"
    docker exec "${proxy_container}" nginx -t && docker exec "${proxy_container}" nginx -s reload
  fi
  exit "${status}"
}

for unit in "${units[@]}"; do
  test -f "${script_dir}/${unit}"
  backup_managed "/etc/systemd/system/${unit}"
done
test -f "${script_dir}/openresty-ip.conf"
backup_managed "${proxy_target}"
trap 'rollback "$?"' ERR

units_changed=1
for unit in "${units[@]}"; do
  install -o root -g root -m 0644 "${script_dir}/${unit}" "/etc/systemd/system/${unit}"
done
systemd-analyze verify /etc/systemd/system/scu24h.service /etc/systemd/system/scu24h-crawler.service /etc/systemd/system/scu24h-crawler.timer
systemd-run --unit=scu24h-register-sources --wait --pipe --collect --uid=scu24h --gid=scu24h \
  --property="WorkingDirectory=${release}" --property=EnvironmentFile=/etc/scu24h/scu24h.env \
  /opt/scu24h/runtime/current/bin/node register-sources.cjs
switched=1
atomic_switch "${release}"
systemctl daemon-reload
systemctl restart scu24h.service
healthy=0
for _ in $(seq 1 30); do
  if curl --fail --silent --connect-timeout 2 --max-time 3 http://127.0.0.1:32024/api/health >/dev/null; then healthy=1; break; fi
  sleep 1
done
[[ ${healthy} -eq 1 ]] || { echo 'Application health check failed.' >&2; false; }

/opt/scu24h/runtime/current/bin/node <<'NODE'
(async () => {
  const response = await fetch('http://127.0.0.1:32024/api/posts', { signal: AbortSignal.timeout(45000) });
  const feed = await response.json();
  if (!response.ok || feed.source !== 'supabase' || !Array.isArray(feed.posts)) throw new Error('Live database read failed');
  console.log(JSON.stringify({ database: feed.source, posts: feed.posts.length, sources: feed.sources.length }));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
NODE

proxy_changed=1
install -o root -g root -m 0644 "${script_dir}/openresty-ip.conf" "${proxy_target}"
docker exec "${proxy_container}" nginx -t
docker exec "${proxy_container}" nginx -s reload
healthy=0
for _ in $(seq 1 10); do
  if curl --fail --silent --connect-timeout 2 --max-time 3 -H 'Host: @SERVER_PUBLIC_IP@' http://127.0.0.1/api/health >/dev/null; then healthy=1; break; fi
  sleep 1
done
[[ ${healthy} -eq 1 ]] || { echo 'Reverse proxy health check failed.' >&2; false; }
enabled_changed=1
systemctl enable scu24h.service >/dev/null
trap - ERR
printf '\nWebsite deployed: %s\n' "${revision}"
