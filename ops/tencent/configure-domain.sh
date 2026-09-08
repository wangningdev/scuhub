#!/usr/bin/env bash
# Managed by SCU24H deployment files.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root." >&2
  exit 1
fi

for command_name in nginx systemctl curl install; do
  command -v "${command_name}" >/dev/null 2>&1 || {
    echo "Missing required command: ${command_name}" >&2
    exit 1
  }
done

domain=${1:-}
existing_domain=${2:-}
if [[ ! ${domain} =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$ ]]; then
  echo "A valid domain is required." >&2
  exit 1
fi
if [[ ! ${existing_domain} =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$ ]]; then
  echo "The existing site domain is required." >&2
  exit 1
fi

domain=$(printf '%s' "${domain}" | tr '[:upper:]' '[:lower:]')
existing_domain=$(printf '%s' "${existing_domain}" | tr '[:upper:]' '[:lower:]')
template=/etc/scu24h/nginx-site.conf.template
existing_template=/etc/scu24h/nginx-sub2api.conf.template
available=/etc/nginx/sites-available/scu24h
existing_available=/etc/nginx/sites-available/sub2api-preserved
enabled=/etc/nginx/sites-enabled/scu24h
existing_enabled=/etc/nginx/sites-enabled/sub2api-preserved
websocket_map=/etc/nginx/conf.d/00-scu24h-websocket-map.conf
candidate=$(mktemp /etc/nginx/sites-available/scu24h.XXXXXX)
existing_candidate=$(mktemp /etc/nginx/sites-available/sub2api-preserved.XXXXXX)
trap 'rm -f -- "${candidate}" "${existing_candidate}"' EXIT

if [[ -f ${available} ]] && ! grep -q '^# Managed by SCU24H deployment files\.$' "${available}"; then
  echo "Refusing to overwrite an unmanaged Nginx site: ${available}" >&2
  exit 1
fi
if [[ -f ${existing_available} ]] && ! grep -q '^# Managed by SCU24H deployment files\.$' "${existing_available}"; then
  echo "Refusing to overwrite an unmanaged Sub2API Nginx site." >&2
  exit 1
fi

curl --fail --silent --show-error http://127.0.0.1:32024/api/health >/dev/null
curl --fail --silent --show-error http://127.0.0.1:18080/health >/dev/null

sed "s/__DOMAIN__/${domain}/g" "${template}" > "${candidate}"
sed "s/__EXISTING_DOMAIN__/${existing_domain}/g" "${existing_template}" > "${existing_candidate}"
chmod 0644 "${candidate}"
chmod 0644 "${existing_candidate}"
mv -f -- "${candidate}" "${available}"
mv -f -- "${existing_candidate}" "${existing_available}"
ln -sfn "${available}" "${enabled}"
ln -sfn "${existing_available}" "${existing_enabled}"
install -o root -g root -m 0644 /etc/scu24h/nginx-websocket-map.conf "${websocket_map}"
nginx -t
systemctl reload nginx

echo "Nginx preserves ${existing_domain} and is configured for ${domain}. Configure DNS and obtain HTTPS only after ICP filing is approved."
