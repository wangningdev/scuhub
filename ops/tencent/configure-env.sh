#!/usr/bin/env bash
# Managed by SCU24H deployment files.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root." >&2
  exit 1
fi

source_file=${1:-}
site_url=${2:-https://scuhub.site}
if [[ ${source_file} != /tmp/scu24h-env-source || ! -f ${source_file} ]]; then
  echo "Expected /tmp/scu24h-env-source." >&2
  exit 1
fi
if [[ ! ${site_url} =~ ^https?://[^[:space:]]+$ ]]; then
  echo "A valid interim site URL is required." >&2
  exit 1
fi

supabase_url=$(grep -m1 '^NEXT_PUBLIC_SUPABASE_URL=' "${source_file}" || true)
service_key=$(grep -m1 '^SUPABASE_SERVICE_ROLE_KEY=' "${source_file}" || true)
anon_key=$(grep -m1 '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' "${source_file}" || true)
if [[ ${supabase_url} == 'NEXT_PUBLIC_SUPABASE_URL=' || ${service_key} == 'SUPABASE_SERVICE_ROLE_KEY=' || -z ${supabase_url} || -z ${service_key} ]]; then
  echo "The source file is missing required Supabase values." >&2
  exit 1
fi

candidate=$(mktemp /etc/scu24h/scu24h.env.XXXXXX)
cleanup() {
  rm -f -- "${candidate}" "${source_file}"
}
trap cleanup EXIT

{
  printf 'NEXT_PUBLIC_SITE_URL=%s\n' "${site_url}"
  printf '%s\n' "${supabase_url}"
  if [[ -n ${anon_key} && ${anon_key} != 'NEXT_PUBLIC_SUPABASE_ANON_KEY=' ]]; then
    printf '%s\n' "${anon_key}"
  fi
  printf '%s\n' "${service_key}"
  printf 'LINK_REPORT_SALT='
  openssl rand -hex 32
  printf '%s\n' 'PUBLIC_FEED_CACHE_PATH=/var/lib/scu24h/public-feed.json'
  printf '%s\n' 'NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS=false'
  printf '%s\n' 'NEXT_PUBLIC_ICP_FILING_NUMBER='
  printf '%s\n' 'NEXT_PUBLIC_POLICE_FILING_NUMBER='
  printf '%s\n' 'NEXT_PUBLIC_POLICE_FILING_CODE='
} > "${candidate}"

install -o root -g scu24h -m 0640 "${candidate}" /etc/scu24h/scu24h.env
echo "SCU24H production environment installed."
