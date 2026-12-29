#!/usr/bin/env bash
# Managed by SCU24H Huawei deployment files.
set -Eeuo pipefail
[[ ${EUID} -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
revision=${1:-}
domain=${2:-scuhub.cc.cd}
[[ ${revision} =~ ^[0-9]{8}-[a-f0-9]{12}$ ]] || { echo 'Invalid release identifier.' >&2; exit 1; }
[[ ${domain} =~ ^[a-z0-9][a-z0-9.-]*[a-z0-9]$ && ${domain} == *.* && ${domain} != *..* ]] || { echo 'Invalid domain.' >&2; exit 1; }
public_origin="https://${domain}"
exec 9>/run/lock/scu24h-deploy.lock
flock -n 9 || { echo 'Another deployment is running.' >&2; exit 1; }
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
release="/opt/scu24h/releases/${revision}"
current=/opt/scu24h/current
proxy_target=/etc/nginx/sites-available/scu24h
proxy_link=/etc/nginx/sites-enabled/scu24h
realip_target=/etc/nginx/snippets/scu24h-cloudflare-realip.conf
units=(scu24h.service scu24h-crawler.service scu24h-crawler.timer)
for artifact in server.js crawler.cjs package.json; do test -f "${release}/${artifact}"; done
for artifact in "${units[@]}" nginx-domain.conf.template cloudflare-realip.conf verify-release.mjs verify-admin-feedback.mjs; do test -f "${script_dir}/${artifact}"; done
test -s /etc/scu24h/scu24h.env
test -s /etc/ssl/certs/scuhub-origin.pem
test -s /etc/ssl/private/scuhub-origin.key
test -s /etc/ssl/certs/scuhub-origin-ca.pem
openssl x509 -in /etc/ssl/certs/scuhub-origin.pem -noout -checkend 86400
openssl x509 -in /etc/ssl/certs/scuhub-origin.pem -noout -checkhost "${domain}"
openssl x509 -in /etc/ssl/certs/scuhub-origin.pem -noout -checkhost "www.${domain}"
cert_key=$(openssl x509 -in /etc/ssl/certs/scuhub-origin.pem -pubkey -noout | openssl pkey -pubin -outform DER | sha256sum | cut -d' ' -f1)
private_key=$(openssl pkey -in /etc/ssl/private/scuhub-origin.key -pubout -outform DER | sha256sum | cut -d' ' -f1)
[[ ${cert_key} == "${private_key}" ]] || { echo 'Certificate/private key mismatch.' >&2; exit 1; }
[[ ! -e ${current} && ! -L ${current} || -L ${current} ]] || { echo 'Current must be a symlink.' >&2; exit 1; }
previous=
if [[ -L ${current} ]]; then previous=$(readlink -f "${current}"); fi
if [[ -L ${current} && ( ${previous} != /opt/scu24h/releases/* || ! -d ${previous} ) ]]; then
    echo 'Invalid previous release.' >&2; exit 1
fi
if [[ -e ${proxy_link} || -L ${proxy_link} ]]; then
    [[ -L ${proxy_link} && $(readlink "${proxy_link}") == "${proxy_target}" ]] || { echo 'Unmanaged proxy symlink.' >&2; exit 1; }
    link_existed=1
else
    link_existed=0
fi
app_active=0; app_enabled=0; nginx_active=0; nginx_enabled=0
systemctl is-active --quiet scu24h.service && app_active=1
systemctl is-enabled --quiet scu24h.service && app_enabled=1
systemctl is-active --quiet nginx.service && nginx_active=1
systemctl is-enabled --quiet nginx.service && nginx_enabled=1
install -d -o root -g root -m 0700 /var/lib/scu24h/deploy-backups
backup=$(mktemp -d "/var/lib/scu24h/deploy-backups/${revision}.XXXXXXXX")
next_link="/opt/scu24h/.current-${revision}-$$"
declare -A existed=()
targets=("${proxy_target}" "${realip_target}")
for unit in "${units[@]}"; do targets+=("/etc/systemd/system/${unit}"); done
for target in "${targets[@]}"; do
    if [[ -e ${target} || -L ${target} ]]; then
        [[ -f ${target} && ! -L ${target} ]] && grep -Eq '^# Managed by SCU24H (Aliyun|Huawei) deployment files\.' "${target}" || { echo "Refusing unmanaged configuration: ${target}" >&2; exit 1; }
        cp -p -- "${target}" "${backup}/$(basename "${target}")"
        existed["${target}"]=1
    else
        existed["${target}"]=0
    fi
done
changed=0; switched=0
restore_file() {
    if [[ ${existed["$1"]} -eq 1 ]]; then cp -p -- "${backup}/$(basename "$1")" "$1";
    else rm -f -- "$1"; fi
}
atomic_switch() { ln -s -- "$1" "${next_link}"; mv -Tf -- "${next_link}" "${current}"; }
rollback() {
    local status=$?
    trap - ERR
    set +e
    echo "Deployment failed; restoring configuration from ${backup}." >&2
    if [[ ${switched} -eq 1 ]]; then
        systemctl stop scu24h.service
        [[ ! -L ${next_link} ]] || rm -f -- "${next_link}"
        if [[ -n ${previous} ]]; then atomic_switch "${previous}"; else rm -f -- "${current}"; fi
    fi
    if [[ ${changed} -eq 1 ]]; then
        for target in "${targets[@]}"; do restore_file "${target}"; done
        [[ ${link_existed} -eq 1 ]] || rm -f -- "${proxy_link}"
        systemctl daemon-reload
        if [[ ${app_enabled} -eq 1 ]]; then systemctl enable scu24h.service; else systemctl disable scu24h.service; fi
        if [[ ${nginx_enabled} -eq 1 ]]; then systemctl enable nginx.service; else systemctl disable nginx.service; fi
        if [[ ${app_active} -eq 1 ]]; then systemctl restart scu24h.service; else systemctl stop scu24h.service; fi
        if [[ ${nginx_active} -eq 1 ]]; then nginx -t && systemctl reload-or-restart nginx.service; else systemctl stop nginx.service; fi
    fi
    exit "${status}"
}
trap rollback ERR
chown -R scu24h:scu24h "${release}"
changed=1
for unit in "${units[@]}"; do install -o root -g root -m 0644 "${script_dir}/${unit}" "/etc/systemd/system/${unit}"; done
systemd-analyze verify /etc/systemd/system/scu24h.service /etc/systemd/system/scu24h-crawler.service /etc/systemd/system/scu24h-crawler.timer
systemctl daemon-reload
switched=1
atomic_switch "${release}"
systemctl restart scu24h.service
healthy=0
for _ in $(seq 1 30); do
    if curl -fsS --connect-timeout 2 --max-time 3 http://127.0.0.1:32024/api/health >/dev/null; then healthy=1; break; fi
    sleep 1
done
[[ ${healthy} -eq 1 ]] || { echo 'Application health check failed.' >&2; false; }
/opt/scu24h/runtime/current/bin/node "${script_dir}/verify-release.mjs" http://127.0.0.1:32024 "${public_origin}"
systemd-run --quiet --wait --pipe --collect --unit="scu24h-admin-verify-${revision}" \
    --uid=scu24h --gid=scu24h --property=WorkingDirectory="${release}" \
    --property=EnvironmentFile=/etc/scu24h/scu24h.env \
    /opt/scu24h/runtime/current/bin/node "${script_dir}/verify-admin-feedback.mjs" "${public_origin}"
install -o root -g root -m 0644 "${script_dir}/cloudflare-realip.conf" "${realip_target}"
sed -e "s/@DOMAIN@/${domain}/g" -e "s/@RELEASE@/${revision}/g" "${script_dir}/nginx-domain.conf.template" > "${backup}/candidate-nginx.conf"
install -o root -g root -m 0644 "${backup}/candidate-nginx.conf" "${proxy_target}"
ln -sfn "${proxy_target}" "${proxy_link}"
nginx -t
systemctl reload-or-restart nginx.service
origin_ready=0
observed_release=
for _ in $(seq 1 30); do
    if headers=$(curl -fsS -D - -o /dev/null --connect-timeout 2 --max-time 5 --cacert /etc/ssl/certs/scuhub-origin-ca.pem --resolve "${domain}:443:127.0.0.1" "${public_origin}/api/health"); then
        observed_release=$(printf '%s\n' "${headers}" | tr -d '\r' | awk 'tolower($1)=="x-scu24h-release:" { print $2; exit }')
        if [[ ${observed_release} == "${revision}" ]]; then
            origin_ready=1
            break
        fi
    fi
    sleep 1
done
if [[ ${origin_ready} -ne 1 ]]; then
    printf 'HTTPS origin release check failed: expected %s, observed %s\n' "${revision}" "${observed_release:-none}" >&2
    false
fi
printf 'HTTPS origin serves %s\n' "${observed_release}"
for path in /admin /admin/ /admin/feedback /admin/review /api/admin /api/admin/ /api/admin/auth /api/admin/dashboard /api/admin/feedback /api/admin/session /api/admin/review; do
    code=$(curl -sS -o /dev/null -w '%{http_code}' -H "Host: ${domain}" "http://127.0.0.1${path}")
    [[ ${code} == 404 ]] || { echo 'Administrator endpoint exposed over HTTP.' >&2; false; }
done
systemctl enable scu24h.service nginx.service >/dev/null
trap - ERR
printf '\nWebsite deployed: %s\nOrigin: %s\nRollback snapshot: %s\nCrawler timer was not enabled by this deployment.\n' "${revision}" "${public_origin}" "${backup}"
