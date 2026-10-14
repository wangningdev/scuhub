#!/usr/bin/env bash
# Managed by SCU24H Aliyun deployment files.
set -euo pipefail
[[ ${EUID} -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
node_version=v22.23.3
node_archive="node-${node_version}-linux-x64.tar.xz"
node_checksum=df450af89261115ef9f9e3830c3eeb2cc9213b63c720b1af623cb5dcbe2e02de
install -d -m 0755 /opt/scu24h /opt/scu24h/runtime /opt/scu24h/builds /opt/scu24h/releases
id scu24h >/dev/null 2>&1 || useradd --system --home /var/lib/scu24h --shell /usr/sbin/nologin scu24h
install -d -o root -g scu24h -m 0750 /etc/scu24h
install -d -o scu24h -g scu24h -m 0750 /var/lib/scu24h
runtime="/opt/scu24h/runtime/node-${node_version}-linux-x64"
if [[ ! -x ${runtime}/bin/node ]]; then
  curl --fail --location --retry 3 --connect-timeout 15 --max-time 180 "https://nodejs.org/dist/${node_version}/${node_archive}" -o "/opt/scu24h/runtime/${node_archive}"
  printf '%s  %s\n' "${node_checksum}" "/opt/scu24h/runtime/${node_archive}" | sha256sum --check --status
  tar -xJf "/opt/scu24h/runtime/${node_archive}" -C /opt/scu24h/runtime --no-same-owner
fi
ln -sfn "${runtime}" /opt/scu24h/runtime/current
if [[ ! -e /swap-scu24h ]]; then
  fallocate -l 2G /swap-scu24h
  chmod 0600 /swap-scu24h
  mkswap /swap-scu24h >/dev/null
fi
swapon --show=NAME --noheadings | grep -Fxq /swap-scu24h || swapon /swap-scu24h
grep -q '^/swap-scu24h ' /etc/fstab || printf '\n/swap-scu24h none swap sw 0 0\n' >> /etc/fstab
"${runtime}/bin/node" --version
free -h
