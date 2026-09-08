#!/usr/bin/env bash
# Managed by SCU24H deployment files.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root." >&2
  exit 1
fi

for command_name in nginx systemctl; do
  command -v "${command_name}" >/dev/null 2>&1 || {
    echo "Missing required command: ${command_name}" >&2
    exit 1
  }
done

domain=${1:-}
if [[ ! ${domain} =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$ ]]; then
  echo "A valid domain is required." >&2
  exit 1
fi

domain=$(printf '%s' "${domain}" | tr '[:upper:]' '[:lower:]')
template=/etc/scu24h/nginx-site.conf.template
available=/etc/nginx/sites-available/scu24h
enabled=/etc/nginx/sites-enabled/scu24h
candidate=$(mktemp /etc/nginx/sites-available/scu24h.XXXXXX)
trap 'rm -f -- "${candidate}"' EXIT

if [[ -f ${available} ]] && ! grep -q '^# Managed by SCU24H deployment files\.$' "${available}"; then
  echo "Refusing to overwrite an unmanaged Nginx site: ${available}" >&2
  exit 1
fi

sed "s/__DOMAIN__/${domain}/g" "${template}" > "${candidate}"
chmod 0644 "${candidate}"
mv -f -- "${candidate}" "${available}"
ln -sfn "${available}" "${enabled}"
nginx -t
systemctl reload nginx

echo "Nginx is configured for ${domain}. Configure DNS and obtain HTTPS only after ICP filing is approved."
