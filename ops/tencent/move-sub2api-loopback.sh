#!/usr/bin/env bash
# Managed by SCU24H deployment files.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root during the approved maintenance window." >&2
  exit 1
fi
if [[ ${1:-} != "--acknowledge-short-outage" ]]; then
  echo "Pass --acknowledge-short-outage after the ICP filing is approved." >&2
  exit 1
fi

compose_dir=/home/ubuntu/sub2api
env_file=${compose_dir}/.env
backup_dir=/var/backups/scu24h
timestamp=$(date -u +%Y%m%dT%H%M%SZ)
backup=${backup_dir}/sub2api.env.${timestamp}

for command_name in docker curl install sed grep; do
  command -v "${command_name}" >/dev/null 2>&1 || { echo "Missing command: ${command_name}" >&2; exit 1; }
done
[[ -f ${compose_dir}/docker-compose.yml && -f ${env_file} ]] || { echo "Sub2API compose files were not found." >&2; exit 1; }
grep -qx 'BIND_HOST=0.0.0.0' "${env_file}" || { echo "Unexpected BIND_HOST; refusing to edit." >&2; exit 1; }
grep -qx 'SERVER_PORT=80' "${env_file}" || { echo "Unexpected SERVER_PORT; refusing to edit." >&2; exit 1; }
curl --fail --silent --show-error http://127.0.0.1/health >/dev/null
curl --fail --silent --show-error http://127.0.0.1:32024/api/health >/dev/null

install -d -o root -g root -m 0700 "${backup_dir}"
install -o root -g root -m 0600 "${env_file}" "${backup}"
candidate=$(mktemp "${compose_dir}/.env.scu24h.XXXXXX")
trap 'rm -f -- "${candidate}"' EXIT
sed -e 's/^BIND_HOST=.*/BIND_HOST=127.0.0.1/' -e 's/^SERVER_PORT=.*/SERVER_PORT=18080/' "${env_file}" > "${candidate}"
chown ubuntu:ubuntu "${candidate}"
chmod 0600 "${candidate}"
mv -f -- "${candidate}" "${env_file}"
trap - EXIT

rollback() {
  echo "Sub2API loopback health check failed; restoring the previous port mapping." >&2
  install -o ubuntu -g ubuntu -m 0600 "${backup}" "${env_file}"
  (cd "${compose_dir}" && docker compose up -d sub2api) || true
}
trap rollback ERR
(cd "${compose_dir}" && docker compose up -d sub2api)
for _ in $(seq 1 60); do
  if curl --fail --silent --show-error http://127.0.0.1:18080/health >/dev/null 2>&1; then
    trap - ERR
    echo "Sub2API now listens on 127.0.0.1:18080. Backup: ${backup}"
    exit 0
  fi
  sleep 1
done
false
