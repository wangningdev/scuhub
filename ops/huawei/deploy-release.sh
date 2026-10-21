#!/usr/bin/env bash
# Managed by SCU24H Huawei deployment files.
set -Eeuo pipefail
[[ ${EUID} -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
revision=${1:-}
[[ ${revision} =~ ^[0-9]{8}-[a-f0-9]{12}$ ]] || { echo 'Invalid release identifier.' >&2; exit 1; }
exec 9>/run/lock/scu24h-deploy.lock
flock -n 9 || { echo 'Another deployment is running.' >&2; exit 1; }
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
release="/opt/scu24h/releases/${revision}"
current=/opt/scu24h/current
previous=""
if [[ -L ${current} ]]; then previous=$(readlink -f "${current}"); fi
for artifact in server.js crawler.cjs package.json; do test -f "${release}/${artifact}"; done
test -s /etc/scu24h/scu24h.env
[[ ! -e ${current} || -L ${current} ]] || { echo 'Current release must be a symbolic link.' >&2; exit 1; }
if [[ -n ${previous} && ( ${previous} != /opt/scu24h/releases/* || ! -d ${previous} ) ]]; then
    echo 'Invalid previous release.' >&2; exit 1
fi
for unit in scu24h.service scu24h-crawler.service scu24h-crawler.timer; do
    target="/etc/systemd/system/${unit}"
    if [[ -e ${target} ]] && ! grep -Eq '^# Managed by SCU24H (Aliyun|Huawei) deployment files\.' "${target}"; then
        echo "Refusing to overwrite unmanaged service: ${target}" >&2; exit 1
    fi
    install -o root -g root -m 0644 "${script_dir}/${unit}" "${target}"
done
systemd-analyze verify /etc/systemd/system/scu24h.service /etc/systemd/system/scu24h-crawler.service /etc/systemd/system/scu24h-crawler.timer
chown -R scu24h:scu24h "${release}"
next_link="/opt/scu24h/.current-${revision}-$$"
rollback() {
    local status=$?
    trap - ERR
    if [[ -n ${previous} ]]; then
        ln -sfn "${previous}" "${next_link}"
        mv -Tf "${next_link}" "${current}"
        systemctl restart scu24h.service || true
    else
        systemctl stop scu24h.service || true
    fi
    echo 'Deployment failed; application rollback attempted.' >&2
    exit "${status}"
}
trap rollback ERR
ln -s "${release}" "${next_link}"
mv -Tf "${next_link}" "${current}"
systemctl daemon-reload
systemctl restart scu24h.service
healthy=0
for _ in $(seq 1 30); do
    if curl -fsS --connect-timeout 2 --max-time 3 http://127.0.0.1:32024/api/health >/dev/null 2>&1; then healthy=1; break; fi
    sleep 1
done
[[ ${healthy} -eq 1 ]] || { echo 'Application health check failed.' >&2; false; }
/opt/scu24h/runtime/current/bin/node "${script_dir}/verify-release.mjs" http://127.0.0.1:32024 http://@SERVER_PUBLIC_IP@
proxy_target=/etc/nginx/sites-available/scu24h
if [[ -e ${proxy_target} ]] && ! grep -q '^# Managed by SCU24H Huawei deployment files\.' "${proxy_target}"; then
    echo 'Refusing to overwrite unmanaged Nginx configuration.' >&2; false
fi
install -o root -g root -m 0644 "${script_dir}/nginx-ip.conf" "${proxy_target}"
ln -sfn "${proxy_target}" /etc/nginx/sites-enabled/scu24h
nginx -t
systemctl reload nginx
for _ in $(seq 1 10); do
    if curl -fsS --connect-timeout 2 --max-time 3 -H 'Host: @SERVER_PUBLIC_IP@' http://127.0.0.1/api/health >/dev/null 2>&1; then break; fi
    sleep 1
done
curl -fsS --connect-timeout 3 --max-time 10 -H 'Host: @SERVER_PUBLIC_IP@' http://127.0.0.1/api/health
systemctl enable scu24h.service nginx.service >/dev/null
trap - ERR
printf '\nWebsite deployed: %s\n' "${revision}"
